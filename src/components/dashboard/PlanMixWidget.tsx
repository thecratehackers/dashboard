import { WidgetContainer } from "./WidgetContainer";
import { MiniBarChart } from "./MiniBarChart";

interface PlanMixWidgetProps {
  planBreakdown: { plan: string; count: number; revenue: number }[];
}

const PLAN_COLORS: Record<string, string> = {
  Standard: "var(--ch-orange)",
  Annual: "var(--ch-gold)",
  Trial: "var(--dash-muted)",
  Business: "var(--ch-vivid)",
};

export function PlanMixWidget({ planBreakdown }: PlanMixWidgetProps) {
  const totalRevenue = planBreakdown.reduce((a, b) => a + b.revenue, 0);

  const items = planBreakdown.slice(0, 6).map((p) => ({
    label: p.plan,
    value: p.count,
    color: PLAN_COLORS[p.plan] || "var(--ch-brown)",
  }));

  return (
    <WidgetContainer id="plan-mix" title="Plan Distribution">
      <div className="mb-3">
        <span className="widget-label">Total Revenue</span>
        <p className="stat-number text-lg text-[var(--ch-gold)]">
          ${totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
        </p>
      </div>
      <MiniBarChart items={items} />
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5">
        {planBreakdown.slice(0, 6).map((p) => (
          <span key={p.plan} className="text-[10px] text-[var(--dash-muted)]">
            {p.plan}: ${p.revenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </span>
        ))}
      </div>
    </WidgetContainer>
  );
}
