import { WidgetContainer } from "./WidgetContainer";
import type { YouTubeData } from "@/lib/youtube";

interface YouTubeWidgetProps {
  data: YouTubeData;
}

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "1d ago";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

export function YouTubeWidget({ data }: YouTubeWidgetProps) {
  if (!data.channel) {
    return (
      <WidgetContainer id="youtube-live" title="YouTube" badge="Live">
        <p className="text-xs text-[var(--dash-muted)]">
          No YouTube API key configured
        </p>
      </WidgetContainer>
    );
  }

  const { channel, recentVideos, topVideos } = data;

  return (
    <WidgetContainer id="youtube-live" title="YouTube Live" badge="Real-Time">
      {/* Channel stats */}
      <div className="flex gap-6 mb-3">
        <div>
          <span className="widget-label">Subscribers</span>
          <p className="stat-number text-xl text-[var(--dash-negative)]">
            {formatNumber(channel.subscriberCount)}
          </p>
        </div>
        <div>
          <span className="widget-label">Total Views</span>
          <p className="stat-number text-xl text-[var(--ch-gold)]">
            {formatNumber(channel.viewCount)}
          </p>
        </div>
        <div>
          <span className="widget-label">Videos</span>
          <p className="stat-number text-xl">{channel.videoCount}</p>
        </div>
      </div>

      {/* Recent videos */}
      {recentVideos.length > 0 && (
        <div className="mb-3">
          <span className="widget-label">Recent Uploads</span>
          <div className="mt-1 space-y-1">
            {recentVideos.map((v) => (
              <div
                key={v.videoId}
                className="flex items-center gap-2 py-1 border-b border-[var(--dash-border)]"
              >
                <span className="text-[11px] text-[var(--foreground)] flex-1 truncate">
                  {v.title}
                </span>
                <span className="text-[10px] text-[var(--ch-gold)] tabular-nums flex-shrink-0">
                  {formatNumber(v.viewCount)} views
                </span>
                <span className="text-[10px] text-[var(--dash-muted)] flex-shrink-0 w-12 text-right">
                  {timeAgo(v.publishedAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top videos */}
      {topVideos.length > 0 && (
        <div>
          <span className="widget-label">Top Performing</span>
          <div className="mt-1 space-y-1">
            {topVideos.map((v, i) => (
              <div
                key={v.videoId}
                className="flex items-center gap-2 py-1 border-b border-[var(--dash-border)]"
              >
                <span
                  className="text-[10px] font-bold w-4 text-center flex-shrink-0"
                  style={{ color: i === 0 ? "var(--ch-gold)" : "var(--dash-muted)" }}
                >
                  #{i + 1}
                </span>
                <span className="text-[11px] text-[var(--foreground)] flex-1 truncate">
                  {v.title}
                </span>
                <span className="text-[10px] text-[var(--ch-gold)] tabular-nums flex-shrink-0">
                  {formatNumber(v.viewCount)}
                </span>
                <span className="text-[10px] text-[var(--dash-positive)] tabular-nums flex-shrink-0">
                  {formatNumber(v.likeCount)} likes
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </WidgetContainer>
  );
}
