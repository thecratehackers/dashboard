import { WidgetContainer } from "./WidgetContainer";
import { PlatformCard } from "./PlatformCard";
import type { SocialMetricsData } from "@/lib/social-metrics";

interface SocialMediaRowProps {
  data: SocialMetricsData;
}

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function SocialMediaRow({ data }: SocialMediaRowProps) {
  if (data.platforms.length === 0) {
    return (
      <WidgetContainer id="social" title="Social Media" badge="No Data">
        <div className="flex items-center justify-center h-20 text-[var(--dash-muted)] text-sm">
          <a
            href="/admin/uploads"
            className="hover:text-[var(--ch-vivid)] transition-colors underline"
          >
            Upload a Metricool PDF to see social metrics
          </a>
        </div>
      </WidgetContainer>
    );
  }

  const lastUpdated = data.lastUpdated
    ? new Date(data.lastUpdated).toLocaleDateString()
    : "Unknown";

  return (
    <div>
      {/* Social overview stats */}
      <div className="flex items-center gap-4 px-3 py-1.5 bg-[var(--dash-surface)] border border-[var(--dash-border)] mb-2">
        <span className="widget-label">Social Media</span>
        <div className="flex gap-6 ml-4">
          <span className="text-xs">
            <span className="text-[var(--dash-muted)]">Followers:</span>{" "}
            <span className="stat-number text-[var(--ch-vivid)]">
              {formatNumber(data.totalFollowers)}
            </span>
          </span>
          <span className="text-xs">
            <span className="text-[var(--dash-muted)]">Impressions:</span>{" "}
            <span className="stat-number text-[var(--ch-gold)]">
              {formatNumber(data.totalImpressions)}
            </span>
          </span>
          <span className="text-xs">
            <span className="text-[var(--dash-muted)]">Interactions:</span>{" "}
            <span className="stat-number">
              {formatNumber(data.totalInteractions)}
            </span>
          </span>
        </div>
        <span className="text-[9px] text-[var(--dash-muted)] ml-auto">
          Updated: {lastUpdated}
        </span>
        <a
          href="/admin/uploads"
          className="text-[9px] text-[var(--ch-vivid)] hover:underline uppercase tracking-wider"
        >
          Upload
        </a>
      </div>

      {/* Platform cards grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
        {data.platforms.filter((p) => p.platform !== "facebook").map((p) => (
          <PlatformCard
            key={`${p.platform}-${p.accountName}`}
            platform={p.platform}
            accountName={p.accountName}
            metrics={p.metrics}
            deltas={p.deltas}
          />
        ))}
      </div>
    </div>
  );
}
