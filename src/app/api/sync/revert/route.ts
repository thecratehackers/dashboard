import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

// Revert customer(s) to a previous snapshot
export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { snapshotId, syncLogId, customerId } = body;

    let snapshots: Array<{
      id: string;
      customerId: string;
      fullData: string;
    }> = [];

    if (snapshotId) {
      // Revert single snapshot
      const snapshot = await prisma.customerSnapshot.findUnique({
        where: { id: snapshotId },
      });
      if (snapshot) snapshots = [snapshot];
    } else if (syncLogId) {
      // Revert all snapshots from a sync run
      snapshots = await prisma.customerSnapshot.findMany({
        where: { syncLogId },
      });
    } else if (customerId) {
      // Revert to most recent snapshot for a customer
      const snapshot = await prisma.customerSnapshot.findFirst({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
      });
      if (snapshot) snapshots = [snapshot];
    } else {
      return NextResponse.json(
        { error: 'Must provide snapshotId, syncLogId, or customerId' },
        { status: 400 }
      );
    }

    if (snapshots.length === 0) {
      return NextResponse.json(
        { error: 'No snapshots found to revert' },
        { status: 404 }
      );
    }

    console.log(`[Revert] Reverting ${snapshots.length} customer(s)`);

    // Create a sync log for this revert operation
    const revertLog = await prisma.syncLog.create({
      data: {
        source: 'revert',
        jobType: 'revert',
        status: 'running',
        message: `Reverting ${snapshots.length} customer(s)`,
      },
    });

    let reverted = 0;
    const errors: string[] = [];

    for (const snapshot of snapshots) {
      try {
        const fullData = JSON.parse(snapshot.fullData);
        
        // Create a snapshot of current state before reverting
        const currentCustomer = await prisma.customer.findUnique({
          where: { id: snapshot.customerId },
        });
        
        if (currentCustomer) {
          await prisma.customerSnapshot.create({
            data: {
              customerId: currentCustomer.id,
              email: currentCustomer.email,
              name: currentCustomer.name,
              currentStage: currentCustomer.currentStage,
              totalLogins: currentCustomer.totalLogins,
              cratesCreated: currentCustomer.cratesCreated,
              tracksAdded: currentCustomer.tracksAdded,
              firstLoginAt: currentCustomer.firstLoginAt,
              lastLoginAt: currentCustomer.lastLoginAt,
              firstActivityAt: currentCustomer.firstActivityAt,
              bubbleUserId: currentCustomer.bubbleUserId,
              fullData: JSON.stringify(currentCustomer),
              reason: 'pre_revert',
              syncLogId: revertLog.id,
            },
          });
        }

        // Restore from snapshot
        const updatedCustomer = await prisma.customer.update({
          where: { id: snapshot.customerId },
          data: {
            bubbleUserId: fullData.bubbleUserId,
            totalLogins: fullData.totalLogins,
            cratesCreated: fullData.cratesCreated,
            tracksAdded: fullData.tracksAdded,
            firstLoginAt: fullData.firstLoginAt ? new Date(fullData.firstLoginAt) : null,
            lastLoginAt: fullData.lastLoginAt ? new Date(fullData.lastLoginAt) : null,
            firstActivityAt: fullData.firstActivityAt ? new Date(fullData.firstActivityAt) : null,
          },
        });

        // Recalculate stage
        const stage = calculateStage(updatedCustomer);
        const stuckDays = calculateStuckDays(stage, updatedCustomer);

        await prisma.customer.update({
          where: { id: snapshot.customerId },
          data: {
            currentStage: stage,
            stuckSinceDays: stuckDays,
          },
        });

        reverted++;
        console.log(`[Revert] Reverted: ${fullData.email}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        errors.push(`${snapshot.customerId}: ${msg}`);
        console.error(`[Revert] Error:`, err);
      }
    }

    // Update revert log
    await prisma.syncLog.update({
      where: { id: revertLog.id },
      data: {
        status: errors.length > 0 ? 'completed_with_errors' : 'success',
        message: `Reverted ${reverted} of ${snapshots.length} customers`,
        recordsProcessed: snapshots.length,
        recordsUpdated: reverted,
        errorDetails: errors.length > 0 ? JSON.stringify(errors) : null,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      reverted,
      total: snapshots.length,
      revertLogId: revertLog.id,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    console.error('[Revert] Error:', error);
    return NextResponse.json(
      { error: 'Failed to revert', details: error instanceof Error ? error.message : 'Unknown' },
      { status: 500 }
    );
  }
}




