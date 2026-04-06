import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// Health check endpoint for monitoring data integrity
// Can be called by uptime monitoring to alert on issues
export async function GET() {
  const issues: string[] = [];
  
  // Check for login before purchase anomalies
  const loginBeforePurchase = await prisma.$queryRaw<[{ count: bigint }]>`
    SELECT COUNT(*) as count FROM "Customer" 
    WHERE "firstLoginAt" IS NOT NULL 
    AND "purchasedAt" IS NOT NULL 
    AND "firstLoginAt" < "purchasedAt"
  `;
  const anomalyCount = Number(loginBeforePurchase[0].count);
  if (anomalyCount > 0) {
    issues.push(`${anomalyCount} customers with login before purchase`);
  }

  // Check for stuck syncs (running for more than 10 minutes)
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
  const stuckSyncs = await prisma.syncLog.count({
    where: {
      status: 'running',
      startedAt: { lt: tenMinAgo },
    },
  });
  if (stuckSyncs > 0) {
    issues.push(`${stuckSyncs} stuck syncs (running > 10 min)`);
  }

  // Check recent sync activity (should have syncs in last 2 hours)
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const recentSyncs = await prisma.syncLog.count({
    where: { startedAt: { gte: twoHoursAgo } },
  });
  if (recentSyncs === 0) {
    issues.push('No syncs in last 2 hours');
  }

  // Get basic stats
  const totalCustomers = await prisma.customer.count();
  const needsSync = await prisma.customer.count({
    where: { bubbleUserId: null, totalLogins: 0 },
  });

  const healthy = issues.length === 0;

  return NextResponse.json({
    healthy,
    issues,
    stats: {
      totalCustomers,
      needsSync,
      recentSyncs,
      anomalyCount,
      stuckSyncs,
    },
    checkedAt: new Date().toISOString(),
  }, { status: healthy ? 200 : 500 });
}
