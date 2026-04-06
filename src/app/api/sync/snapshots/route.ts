import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

// Get snapshots - optionally filtered by customer or sync log
export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const customerId = searchParams.get('customerId');
  const syncLogId = searchParams.get('syncLogId');
  const limit = parseInt(searchParams.get('limit') || '100', 10);

  try {
    const where: Record<string, unknown> = {};
    if (customerId) where.customerId = customerId;
    if (syncLogId) where.syncLogId = syncLogId;

    const snapshots = await prisma.customerSnapshot.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        customerId: true,
        email: true,
        name: true,
        currentStage: true,
        totalLogins: true,
        cratesCreated: true,
        reason: true,
        syncLogId: true,
        createdAt: true,
      },
    });

    // Group by sync log for easier display
    const groupedBySyncLog = snapshots.reduce((acc, snapshot) => {
      const key = snapshot.syncLogId || 'manual';
      if (!acc[key]) acc[key] = [];
      acc[key].push(snapshot);
      return acc;
    }, {} as Record<string, typeof snapshots>);

    return NextResponse.json({
      snapshots,
      groupedBySyncLog,
      total: snapshots.length,
    });
  } catch (error) {
    console.error('[Snapshots] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch snapshots' },
      { status: 500 }
    );
  }
}




