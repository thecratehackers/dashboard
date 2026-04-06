import { prisma } from "./prisma";
import { getSocialMetricsData, type SocialMetricsData } from "./social-metrics";
import { getMetricoolLiveData, type MetricoolLiveData } from "./metricool-live";
import { getYouTubeData, type YouTubeData } from "./youtube";
import { getFreshdeskLiveStats } from "./freshdesk-live";
import { getSlackFeeds, type SlackDashboardData } from "./slack";

export interface DashboardData {
  // Revenue (from Transaction table — single source of truth)
  revenue: {
    thisWeek: number;
    d7: number;
    d30: number;
    d90: number;
    d365: number;
    allTime: number;
    prevWeek: number; // For delta
    prev30d: number;
    prev90d: number;
  };

  // Members
  members: {
    total: number;
    new7d: number;
    new30d: number;
    new90d: number;
    new365d: number;
    activeUsers: number; // Engaged stage
  };

  // Churn (from Transaction table — more accurate than Customer.canceledAt)
  churn: {
    cancellations30d: number;
    cancellations90d: number;
    failedPayments30d: number;
    failedPayments90d: number;
    refunds30d: number;
    voluntaryTotal: number;
    involuntaryTotal: number;
    totalChurned: number;
    rate30d: number; // percentage
  };

  // Plan breakdown
  planBreakdown: { plan: string; count: number; revenue: number }[];

  // Desktop adoption
  desktopAdoption: {
    totalDesktopUsers: number;
    adoptionPercent: number;
    avgFetches: number;
    recentActive: number;
  };

  // Support (Freshdesk)
  supportStats: {
    open: number;
    pending: number;
    resolved: number;
    closed: number;
    recentTickets: { subject: string; status: string; date: string }[];
  };

  // Social + YouTube
  socialMetrics: SocialMetricsData;
  metricoolLive: MetricoolLiveData;
  youtube: YouTubeData;

  // Slack feeds
  slack: SlackDashboardData;

  // Sparklines
  dailyRevenue: number[]; // 30 days
  dailyNewMembers: number[]; // 30 days
}

export async function getDashboardData(): Promise<DashboardData> {
  const now = new Date();
  const d7 = new Date(now.getTime() - 7 * 86400000);
  const d14 = new Date(now.getTime() - 14 * 86400000);
  const d30 = new Date(now.getTime() - 30 * 86400000);
  const d60 = new Date(now.getTime() - 60 * 86400000);
  const d90 = new Date(now.getTime() - 90 * 86400000);
  const d180 = new Date(now.getTime() - 180 * 86400000);
  const d365 = new Date(now.getTime() - 365 * 86400000);

  // This week (Monday start)
  const dayOfWeek = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
  monday.setHours(0, 0, 0, 0);
  const prevMonday = new Date(monday.getTime() - 7 * 86400000);

  // Batch 1: Revenue periods from Transaction table (5 queries)
  const [revWeek, revPrevWeek, rev7d, rev30d, rev90d] = await Promise.all([
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: monday } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: prevMonday, lt: monday } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: d7 } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: d30 } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: d90 } },
    }).catch(() => ({ _sum: { amount: null } })),
  ]);

  // Batch 2: More revenue + member counts (5 queries)
  const [rev365d, revAllTime, revPrev30d, totalCustomers, activeUsers] = await Promise.all([
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: d365 } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { transactionType: { in: ["sale", "rebill"] }, occurredAt: { gte: d60, lt: d30 } },
    }).catch(() => ({ _sum: { amount: null } })),
    prisma.customer.count(),
    prisma.customer.count({ where: { currentStage: "engaged" } }),
  ]);

  // Batch 3: New members by period + plans (5 queries)
  const [new7d, new30d, new90d, new365d, planGroups] = await Promise.all([
    prisma.customer.count({ where: { purchasedAt: { gte: d7 } } }),
    prisma.customer.count({ where: { purchasedAt: { gte: d30 } } }),
    prisma.customer.count({ where: { purchasedAt: { gte: d90 } } }),
    prisma.customer.count({ where: { purchasedAt: { gte: d365 } } }),
    prisma.customer.groupBy({
      by: ["planType"],
      _count: true,
      _sum: { amountPaid: true },
      where: { planType: { not: null } },
    }),
  ]);

  // Batch 4: Churn from Transaction table (accurate, not stale Customer data)
  const [cancels30d, cancels90d, failed30d, failed90d, refunds30d] = await Promise.all([
    prisma.transaction.count({ where: { transactionType: "cancellation", occurredAt: { gte: d30 } } }).catch(() => 0),
    prisma.transaction.count({ where: { transactionType: "cancellation", occurredAt: { gte: d90 } } }).catch(() => 0),
    prisma.transaction.count({ where: { transactionType: "failed_payment", occurredAt: { gte: d30 } } }).catch(() => 0),
    prisma.transaction.count({ where: { transactionType: "failed_payment", occurredAt: { gte: d90 } } }).catch(() => 0),
    prisma.transaction.count({ where: { transactionType: "refund", occurredAt: { gte: d30 } } }).catch(() => 0),
  ]);

  // Batch 5: Desktop + churn totals (4 queries)
  const [desktopUsers, desktopAvg, voluntaryChurn, involuntaryChurn] = await Promise.all([
    prisma.customer.count({ where: { desktopFetches: { gt: 0 } } }),
    prisma.customer.aggregate({
      _avg: { desktopFetches: true },
      where: { desktopFetches: { gt: 0 } },
    }),
    prisma.customer.count({ where: { churnType: "voluntary" } }).catch(() => 0),
    prisma.customer.count({ where: { churnType: "involuntary" } }).catch(() => 0),
  ]);

  // Batch 6: Support (Freshdesk LIVE from API, not stale DB)
  const [freshdeskLive, desktopRecent] = await Promise.all([
    getFreshdeskLiveStats(),
    prisma.customer.count({ where: { desktopLastUsedAt: { gte: d7 } } }),
  ]);

  // Batch 7: Daily revenue sparkline (raw SQL)
  const dailyRevRaw = await prisma
    .$queryRaw<{ date: string; total: string }[]>`
    SELECT DATE("occurredAt") as date, SUM(amount)::text as total
    FROM "Transaction"
    WHERE "occurredAt" >= ${d30}
    AND "transactionType" IN ('sale', 'rebill')
    GROUP BY DATE("occurredAt")
    ORDER BY date ASC
  `
    .catch((): { date: string; total: string }[] => []);

  // Daily new members sparkline
  const dailyMembersRaw = await prisma
    .$queryRaw<{ date: string; count: bigint }[]>`
    SELECT DATE("purchasedAt") as date, COUNT(*)::bigint as count
    FROM "Customer"
    WHERE "purchasedAt" >= ${d30}
    GROUP BY DATE("purchasedAt")
    ORDER BY date ASC
  `
    .catch((): { date: string; count: bigint }[] => []);

  // Batch 8: Social + YouTube + Metricool Live (external APIs)
  const metricoolLive = await getMetricoolLiveData().catch(() => ({
    platforms: [],
    lastUpdated: new Date(),
  }));

  const socialMetrics = await getSocialMetricsData().catch(() => ({
    platforms: [],
    lastUpdated: null,
    totalFollowers: 0,
    totalImpressions: 0,
    totalInteractions: 0,
  }));

  const youtube = await getYouTubeData().catch(() => ({
    channel: null,
    recentVideos: [],
    topVideos: [],
  }));

  // Batch 9: Slack feeds (bug reports + feature requests)
  const slack = await getSlackFeeds().catch(() => ({
    featureRequests: { name: "Feature Requests", channelId: "", messages: [], total: 0 },
    bugReports: { name: "Bug Reports", channelId: "", messages: [], total: 0 },
  }));

  // Build sparklines (fill gaps)
  const revMap = new Map(dailyRevRaw.map((r) => [String(r.date).split("T")[0], parseFloat(r.total) || 0]));
  const memMap = new Map(dailyMembersRaw.map((r) => [String(r.date).split("T")[0], Number(r.count)]));
  const dailyRevenue: number[] = [];
  const dailyNewMembers: number[] = [];
  for (let i = 29; i >= 0; i--) {
    const key = new Date(now.getTime() - i * 86400000).toISOString().split("T")[0];
    dailyRevenue.push(revMap.get(key) || 0);
    dailyNewMembers.push(memMap.get(key) || 0);
  }

  // Churn rate from transactions (more accurate)
  const totalNotChurned = totalCustomers - voluntaryChurn - involuntaryChurn;
  const churnRate30d = totalNotChurned > 0 ? ((cancels30d + failed30d) / totalNotChurned) * 100 : 0;

  // Support stats (now from live Freshdesk API)

  // Plan breakdown
  const planBreakdown = planGroups
    .map((p) => ({ plan: p.planType || "Unknown", count: p._count, revenue: p._sum.amountPaid || 0 }))
    .sort((a, b) => b.count - a.count);

  return {
    revenue: {
      thisWeek: revWeek._sum.amount || 0,
      d7: rev7d._sum.amount || 0,
      d30: rev30d._sum.amount || 0,
      d90: rev90d._sum.amount || 0,
      d365: rev365d._sum.amount || 0,
      allTime: revAllTime._sum.amount || 0,
      prevWeek: revPrevWeek._sum.amount || 0,
      prev30d: revPrev30d._sum.amount || 0,
      prev90d: 0,
    },
    members: {
      total: totalCustomers,
      new7d,
      new30d,
      new90d,
      new365d,
      activeUsers,
    },
    churn: {
      cancellations30d: cancels30d,
      cancellations90d: cancels90d,
      failedPayments30d: failed30d,
      failedPayments90d: failed90d,
      refunds30d,
      voluntaryTotal: voluntaryChurn,
      involuntaryTotal: involuntaryChurn,
      totalChurned: voluntaryChurn + involuntaryChurn,
      rate30d: churnRate30d,
    },
    planBreakdown,
    desktopAdoption: {
      totalDesktopUsers: desktopUsers,
      adoptionPercent: activeUsers > 0 ? (desktopUsers / activeUsers) * 100 : 0,
      avgFetches: desktopAvg._avg.desktopFetches || 0,
      recentActive: desktopRecent,
    },
    supportStats: {
      open: freshdeskLive.open,
      pending: freshdeskLive.pending,
      resolved: freshdeskLive.resolved,
      closed: freshdeskLive.closed,
      recentTickets: freshdeskLive.recentTickets,
    },
    socialMetrics,
    metricoolLive,
    youtube,
    slack,
    dailyRevenue,
    dailyNewMembers,
  };
}
