import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

// Get sync history
export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const limit = parseInt(searchParams.get('limit') || '50', 10);
  const source = searchParams.get('source'); // bubble, kartra, etc.

  try {
    const logs = await prisma.syncLog.findMany({
      where: source ? { source } : undefined,
      orderBy: { startedAt: 'desc' },
      take: limit,
    });

    // Get summary stats
    const totalRuns = await prisma.syncLog.count();
    const successfulRuns = await prisma.syncLog.count({ where: { status: 'success' } });
    const failedRuns = await prisma.syncLog.count({ where: { status: 'failed' } });
    
    const lastSync = await prisma.syncLog.findFirst({
      where: { status: 'success' },
      orderBy: { completedAt: 'desc' },
    });

    return NextResponse.json({
      logs,
      summary: {
        totalRuns,
        successfulRuns,
        failedRuns,
        lastSuccessfulSync: lastSync?.completedAt || null,
      },
    });
  } catch (error) {
    console.error('[Sync History] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch sync history' },
      { status: 500 }
    );
  }
}




