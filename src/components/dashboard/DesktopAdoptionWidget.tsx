import { WidgetContainer } from "./WidgetContainer";

interface DesktopAdoptionWidgetProps {
  desktopAdoption: {
    totalDesktopUsers: number;
    adoptionPercent: number;
    avgFetches: number;
    recentActive: number;
  };
}

export function DesktopAdoptionWidget({
  desktopAdoption,
}: DesktopAdoptionWidgetProps) {
  const { totalDesktopUsers, adoptionPercent, avgFetches, recentActive } =
    desktopAdoption;

  return (
    <WidgetContainer id="desktop" title="Desktop App" badge="7d">
      {/* Adoption ring */}
      <div className="flex items-center gap-4 mb-3">
        <div className="relative w-16 h-16">
          <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
            <path
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              fill="none"
              stroke="var(--dash-border)"
              strokeWidth="3"
            />
            <path
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              fill="none"
              stroke="var(--ch-vivid)"
              strokeWidth="3"
              strokeDasharray={`${adoptionPercent}, 100`}
              strokeLinecap="butt"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="stat-number text-sm text-[var(--ch-vivid)]">
              {adoptionPercent.toFixed(0)}%
            </span>
          </div>
        </div>
        <div>
          <span className="widget-label">Adoption Rate</span>
          <p className="text-xs text-[var(--dash-label)] mt-0.5">
            of engaged users
          </p>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <span className="widget-label">Users</span>
          <p className="stat-number text-sm">{totalDesktopUsers.toLocaleString()}</p>
        </div>
        <div>
          <span className="widget-label">Avg Fetches</span>
          <p className="stat-number text-sm">{avgFetches.toFixed(0)}</p>
        </div>
        <div>
          <span className="widget-label">Active 7d</span>
          <p className="stat-number text-sm text-[var(--ch-vivid)]">
            {recentActive.toLocaleString()}
          </p>
        </div>
      </div>
    </WidgetContainer>
  );
}
