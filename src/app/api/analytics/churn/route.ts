import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

interface ChurnDataPoint {
  dayRange: string;
  days: number;
  count: number;
  percentage: number;
  cumulative: number;
}

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Get all cancelled customers with both purchase and cancel dates
  const cancelledCustomers = await prisma.customer.findMany({
    where: {
      canceledAt: { not: null },
      purchasedAt: { not: null },
    },
    select: {
      purchasedAt: true,
      canceledAt: true,
    },
  });

  // Calculate days to churn for each customer
  const daysToChurn: number[] = cancelledCustomers.map((c) => {
    const purchaseDate = new Date(c.purchasedAt!);
    const cancelDate = new Date(c.canceledAt!);
    const diffTime = cancelDate.getTime() - purchaseDate.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays); // Ensure non-negative
  });

  // Define day buckets (more granular for early days)
  const buckets = [
    { label: '0-7', min: 0, max: 7 },
    { label: '8-14', min: 8, max: 14 },
    { label: '15-30', min: 15, max: 30 },
    { label: '31-60', min: 31, max: 60 },
    { label: '61-90', min: 61, max: 90 },
    { label: '91-180', min: 91, max: 180 },
    { label: '181-365', min: 181, max: 365 },
    { label: '365+', min: 366, max: Infinity },
  ];

  const totalCancelled = daysToChurn.length;
  let cumulativeCount = 0;

  const churnData: ChurnDataPoint[] = buckets.map((bucket) => {
    const count = daysToChurn.filter(
      (d) => d >= bucket.min && d <= bucket.max
    ).length;
    cumulativeCount += count;
    return {
      dayRange: bucket.label,
      days: bucket.min,
      count,
      percentage: totalCancelled > 0 ? (count / totalCancelled) * 100 : 0,
      cumulative:
        totalCancelled > 0 ? (cumulativeCount / totalCancelled) * 100 : 0,
    };
  });

  // Also get daily granularity for first 30 days
  const dailyData: { day: number; count: number; percentage: number }[] = [];
  for (let day = 0; day <= 30; day++) {
    const count = daysToChurn.filter((d) => d === day).length;
    dailyData.push({
      day,
      count,
      percentage: totalCancelled > 0 ? (count / totalCancelled) * 100 : 0,
    });
  }

  // Calculate key metrics
  const medianDays =
    daysToChurn.length > 0
      ? daysToChurn.sort((a, b) => a - b)[Math.floor(daysToChurn.length / 2)]
      : 0;
  const avgDays =
    daysToChurn.length > 0
      ? Math.round(daysToChurn.reduce((a, b) => a + b, 0) / daysToChurn.length)
      : 0;
  const churnedInFirstWeek = daysToChurn.filter((d) => d <= 7).length;
  const churnedInFirstMonth = daysToChurn.filter((d) => d <= 30).length;

  return NextResponse.json({
    summary: {
      totalCancelled,
      medianDaysToChurn: medianDays,
      avgDaysToChurn: avgDays,
      churnedInFirstWeek,
      churnedInFirstWeekPct:
        totalCancelled > 0
          ? ((churnedInFirstWeek / totalCancelled) * 100).toFixed(1)
          : '0',
      churnedInFirstMonth,
      churnedInFirstMonthPct:
        totalCancelled > 0
          ? ((churnedInFirstMonth / totalCancelled) * 100).toFixed(1)
          : '0',
    },
    bucketData: churnData,
    dailyData,
  });
}

