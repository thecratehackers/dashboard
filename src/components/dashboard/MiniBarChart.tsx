interface BarItem {
  label: string;
  value: number;
  color?: string;
}

interface MiniBarChartProps {
  items: BarItem[];
  maxValue?: number;
  showValues?: boolean;
}

export function MiniBarChart({
  items,
  maxValue,
  showValues = true,
}: MiniBarChartProps) {
  const max = maxValue || Math.max(...items.map((i) => i.value), 1);

  return (
    <div className="flex flex-col gap-1.5">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-[10px] text-[var(--dash-label)] w-16 truncate font-medium uppercase tracking-wide"
            style={{ fontFamily: "var(--font-rubik)" }}
          >
            {item.label}
          </span>
          <div className="flex-1 h-3 bg-[var(--dash-border)] relative">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${(item.value / max) * 100}%`,
                backgroundColor: item.color || "var(--ch-orange)",
              }}
            />
          </div>
          {showValues && (
            <span className="text-[11px] text-[var(--dash-label)] w-10 text-right tabular-nums font-medium">
              {item.value.toLocaleString()}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
