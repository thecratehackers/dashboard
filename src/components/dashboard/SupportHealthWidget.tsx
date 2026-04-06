import { WidgetContainer } from "./WidgetContainer";

interface SupportHealthWidgetProps {
  supportStats: {
    open: number;
    pending: number;
    resolved: number;
    byPriority: { priority: string; count: number }[];
  };
}

const PRIORITY_COLORS: Record<string, string> = {
  Urgent: "var(--dash-negative)",
  High: "var(--ch-vivid)",
  Medium: "var(--ch-orange)",
  Low: "var(--ch-gold)",
};

export function SupportHealthWidget({
  supportStats,
}: SupportHealthWidgetProps) {
  const { open, pending, resolved, byPriority } = supportStats;
  const total = open + pending + resolved;

  return (
    <WidgetContainer id="support" title="Support" badge="Active">
      <div className="flex gap-4 mb-3">
        <div>
          <span className="widget-label">Open</span>
          <p className="stat-number text-xl text-[var(--ch-vivid)]">
            {open}
          </p>
        </div>
        <div>
          <span className="widget-label">Pending</span>
          <p className="stat-number text-xl text-[var(--ch-orange)]">
            {pending}
          </p>
        </div>
        <div>
          <span className="widget-label">Resolved</span>
          <p className="stat-number text-xl text-[var(--dash-positive)]">
            {resolved}
          </p>
        </div>
      </div>

      {/* Priority breakdown */}
      {byPriority.length > 0 && (
        <div>
          <span className="widget-label">By Priority</span>
          <div className="flex gap-1 mt-1 h-3">
            {byPriority.map((p, i) => (
              <div
                key={i}
                className="h-full"
                style={{
                  width: `${total > 0 ? (p.count / total) * 100 : 0}%`,
                  backgroundColor:
                    PRIORITY_COLORS[p.priority] || "var(--dash-muted)",
                  minWidth: p.count > 0 ? "2px" : "0",
                }}
                title={`${p.priority}: ${p.count}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 mt-1">
            {byPriority.map((p, i) => (
              <span key={i} className="text-[10px] text-[var(--dash-muted)]">
                <span
                  className="inline-block w-1.5 h-1.5 mr-1"
                  style={{
                    backgroundColor:
                      PRIORITY_COLORS[p.priority] || "var(--dash-muted)",
                  }}
                />
                {p.priority}: {p.count}
              </span>
            ))}
          </div>
        </div>
      )}

      {total === 0 && (
        <p className="text-xs text-[var(--dash-muted)]">No tickets</p>
      )}
    </WidgetContainer>
  );
}
