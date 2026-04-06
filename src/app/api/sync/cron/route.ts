import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bubbleService } from '@/lib/bubble';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

const CRON_SECRET = process.env.CRON_SECRET || '';
const BATCH_SIZE = 50;
const MAX_RUNTIME_MS = 55000;
const API_DELAY_MS = 20;
const RETRY_INTERVAL_HOURS = 24;

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (!CRON_SECRET || authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return runSync();
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (!CRON_SECRET || authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return runSync();
}

async function runSync() {
  const startTime = Date.now();
  const results = { purchases: { created: 0, updated: 0 }, logins: { updated: 0, retried: 0, notFound: 0 } };

  const syncLog = await prisma.syncLog.create({
    data: {
      source: 'unified',
      jobType: 'sync',
      status: 'running',
      message: 'Syncing purchases and logins from Bubble',
    },
  });

  const checkTimeout = () => Date.now() - startTime > MAX_RUNTIME_MS;

  try {
    // 1. Sync recent purchases from Bubble's Kartra table (last 7 days, limited batch)
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const kartraEvents = await bubbleService.getRecentKartraEvents(since, 200);
    
    const processedEmails = new Set<string>();
    for (const event of kartraEvents) {
      if (checkTimeout()) break;
      
      const email = event.Email?.toLowerCase();
      if (!email || processedEmails.has(email)) continue;
      processedEmails.add(email);

      const existing = await prisma.customer.findUnique({ where: { email } });
      const planType = event['Access Level'] || 'unknown';
      const purchasedAt = new Date(event['Created Date']);

      if (existing) {
        if (!existing.purchasedAt || purchasedAt < existing.purchasedAt) {
          await prisma.customer.update({
            where: { email },
            data: { planType, purchasedAt, source: 'kartra' },
          });
        }
        results.purchases.updated++;
      } else {
        await prisma.customer.create({
          data: { email, planType, purchasedAt, currentStage: 'purchased', source: 'kartra' },
        });
        results.purchases.created++;
      }
      
      await new Promise(r => setTimeout(r, API_DELAY_MS));
    }

    // 2. Retry threshold - retry customers not found after 24 hours
    const retryThreshold = new Date(Date.now() - RETRY_INTERVAL_HOURS * 60 * 60 * 1000);

    // 3. Sync login data for customers who need it (if time permits)
    if (!checkTimeout()) {
      const customersToSync = await prisma.customer.findMany({
        where: {
          OR: [
            { bubbleUserId: null, totalLogins: 0 },
            { totalLogins: -1, updatedAt: { lt: retryThreshold } },
          ],
        },
        take: BATCH_SIZE,
        orderBy: { updatedAt: 'asc' },
      });

      for (const customer of customersToSync) {
        if (checkTimeout()) break;
        
        try {
          const wasNotFound = customer.totalLogins === -1;
          const bubbleData = await bubbleService.syncUserData(customer.email);
          
          if (bubbleData.user || bubbleData.totalLogins > 0) {
            const hasActivity = bubbleData.cratesCreated > 0 || bubbleData.tracksAdded > 0;
            
            const updated = await prisma.customer.update({
              where: { id: customer.id },
              data: {
                bubbleUserId: bubbleData.bubbleUserId,
                totalLogins: bubbleData.totalLogins,
                firstLoginAt: bubbleData.firstLogin,
                lastLoginAt: bubbleData.lastLogin,
                cratesCreated: bubbleData.cratesCreated,
                tracksAdded: bubbleData.tracksAdded,
                firstActivityAt: hasActivity ? bubbleData.firstLogin : customer.firstActivityAt,
              },
            });

            const stage = calculateStage(updated);
            await prisma.customer.update({
              where: { id: customer.id },
              data: { currentStage: stage, stuckSinceDays: calculateStuckDays(stage, updated) },
            });
            
            if (wasNotFound) {
              results.logins.retried++;
            }
            results.logins.updated++;
          } else {
            results.logins.notFound++;
            await prisma.customer.update({
              where: { id: customer.id },
              data: { totalLogins: -1, updatedAt: new Date() },
            });
          }

          await new Promise(r => setTimeout(r, API_DELAY_MS));
        } catch (err) {
          console.error(`[Sync] Error syncing ${customer.email}:`, err);
        }
      }
    }

    const duration = Date.now() - startTime;
    const timedOut = checkTimeout();

    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: timedOut ? 'partial' : 'success',
        message: `Purchases: +${results.purchases.created} new, ${results.purchases.updated} upd | Logins: ${results.logins.updated} synced (${results.logins.retried} retried)${timedOut ? ' [timeout]' : ''}`,
        recordsProcessed: processedEmails.size + results.logins.updated + results.logins.notFound,
        recordsCreated: results.purchases.created,
        recordsUpdated: results.purchases.updated + results.logins.updated,
        recordsNotFound: results.logins.notFound,
        durationMs: duration,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      purchases: results.purchases,
      logins: results.logins,
      timedOut,
      duration: `${duration}ms`,
    });
  } catch (error) {
    console.error('[Sync] Error:', error);
    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
        completedAt: new Date(),
        durationMs: Date.now() - startTime,
      },
    });
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 });
  }
}


