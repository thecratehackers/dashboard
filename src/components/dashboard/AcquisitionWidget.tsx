import { WidgetContainer } from "./WidgetContainer";
import { Sparkline } from "./Sparkline";

interface AcquisitionWidgetProps {
  new30d: number;
  acquisition90d: { date: string; count: number }[];
  delta: number;
}

export function AcquisitionWidget({
  new30d,
  acquisition90d,
  delta,
}: AcquisitionWidgetProps) {
  const sparkData = acquisition90d.map((d) => d.count);

  // Weekly aggregation for a cleaner sparkline
  const weeklyData: number[] = [];
  for (let i = 0; i < sparkData.length; i += 7) {
    const chunk = sparkData.slice(i, i + 7);
    weeklyData.push(chunk.reduce((a, b) => a + b, 0));
  }

  const todayCount = sparkData[sparkData.length - 1] || 0;
  const avgDaily = sparkData.length > 0
    ? Math.round(sparkData.reduce((a, b) => a + b, 0) / sparkData.length)
    : 0;

  return (
    <WidgetContainer id="acquisition" title="Acquisition" badge="90d">
      <div className="flex items-start justify-between mb-3">
        <div>
          <span className="widget-label">New (30d)</span>
          <p className="stat-number text-2xl text-[var(--ch-gold)]">
            {new30d.toLocaleString()}
          </p>
          {delta !== 0 && (
            <span
              className={`text-xs font-medium ${delta > 0 ? "text-[var(--dash-positive)]" : "text-[var(--dash-negative)]"}`}
            >
              {delta > 0 ? "\u25B2" : "\u25BC"} {Math.abs(delta).toFixed(1)}% vs prior
            </span>
          )}
        </div>
        <div className="text-right">
          <div>
            <span className="widget-label">Today</span>
            <p className="stat-number text-sm">{todayCount}</p>
          </div>
          <div className="mt-1">
            <span className="widget-label">Avg/day</span>
            <p className="stat-number text-sm">{avgDaily}</p>
          </div>
        </div>
      </div>

      <Sparkline
        data={weeklyData}
        color="var(--ch-gold)"
        width={320}
        height={60}
        fill
      />
    </WidgetContainer>
  );
}
