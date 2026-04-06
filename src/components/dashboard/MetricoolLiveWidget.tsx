import { WidgetContainer } from "./WidgetContainer";
import type { MetricoolLiveData } from "@/lib/metricool-live";

interface MetricoolLiveWidgetProps {
  data: MetricoolLiveData;
}

function fmt(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

const PLATFORM_COLORS: Record<string, string> = {
  instagram: "var(--ch-vivid)",
  facebook: "var(--ch-gold)",
  twitch: "var(--ch-orange)",
};

const KEY_METRICS: Record<string, string[]> = {
  instagram: ["followers", "reach", "views", "accounts_engaged"],
  facebook: ["follows", "views", "posts_impressions", "actions_post_reactions_total"],
  twitch: ["followers", "subscribers"],
};

function formatMetricName(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function MetricoolLiveWidget({ data }: MetricoolLiveWidgetProps) {
  if (data.platforms.length === 0) {
    return (
      <WidgetContainer id="metricool-live" title="Social Media" badge="Metricool">
        <p className="text-xs text-[var(--dash-muted)]">No Metricool API data. Check API token.</p>
      </WidgetContainer>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-4 px-3 py-1.5 bg-[var(--dash-surface)] border border-[var(--dash-border)] mb-2">
        <span className="widget-label">Social Media</span>
        <span className="text-[9px] text-[var(--dash-positive)] uppercase tracking-wider ml-auto">Live via Metricool API</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
        {data.platforms.map((p, i) => {
          const color = PLATFORM_COLORS[p.platform] || "var(--dash-muted)";
          const keyList = KEY_METRICS[p.platform] || Object.keys(p.metrics).slice(0, 4);

          return (
            <div key={i} className="bg-[var(--dash-surface)] border border-[var(--dash-border)] p-3">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-2 h-2" style={{ backgroundColor: color }} />
                <span
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ fontFamily: "var(--font-rubik)", color }}
                >
                  {p.platform}
                </span>
                <span className="text-[9px] text-[var(--dash-muted)] ml-auto truncate">
                  {p.accountName}
                </span>
              </div>

              {/* Primary metric */}
              {p.metrics.followers !== undefined && (
                <div className="mb-2">
                  <span className="stat-number text-xl" style={{ color }}>
                    {fmt(p.metrics.followers)}
                  </span>
                  <span className="widget-label ml-2">Followers</span>
                </div>
              )}

              {/* Secondary metrics */}
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {keyList
                  .filter((k) => k !== "followers" && p.metrics[k] !== undefined)
                  .map((k) => (
                    <div key={k} className="flex flex-col">
                      <span className="text-[9px] text-[var(--dash-muted)] uppercase">
                        {formatMetricName(k)}
                      </span>
                      <span className="stat-number text-xs">
                        {fmt(p.metrics[k])}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
