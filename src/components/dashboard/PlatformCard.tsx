interface PlatformCardProps {
  platform: string;
  accountName: string;
  metrics: Record<string, number>;
  deltas: Record<string, number>;
}

const PLATFORM_CONFIG: Record<
  string,
  { label: string; color: string; primaryMetric: string; secondaryMetrics: string[] }
> = {
  instagram: {
    label: "Instagram",
    color: "var(--ch-vivid)",
    primaryMetric: "followers",
    secondaryMetrics: ["impressions", "total_content", "reel_interactions"],
  },
  youtube: {
    label: "YouTube",
    color: "var(--dash-negative)",
    primaryMetric: "subscribers",
    secondaryMetrics: ["video_views", "revenue", "videos"],
  },
  facebook: {
    label: "Facebook",
    color: "var(--ch-gold)",
    primaryMetric: "followers",
    secondaryMetrics: ["impressions", "views"],
  },
  twitch: {
    label: "Twitch",
    color: "var(--ch-orange)",
    primaryMetric: "followers",
    secondaryMetrics: ["subscribers"],
  },
};

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatMetricName(name: string): string {
  return name
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace("Post ", "")
    .replace("Reel ", "");
}

export function PlatformCard({
  platform,
  accountName,
  metrics,
  deltas,
}: PlatformCardProps) {
  const config = PLATFORM_CONFIG[platform] || {
    label: platform,
    color: "var(--dash-muted)",
    primaryMetric: "followers",
    secondaryMetrics: [],
  };

  const primaryValue = metrics[config.primaryMetric] || 0;
  const primaryDelta = deltas[config.primaryMetric];

  return (
    <div className="bg-[var(--dash-surface)] border border-[var(--dash-border)] p-3">
      {/* Platform header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div
            className="w-2 h-2"
            style={{ backgroundColor: config.color }}
          />
          <span
            className="text-[11px] font-semibold uppercase tracking-wider"
            style={{ fontFamily: "var(--font-rubik)", color: config.color }}
          >
            {config.label}
          </span>
        </div>
        <span className="text-[9px] text-[var(--dash-muted)] truncate max-w-[120px]">
          {accountName}
        </span>
      </div>

      {/* Primary metric */}
      <div className="flex items-baseline gap-2 mb-2">
        <span
          className="stat-number text-xl"
          style={{ color: config.color }}
        >
          {formatNumber(primaryValue)}
        </span>
        <span className="widget-label">{config.primaryMetric.replace(/_/g, " ")}</span>
        {primaryDelta !== undefined && (
          <span
            className={`text-[10px] font-medium ml-auto ${
              primaryDelta > 0
                ? "text-[var(--dash-positive)]"
                : primaryDelta < 0
                  ? "text-[var(--dash-negative)]"
                  : "text-[var(--dash-muted)]"
            }`}
          >
            {primaryDelta > 0 ? "\u25B2" : primaryDelta < 0 ? "\u25BC" : "\u2014"}{" "}
            {Math.abs(primaryDelta).toFixed(1)}%
          </span>
        )}
      </div>

      {/* Secondary metrics */}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {config.secondaryMetrics.map((key) => {
          const val = metrics[key];
          if (val === undefined) return null;
          return (
            <div key={key} className="flex flex-col">
              <span className="text-[9px] text-[var(--dash-muted)] uppercase">
                {formatMetricName(key)}
              </span>
              <span className="stat-number text-xs">
                {key === "revenue" ? `$${val.toFixed(2)}` : formatNumber(val)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
