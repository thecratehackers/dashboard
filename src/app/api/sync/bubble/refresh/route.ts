import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bubbleService } from '@/lib/bubble';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

const CRON_SECRET = process.env.CRON_SECRET || '';
const BATCH_SIZE = 50;
const MAX_RUNTIME_MS = 55000;

// Refresh existing customers - re-sync to pick up new logins/crates
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return runRefresh();
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return runRefresh();
}

async function runRefresh() {
  const startTime = Date.now();
  
  // Create sync log entry
  const syncLog = await prisma.syncLog.create({
    data: {
      source: 'bubble',
      jobType: 'refresh',
      status: 'running',
      message: 'Refreshing existing customers from Bubble',
    },
  });
  
  try {
    const customers = await prisma.customer.findMany({
      where: {
        bubbleUserId: { not: null },
      },
      orderBy: { updatedAt: 'asc' },
      take: BATCH_SIZE,
    });

    if (customers.length === 0) {
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: { status: 'success', message: 'No customers to refresh', completedAt: new Date() },
      });
      return NextResponse.json({
        success: true,
        message: 'No customers to refresh',
        processed: 0,
      });
    }

    console.log(`[Refresh] Processing ${customers.length} existing customers`);

    let processed = 0;
    let updated = 0;
    let unchanged = 0;
    const errors: string[] = [];

    for (const customer of customers) {
      if (Date.now() - startTime > MAX_RUNTIME_MS) break;

      try {
        const bubbleData = await bubbleService.syncUserData(customer.email);
        processed++;

        const hasChanges = 
          bubbleData.totalLogins !== customer.totalLogins ||
          bubbleData.cratesCreated !== customer.cratesCreated ||
          (bubbleData.lastLogin?.getTime() !== customer.lastLoginAt?.getTime());

        if (hasChanges) {
          // Create snapshot before updating
          await prisma.customerSnapshot.create({
            data: {
              customerId: customer.id,
              email: customer.email,
              name: customer.name,
              currentStage: customer.currentStage,
              totalLogins: customer.totalLogins,
              cratesCreated: customer.cratesCreated,
              tracksAdded: customer.tracksAdded,
              firstLoginAt: customer.firstLoginAt,
              lastLoginAt: customer.lastLoginAt,
              firstActivityAt: customer.firstActivityAt,
              bubbleUserId: customer.bubbleUserId,
              fullData: JSON.stringify(customer),
              reason: 'refresh',
              syncLogId: syncLog.id,
            },
          });

          const updatedCustomer = await prisma.customer.update({
            where: { id: customer.id },
            data: {
              firstLoginAt: bubbleData.firstLogin || customer.firstLoginAt,
              lastLoginAt: bubbleData.lastLogin || customer.lastLoginAt,
              totalLogins: bubbleData.totalLogins,
              cratesCreated: bubbleData.cratesCreated,
              tracksAdded: bubbleData.tracksAdded,
              firstActivityAt: bubbleData.cratesCreated > 0 
                ? (customer.firstActivityAt || bubbleData.firstLogin) 
                : customer.firstActivityAt,
            },
          });

          const stage = calculateStage(updatedCustomer);
          const stuckDays = calculateStuckDays(stage, updatedCustomer);

          await prisma.customer.update({
            where: { id: customer.id },
            data: {
              currentStage: stage,
              stuckSinceDays: stuckDays,
            },
          });

          updated++;
          console.log(`[Refresh] Updated: ${customer.email} - ${bubbleData.totalLogins} logins`);
        } else {
          unchanged++;
          await prisma.customer.update({
            where: { id: customer.id },
            data: { updatedAt: new Date() },
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        errors.push(`${customer.email}: ${msg}`);
        console.error(`[Refresh] Error for ${customer.email}:`, err);
      }

      await new Promise(resolve => setTimeout(resolve, 30));
    }

    const duration = Date.now() - startTime;
    console.log(`[Refresh] Done: ${updated} updated, ${unchanged} unchanged (${duration}ms)`);

    // Update sync log
    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: errors.length > 0 ? 'completed_with_errors' : 'success',
        message: `Refreshed ${updated} customers, ${unchanged} unchanged`,
        recordsProcessed: processed,
        recordsUpdated: updated,
        durationMs: duration,
        errorDetails: errors.length > 0 ? JSON.stringify(errors.slice(0, 20)) : null,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      syncLogId: syncLog.id,
      processed,
      updated,
      unchanged,
      duration: `${duration}ms`,
    });
  } catch (error) {
    console.error('[Refresh] Error:', error);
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
      { error: 'Refresh failed', details: error instanceof Error ? error.message : 'Unknown' },
      { status: 500 }
    );
  }
}

