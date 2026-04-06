import { WidgetContainer } from "./WidgetContainer";

interface ErrorRateWidgetProps {
  errorStats: {
    last7d: number;
    byLevel: { level: string; count: number }[];
    byPlatform: { platform: string; count: number }[];
  };
}

const LEVEL_COLORS: Record<string, string> = {
  error: "var(--dash-negative)",
  fatal: "var(--dash-negative)",
  warning: "var(--ch-orange)",
  info: "var(--dash-muted)",
};

export function ErrorRateWidget({ errorStats }: ErrorRateWidgetProps) {
  const { last7d, byLevel, byPlatform } = errorStats;

  return (
    <WidgetContainer id="errors" title="Errors" badge="7d">
      <div className="mb-3">
        <span className="widget-label">Total</span>
        <p
          className={`stat-number text-xl ${last7d > 0 ? "text-[var(--dash-negative)]" : "text-[var(--dash-positive)]"}`}
        >
          {last7d.toLocaleString()}
        </p>
      </div>

      {byLevel.length > 0 && (
        <div className="mb-2">
          <span className="widget-label">By Level</span>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            {byLevel.map((l, i) => (
              <span key={i} className="text-[11px] flex items-center gap-1">
                <span
                  className="w-1.5 h-1.5"
                  style={{
                    backgroundColor:
                      LEVEL_COLORS[l.level?.toLowerCase()] || "var(--dash-muted)",
                  }}
                />
                <span className="text-[var(--dash-label)]">{l.level}</span>
                <span className="stat-number text-[var(--foreground)]">
                  {l.count}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {byPlatform.length > 0 && (
        <div>
          <span className="widget-label">By Platform</span>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            {byPlatform.map((p, i) => (
              <span
                key={i}
                className="text-[11px] text-[var(--dash-label)]"
              >
                {p.platform}: <span className="stat-number">{p.count}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {last7d === 0 && (
        <p className="text-xs text-[var(--dash-positive)]">No errors</p>
      )}
    </WidgetContainer>
  );
}
