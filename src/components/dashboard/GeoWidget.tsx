import { WidgetContainer } from "./WidgetContainer";
import { MiniBarChart } from "./MiniBarChart";

interface GeoWidgetProps {
  topCountries: { country: string; count: number }[];
  totalCustomers: number;
}

export function GeoWidget({ topCountries, totalCustomers }: GeoWidgetProps) {
  const items = topCountries.slice(0, 10).map((c, i) => ({
    label: c.country,
    value: c.count,
    color:
      i === 0
        ? "var(--ch-vivid)"
        : i < 3
          ? "var(--ch-orange)"
          : "var(--ch-brown)",
  }));

  const topTotal = topCountries.reduce((a, b) => a + b.count, 0);
  const coverage = totalCustomers > 0 ? ((topTotal / totalCustomers) * 100).toFixed(0) : "0";

  return (
    <WidgetContainer id="geo" title="Top US Cities" badge={`Top ${items.length}`}>
      <div className="mb-2">
        <span className="text-[10px] text-[var(--dash-muted)]">
          US customers by city
        </span>
      </div>
      <MiniBarChart items={items} />
    </WidgetContainer>
  );
}
