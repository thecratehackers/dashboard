const METRICOOL_TOKEN = process.env.METRICOOL_API_TOKEN || "";
const BASE = "https://app.metricool.com/api";

const PROFILES = [
  { id: process.env.METRICOOL_PROFILE_AARON || "5771229", label: "aaronthecratehacker" },
  { id: process.env.METRICOOL_PROFILE_CRATEHACKERS || "5802069", label: "cratehackers" },
];

export interface MetricoolLivePlatform {
  platform: string;
  accountName: string;
  metrics: Record<string, number>;
}

export interface MetricoolLiveData {
  platforms: MetricoolLivePlatform[];
  lastUpdated: Date;
}

async function fetchStats(blogId: string, network: string): Promise<Record<string, number> | null> {
  if (!METRICOOL_TOKEN) return null;

  // Last 30 days
  const to = new Date().toISOString().split("T")[0];
  const from = new Date(Date.now() - 30 * 86400000).toISOString().split("T")[0];

  const r = await fetch(
    `${BASE}/stats/values/${network}?blogId=${blogId}&init=${from}&end=${to}`,
    {
      headers: { "X-Mc-Auth": METRICOOL_TOKEN },
      next: { revalidate: 300 }, // Cache 5 min
    }
  );

  if (!r.ok) return null;

  try {
    const d = await r.json();
    if (!d || typeof d !== "object") return null;
    // Filter out zeros and nulls
    const metrics: Record<string, number> = {};
    for (const [k, v] of Object.entries(d)) {
      if (typeof v === "number" && v !== 0) {
        metrics[formatKey(k)] = v;
      }
    }
    return Object.keys(metrics).length > 0 ? metrics : null;
  } catch {
    return null;
  }
}

function formatKey(key: string): string {
  // Convert camelCase/snake_case to readable
  return key
    .replace(/([A-Z])/g, "_$1")
    .toLowerCase()
    .replace(/^_/, "")
    .replace(/page_/g, "");
}

export async function getMetricoolLiveData(): Promise<MetricoolLiveData> {
  if (!METRICOOL_TOKEN) {
    return { platforms: [], lastUpdated: new Date() };
  }

  const platforms: MetricoolLivePlatform[] = [];

  for (const profile of PROFILES) {
    // Instagram
    const ig = await fetchStats(profile.id, "instagram");
    if (ig) {
      platforms.push({
        platform: "instagram",
        accountName: profile.label,
        metrics: ig,
      });
    }

    // Facebook (only for CrateHackers brand — Aaron's is empty)
    if (profile.label === "cratehackers") {
      const fb = await fetchStats(profile.id, "facebook");
      if (fb) {
        platforms.push({
          platform: "facebook",
          accountName: "Crate Hackers",
          metrics: fb,
        });
      }
    }

    // Twitch
    const tw = await fetchStats(profile.id, "twitch");
    if (tw) {
      platforms.push({
        platform: "twitch",
        accountName: profile.label,
        metrics: tw,
      });
    }
  }

  return { platforms, lastUpdated: new Date() };
}
