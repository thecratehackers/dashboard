import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { bubbleService } from '@/lib/bubble';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { email } = body;

    // Test connection first
    const connectionTest = await bubbleService.testConnection();
    if (!connectionTest.success) {
      return NextResponse.json({
        success: false,
        error: connectionTest.error || 'Failed to connect to Bubble',
      }, { status: 500 });
    }

    console.log(`[Bubble Sync] Connected. Users: ${connectionTest.userCount}, App logins: ${connectionTest.appCount}, Crates: ${connectionTest.crateCount}`);

    // If email provided, sync single customer
    if (email) {
      return syncSingleCustomer(email);
    }

    return syncAllCustomers();
  } catch (error) {
    console.error('[Bubble Sync] Error:', error);
    return NextResponse.json(
      { error: 'Failed to sync with Bubble' },
      { status: 500 }
    );
  }
}

async function syncSingleCustomer(email: string) {
  const customer = await prisma.customer.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!customer) {
    return NextResponse.json(
      { error: 'Customer not found in database' },
      { status: 404 }
    );
  }

  const bubbleData = await bubbleService.syncUserData(email);

  if (!bubbleData.user && bubbleData.totalLogins === 0) {
    return NextResponse.json({
      success: false,
      message: 'User not found in Bubble',
    });
  }

  // Activity includes crates OR tracks
  const hasActivity = bubbleData.cratesCreated > 0 || bubbleData.tracksAdded > 0;

  // Update customer with Bubble data
  const updated = await prisma.customer.update({
    where: { email: email.toLowerCase() },
    data: {
      bubbleUserId: bubbleData.bubbleUserId,
      firstLoginAt: bubbleData.firstLogin,
      lastLoginAt: bubbleData.lastLogin,
      totalLogins: bubbleData.totalLogins,
      cratesCreated: bubbleData.cratesCreated,
      tracksAdded: bubbleData.tracksAdded,
      firstActivityAt: hasActivity ? (bubbleData.firstLogin || customer.firstActivityAt) : customer.firstActivityAt,
    },
  });

  // Recalculate stage
  const stage = calculateStage(updated);
  const stuckDays = calculateStuckDays(stage, updated);

  await prisma.customer.update({
    where: { id: updated.id },
    data: {
      currentStage: stage,
      stuckSinceDays: stuckDays,
    },
  });

  return NextResponse.json({
    success: true,
    bubbleUserId: bubbleData.bubbleUserId,
    totalLogins: bubbleData.totalLogins,
    cratesCreated: bubbleData.cratesCreated,
    tracksAdded: bubbleData.tracksAdded,
    updatedStage: stage,
  });
}

async function syncAllCustomers() {
  const BATCH_SIZE = 20; // Process 20 at a time to avoid timeout
  
  // Count total customers that need syncing
  const remaining = await prisma.customer.count({
    where: {
      OR: [
        { bubbleUserId: null },
        { totalLogins: 0 },
      ],
    },
  });

  if (remaining === 0) {
    return NextResponse.json({
      success: true,
      message: 'All customers already synced',
      processed: 0,
      updated: 0,
      notFound: 0,
      remaining: 0,
    });
  }

  console.log(`[Bubble Sync] ${remaining} customers need syncing, processing ${BATCH_SIZE}`);

  // Get ONE batch of customers
  const customers = await prisma.customer.findMany({
    where: {
      OR: [
        { bubbleUserId: null },
        { totalLogins: 0 },
      ],
    },
    orderBy: { id: 'asc' },
    take: BATCH_SIZE,
  });

  let processed = 0;
  let updated = 0;
  let notFound = 0;
  const errors: string[] = [];

  for (const customer of customers) {
    try {
      const bubbleData = await bubbleService.syncUserData(customer.email);
      processed++;

      if (bubbleData.totalLogins > 0 || bubbleData.user) {
        const hasActivity = bubbleData.cratesCreated > 0 || bubbleData.tracksAdded > 0;
        
        const updatedCustomer = await prisma.customer.update({
          where: { id: customer.id },
          data: {
            bubbleUserId: bubbleData.bubbleUserId,
            firstLoginAt: bubbleData.firstLogin,
            lastLoginAt: bubbleData.lastLogin,
            totalLogins: bubbleData.totalLogins,
            cratesCreated: bubbleData.cratesCreated,
            tracksAdded: bubbleData.tracksAdded,
            firstActivityAt: hasActivity ? (bubbleData.firstLogin || customer.firstActivityAt) : customer.firstActivityAt,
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
        console.log(`[Bubble Sync] Updated: ${customer.email} - ${bubbleData.totalLogins} logins, ${bubbleData.cratesCreated} crates, ${bubbleData.tracksAdded} tracks`);
      } else {
        notFound++;
        // Mark for retry later (don't permanently skip)
        await prisma.customer.update({
          where: { id: customer.id },
          data: { totalLogins: -1, updatedAt: new Date() },
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      errors.push(`${customer.email}: ${message}`);
      console.error(`[Bubble Sync] Error for ${customer.email}:`, err);
    }

    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 30));
  }

  const newRemaining = remaining - processed;

  return NextResponse.json({
    success: true,
    processed,
    updated,
    notFound,
    remaining: newRemaining,
    errors: errors.slice(0, 5),
    totalErrors: errors.length,
  });
}
