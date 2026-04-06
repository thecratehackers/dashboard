import { prisma } from "./prisma";

export interface PlatformSummary {
  platform: string;
  accountName: string;
  metrics: Record<string, number>;
  previousMetrics: Record<string, number>;
  deltas: Record<string, number>;
}

export interface SocialMetricsData {
  platforms: PlatformSummary[];
  lastUpdated: Date | null;
  totalFollowers: number;
  totalImpressions: number;
  totalInteractions: number;
}

export async function getSocialMetricsData(): Promise<SocialMetricsData> {
  // Get the two most recent upload batches
  const recentBatches = await prisma.metricUploadBatch.findMany({
    where: { source: "metricool", status: "success" },
    orderBy: { createdAt: "desc" },
    take: 2,
    select: { id: true, createdAt: true },
  });

  if (recentBatches.length === 0) {
    return {
      platforms: [],
      lastUpdated: null,
      totalFollowers: 0,
      totalImpressions: 0,
      totalInteractions: 0,
    };
  }

  const latestBatchId = recentBatches[0].id;
  const previousBatchId = recentBatches.length > 1 ? recentBatches[1].id : null;

  // Get latest snapshots
  const latestSnapshots = await prisma.metricSnapshot.findMany({
    where: { uploadBatchId: latestBatchId },
  });

  // Get previous snapshots (if exists)
  const previousSnapshots = previousBatchId
    ? await prisma.metricSnapshot.findMany({
        where: { uploadBatchId: previousBatchId },
      })
    : [];

  // Group by platform + account
  const platformMap = new Map<string, PlatformSummary>();

  for (const snap of latestSnapshots) {
    if (snap.accountName === "all_platforms") continue; // Skip combined

    const key = `${snap.platform}::${snap.accountName}`;
    if (!platformMap.has(key)) {
      platformMap.set(key, {
        platform: snap.platform,
        accountName: snap.accountName,
        metrics: {},
        previousMetrics: {},
        deltas: {},
      });
    }
    platformMap.get(key)!.metrics[snap.metricName] = snap.metricValue;
  }

  // Add previous values
  for (const snap of previousSnapshots) {
    if (snap.accountName === "all_platforms") continue;
    const key = `${snap.platform}::${snap.accountName}`;
    const entry = platformMap.get(key);
    if (entry) {
      entry.previousMetrics[snap.metricName] = snap.metricValue;
    }
  }

  // Calculate deltas
  for (const entry of platformMap.values()) {
    for (const [metric, value] of Object.entries(entry.metrics)) {
      const prev = entry.previousMetrics[metric];
      if (prev !== undefined && prev > 0) {
        entry.deltas[metric] = ((value - prev) / prev) * 100;
      }
    }
  }

  // Get combined totals from the "all_platforms" entry
  const combinedSnaps = latestSnapshots.filter(
    (s) => s.accountName === "all_platforms"
  );
  const totalFollowers =
    combinedSnaps.find((s) => s.metricName === "total_followers")
      ?.metricValue || 0;
  const totalImpressions =
    combinedSnaps.find((s) => s.metricName === "total_impressions")
      ?.metricValue || 0;
  const totalInteractions =
    combinedSnaps.find((s) => s.metricName === "total_interactions")
      ?.metricValue || 0;

  // Sort platforms in a consistent order
  const order = ["instagram", "youtube", "facebook", "twitch"];
  const platforms = Array.from(platformMap.values()).sort(
    (a, b) => order.indexOf(a.platform) - order.indexOf(b.platform)
  );

  return {
    platforms,
    lastUpdated: recentBatches[0].createdAt,
    totalFollowers,
    totalImpressions,
    totalInteractions,
  };
}
