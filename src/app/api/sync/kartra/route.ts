import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { bubbleService, type KartraEvent } from '@/lib/bubble';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

// Sync Kartra data from Bubble's Kartra table (receives webhooks)
export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startTime = Date.now();
  const body = await request.json().catch(() => ({}));
  const mode = body.mode || 'recent'; // 'recent' or 'full'
  const daysBack = body.daysBack || 180; // Default to 6 months for full sync

  // Create sync log
  const syncLog = await prisma.syncLog.create({
    data: {
      source: 'kartra',
      jobType: 'sync',
      status: 'running',
      message: `Syncing Kartra events from Bubble (${mode} mode, ${daysBack} days)`,
    },
  });

  try {
    let processedEmails = new Set<string>();
    let created = 0;
    let updated = 0;
    let totalProcessed = 0;
    const errors: string[] = [];

    if (mode === 'full') {
      // Full sync: get membership_granted events within date range
      const sinceDate = new Date();
      sinceDate.setDate(sinceDate.getDate() - daysBack);
      
      let cursor = 0;
      const BATCH_SIZE = 100;
      
      console.log(`[Kartra Sync] Full sync for last ${daysBack} days (since ${sinceDate.toISOString()})`);
      
      while (true) {
        console.log(`[Kartra Sync] Fetching grants at cursor ${cursor}`);
        const { events, remaining } = await bubbleService.getAllKartraGrants(BATCH_SIZE, cursor, sinceDate);
        
        if (events.length === 0) break;
        
        for (const event of events) {
          await processKartraEvent(event, processedEmails, syncLog.id, 
            (type) => { if (type === 'created') created++; else updated++; },
            (err) => errors.push(err)
          );
          totalProcessed++;
        }
        
        cursor += BATCH_SIZE;
        if (remaining === 0 || cursor > 50000) break; // Safety limit
        
        await new Promise(r => setTimeout(r, 100));
      }
    } else {
      // Recent sync: get events from last 7 days (catch-up window)
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      console.log(`[Kartra Sync] Fetching events since ${since.toISOString()}`);
      
      const events = await bubbleService.getRecentKartraEvents(since, 1000);
      console.log(`[Kartra Sync] Found ${events.length} recent events`);
      
      for (const event of events) {
        await processKartraEvent(event, processedEmails, syncLog.id,
          (type) => { if (type === 'created') created++; else updated++; },
          (err) => errors.push(err)
        );
        totalProcessed++;
      }
    }

    const duration = Date.now() - startTime;

    // Update sync log
    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: errors.length > 0 ? 'completed_with_errors' : 'success',
        message: `Synced ${created} new, ${updated} updated from Kartra/Bubble`,
        recordsProcessed: totalProcessed,
        recordsCreated: created,
        recordsUpdated: updated,
        durationMs: duration,
        errorDetails: errors.length > 0 ? JSON.stringify(errors.slice(0, 20)) : null,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      syncLogId: syncLog.id,
      mode,
      processed: totalProcessed,
      uniqueCustomers: processedEmails.size,
      created,
      updated,
      errors: errors.length,
      duration: `${duration}ms`,
    });
  } catch (error) {
    console.error('[Kartra Sync] Error:', error);

    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        completedAt: new Date(),
        durationMs: Date.now() - startTime,
      },
    });

    return NextResponse.json(
      { error: 'Sync failed', details: error instanceof Error ? error.message : 'Unknown' },
      { status: 500 }
    );
  }
}

async function processKartraEvent(
  event: KartraEvent,
  processedEmails: Set<string>,
  syncLogId: string,
  onUpdate: (type: 'created' | 'updated') => void,
  onError: (err: string) => void
) {
  const email = event.Email?.toLowerCase();
  if (!email || processedEmails.has(email)) return;
  
  processedEmails.add(email);

  try {
    // Get full Kartra history for this user
    const kartraData = await bubbleService.getKartraEvents(email);
    
    // Check if customer exists
    const existing = await prisma.customer.findUnique({
      where: { email },
    });

    const planType = kartraData.currentPlan || event['Access Level'];
    const purchasedAt = kartraData.latestGrant 
      ? new Date(kartraData.latestGrant['Created Date']) 
      : new Date(event['Created Date']);
    const canceledAt = !kartraData.isActive && kartraData.latestRevoke
      ? new Date(kartraData.latestRevoke['Created Date'])
      : null;

    if (existing) {
      // Update existing customer
      const updatedCustomer = await prisma.customer.update({
        where: { email },
        data: {
          planType: planType || existing.planType,
          purchasedAt: purchasedAt || existing.purchasedAt,
          canceledAt: canceledAt,
        },
      });

      // Recalculate stage
      const stage = calculateStage(updatedCustomer);
      const stuckDays = calculateStuckDays(stage, updatedCustomer);

      await prisma.customer.update({
        where: { id: updatedCustomer.id },
        data: { currentStage: stage, stuckSinceDays: stuckDays },
      });

      onUpdate('updated');
    } else {
      // Create new customer
      const newCustomer = await prisma.customer.create({
        data: {
          email,
          planType,
          purchasedAt,
          canceledAt,
          currentStage: 'purchased',
          source: 'kartra_bubble',
        },
      });

      // Calculate stage
      const stage = calculateStage(newCustomer);
      const stuckDays = calculateStuckDays(stage, newCustomer);

      await prisma.customer.update({
        where: { id: newCustomer.id },
        data: { currentStage: stage, stuckSinceDays: stuckDays },
      });

      onUpdate('created');
    }

    // Create customer event for the activity
    const customer = await prisma.customer.findUnique({ where: { email } });
    if (customer) {
      const isGrant = event.Activity?.includes('membership_granted');
      await prisma.customerEvent.create({
        data: {
          customerId: customer.id,
          eventType: isGrant ? 'purchase' : 'cancel',
          eventData: JSON.stringify({
            plan: event['Access Level'],
            source: 'kartra_bubble',
            bubbleId: event._id,
          }),
          source: 'kartra',
          occurredAt: new Date(event['Created Date']),
        },
      });
    }

  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    onError(`${email}: ${msg}`);
    console.error(`[Kartra Sync] Error for ${email}:`, err);
  }
}

// GET to test connection and show sample data
export async function GET() {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Get recent events
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const events = await bubbleService.getRecentKartraEvents(since, 10);
    
    const grants = events.filter(e => e.Activity?.includes('granted'));
    const revokes = events.filter(e => e.Activity?.includes('revoked'));

    return NextResponse.json({
      success: true,
      source: 'Bubble Kartra table',
      last24Hours: {
        total: events.length,
        grants: grants.length,
        revokes: revokes.length,
      },
      recentEvents: events.slice(0, 5).map(e => ({
        email: e.Email,
        activity: e.Activity,
        plan: e['Access Level'],
        date: e['Created Date'],
      })),
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}
