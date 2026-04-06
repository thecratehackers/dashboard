import { ReactNode } from "react";

interface WidgetContainerProps {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
  badge?: string;
}

export function WidgetContainer({
  id,
  title,
  children,
  className = "",
  badge,
}: WidgetContainerProps) {
  return (
    <div
      id={id}
      className={`bg-[var(--dash-surface)] border border-[var(--dash-border)] flex flex-col ${className}`}
    >
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--dash-border)]">
        <span className="widget-label">{title}</span>
        {badge && (
          <span className="text-[9px] font-medium px-1.5 py-0.5 bg-[var(--dash-border)] text-[var(--dash-label)] uppercase tracking-wider">
            {badge}
          </span>
        )}
      </div>
      <div className="flex-1 p-3">{children}</div>
    </div>
  );
}
