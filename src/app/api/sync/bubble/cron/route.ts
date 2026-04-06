import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bubbleService } from '@/lib/bubble';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

const CRON_SECRET = process.env.CRON_SECRET || '';
const BATCH_SIZE = 100;
const MAX_BATCHES = 50;
const MAX_RUNTIME_MS = 55000;
const API_DELAY_MS = 20;
const RETRY_INTERVAL_HOURS = 24;

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get('all') === 'true';

  return runSync(includeAll);
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const includeAll = body.all === true;

  return runSync(includeAll);
}

async function runSync(includeAll: boolean) {
  const startTime = Date.now();
  const retryThreshold = new Date(Date.now() - RETRY_INTERVAL_HOURS * 60 * 60 * 1000);

  const syncLog = await prisma.syncLog.create({
    data: {
      source: 'bubble',
      jobType: 'sync',
      status: 'running',
      message: `Syncing customers (${includeAll ? 'all time' : 'unsynced + retry'})`,
    },
  });

  try {
    const connectionTest = await bubbleService.testConnection();
    if (!connectionTest.success) {
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: { status: 'failed', message: 'Failed to connect to Bubble', completedAt: new Date() },
      });
      return NextResponse.json({
        success: false,
        error: 'Failed to connect to Bubble',
      }, { status: 500 });
    }

    let totalProcessed = 0;
    let totalUpdated = 0;
    let totalNotFound = 0;
    let totalRetried = 0;
    let batchCount = 0;
    const errors: string[] = [];

    while (batchCount < MAX_BATCHES) {
      if (Date.now() - startTime > MAX_RUNTIME_MS) {
        console.log(`[Bubble Sync] Stopping due to time limit`);
        break;
      }

      // Get customers needing sync: unsynced OR marked not-found but ready for retry
      const customers = await prisma.customer.findMany({
        where: {
          OR: [
            { bubbleUserId: null, totalLogins: 0 },
            { totalLogins: -1, updatedAt: { lt: retryThreshold } },
          ],
        },
        orderBy: [
          { purchasedAt: 'desc' },
          { updatedAt: 'asc' },
        ],
        take: BATCH_SIZE,
      });

      if (customers.length === 0) {
        console.log(`[Bubble Sync] All customers synced!`);
        break;
      }

      console.log(`[Bubble Sync] Batch ${batchCount + 1}: Processing ${customers.length} customers`);

      for (const customer of customers) {
        if (Date.now() - startTime > MAX_RUNTIME_MS) break;

        try {
          const wasNotFound = customer.totalLogins === -1;
          const bubbleData = await bubbleService.syncUserData(customer.email);
          totalProcessed++;

          if (bubbleData.totalLogins > 0 || bubbleData.user) {
            const hasActivity = bubbleData.cratesCreated > 0 || bubbleData.tracksAdded > 0;
            
            // Fetch desktop app usage if we have a bubble user ID
            let desktopUsage = { totalFetches: 0, recentFetches: 0, lastUsedAt: null as Date | null };
            if (bubbleData.bubbleUserId) {
              desktopUsage = await bubbleService.getDesktopAppUsage(bubbleData.bubbleUserId);
            }
            
            // Extract name from Kartra data if customer doesn't have one
            let nameToSet: string | undefined = undefined;
            if (!customer.name && (bubbleData.kartraFirstName || bubbleData.kartraLastName)) {
              const fullName = [bubbleData.kartraFirstName, bubbleData.kartraLastName].filter(Boolean).join(" ");
              if (fullName) {
                nameToSet = fullName;
              }
            }
            
            const tempCustomer = {
              ...customer,
              bubbleUserId: bubbleData.bubbleUserId,
              firstLoginAt: bubbleData.firstLogin,
              lastLoginAt: bubbleData.lastLogin,
              totalLogins: bubbleData.totalLogins,
              cratesCreated: bubbleData.cratesCreated,
              firstActivityAt: hasActivity ? bubbleData.firstLogin : customer.firstActivityAt,
            };
            const stage = calculateStage(tempCustomer);
            const stuckDays = calculateStuckDays(stage, tempCustomer);

            await prisma.customer.update({
              where: { id: customer.id },
              data: {
                bubbleUserId: bubbleData.bubbleUserId,
                firstLoginAt: bubbleData.firstLogin,
                lastLoginAt: bubbleData.lastLogin,
                totalLogins: bubbleData.totalLogins,
                cratesCreated: bubbleData.cratesCreated,
                tracksAdded: bubbleData.tracksAdded,
                firstActivityAt: hasActivity ? bubbleData.firstLogin : customer.firstActivityAt,
                currentStage: stage,
                stuckSinceDays: stuckDays,
                desktopFetches: desktopUsage.totalFetches,
                desktopRecentFetches: desktopUsage.recentFetches,
                desktopLastUsedAt: desktopUsage.lastUsedAt,
                ...(nameToSet && { name: nameToSet }),
              },
            });

            if (wasNotFound) totalRetried++;
            totalUpdated++;
          } else {
            totalNotFound++;
            // Mark as not found but update timestamp so it gets retried later
            await prisma.customer.update({
              where: { id: customer.id },
              data: { totalLogins: -1, updatedAt: new Date() },
            });
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unknown error';
          errors.push(`${customer.email}: ${msg}`);
        }

        await new Promise(resolve => setTimeout(resolve, API_DELAY_MS));
      }

      batchCount++;
    }

    // Count remaining
    const remaining = await prisma.customer.count({
      where: {
        OR: [
          { bubbleUserId: null, totalLogins: 0 },
          { totalLogins: -1, updatedAt: { lt: retryThreshold } },
        ],
      },
    });

    const duration = Date.now() - startTime;
    console.log(`[Bubble Sync] Done: ${totalUpdated} updated (${totalRetried} retried), ${totalNotFound} not found, ${remaining} remaining (${duration}ms)`);

    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: errors.length > 0 ? 'completed_with_errors' : 'success',
        message: `Synced ${totalUpdated} customers (${totalRetried} retried from not-found)`,
        recordsProcessed: totalProcessed,
        recordsUpdated: totalUpdated,
        recordsNotFound: totalNotFound,
        recordsRemaining: remaining,
        durationMs: duration,
        errorDetails: errors.length > 0 ? JSON.stringify(errors.slice(0, 20)) : null,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      syncLogId: syncLog.id,
      batches: batchCount,
      processed: totalProcessed,
      updated: totalUpdated,
      retried: totalRetried,
      notFound: totalNotFound,
      remaining,
      duration: `${duration}ms`,
    });
  } catch (error) {
    console.error('[Bubble Sync] Error:', error);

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
