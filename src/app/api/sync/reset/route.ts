import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { calculateStage, calculateStuckDays } from '@/lib/journey';

export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const { email, resetAll, resetNotFound } = body;

  try {
    if (email) {
      // Reset single customer
      const customer = await prisma.customer.findUnique({
        where: { email: email.toLowerCase() },
      });

      if (!customer) {
        return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
      }

      await prisma.customer.update({
        where: { id: customer.id },
        data: {
          bubbleUserId: null,
          totalLogins: 0,
          updatedAt: new Date(),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Reset ${email} for re-sync`,
        customer: { id: customer.id, email: customer.email },
      });
    }

    if (resetNotFound) {
      // Reset all customers marked as "not found" (-1)
      const result = await prisma.customer.updateMany({
        where: { totalLogins: -1 },
        data: {
          totalLogins: 0,
          updatedAt: new Date(),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Reset ${result.count} "not found" customers for re-sync`,
        count: result.count,
      });
    }

    if (resetAll) {
      // Reset all customers (careful!)
      const result = await prisma.customer.updateMany({
        data: {
          bubbleUserId: null,
          totalLogins: 0,
          updatedAt: new Date(),
        },
      });

      return NextResponse.json({
        success: true,
        message: `Reset ALL ${result.count} customers for re-sync`,
        count: result.count,
      });
    }

    return NextResponse.json({
      error: 'Provide email, resetNotFound, or resetAll parameter',
    }, { status: 400 });
  } catch (error) {
    console.error('[Reset Sync] Error:', error);
    return NextResponse.json(
      { error: 'Failed to reset' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Get sync status summary
    const [total, synced, notFound, needsSync] = await Promise.all([
      prisma.customer.count(),
      prisma.customer.count({ where: { bubbleUserId: { not: null } } }),
      prisma.customer.count({ where: { totalLogins: -1 } }),
      prisma.customer.count({ where: { bubbleUserId: null, totalLogins: 0 } }),
    ]);

    // Get stage distribution
    const stageDistribution = await prisma.customer.groupBy({
      by: ['currentStage'],
      _count: { id: true },
    });

    // Get recent sync logs
    const recentLogs = await prisma.syncLog.findMany({
      orderBy: { startedAt: 'desc' },
      take: 5,
      select: {
        id: true,
        source: true,
        status: true,
        message: true,
        recordsUpdated: true,
        recordsRemaining: true,
        startedAt: true,
      },
    });

    return NextResponse.json({
      syncStatus: {
        total,
        synced,
        notFound,
        needsSync,
        syncedPercent: total > 0 ? Math.round((synced / total) * 100) : 0,
      },
      stageDistribution: stageDistribution.reduce((acc, item) => {
        acc[item.currentStage] = item._count.id;
        return acc;
      }, {} as Record<string, number>),
      recentLogs,
    });
  } catch (error) {
    console.error('[Sync Status] Error:', error);
    return NextResponse.json(
      { error: 'Failed to get sync status' },
      { status: 500 }
    );
  }
}
