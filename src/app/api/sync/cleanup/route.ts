import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

const CRON_SECRET = process.env.CRON_SECRET || '';

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const daysBack = body.daysBack || 180;

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysBack);

  try {
    // Count before
    const totalBefore = await prisma.customer.count();
    const toDelete = await prisma.customer.count({
      where: {
        OR: [
          { purchasedAt: { lt: cutoffDate } },
          { purchasedAt: null },
        ],
      },
    });

    // Delete old customers (cascades to events, tickets, errors, imports)
    const deleted = await prisma.customer.deleteMany({
      where: {
        OR: [
          { purchasedAt: { lt: cutoffDate } },
          { purchasedAt: null },
        ],
      },
    });

    const totalAfter = await prisma.customer.count();

    return NextResponse.json({
      success: true,
      daysBack,
      cutoffDate: cutoffDate.toISOString(),
      totalBefore,
      deleted: deleted.count,
      totalAfter,
    });
  } catch (error) {
    console.error('[Cleanup] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Cleanup failed' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.replace('Bearer ', '');

  if (!CRON_SECRET || providedSecret !== CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const daysBack = parseInt(searchParams.get('daysBack') || '180', 10);

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysBack);

  // Preview what would be deleted
  const total = await prisma.customer.count();
  const toKeep = await prisma.customer.count({
    where: {
      purchasedAt: { gte: cutoffDate },
    },
  });
  const toDelete = total - toKeep;

  return NextResponse.json({
    preview: true,
    daysBack,
    cutoffDate: cutoffDate.toISOString(),
    total,
    toKeep,
    toDelete,
  });
}



