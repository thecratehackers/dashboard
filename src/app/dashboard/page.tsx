import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getDashboardData } from "@/lib/dashboard";
import { StatCard } from "@/components/dashboard/StatCard";
import { Sparkline } from "@/components/dashboard/Sparkline";
import { WidgetContainer } from "@/components/dashboard/WidgetContainer";
import { MiniBarChart } from "@/components/dashboard/MiniBarChart";
import { PlanMixWidget } from "@/components/dashboard/PlanMixWidget";
import { DesktopAdoptionWidget } from "@/components/dashboard/DesktopAdoptionWidget";
import { SocialMediaRow } from "@/components/dashboard/SocialMediaRow";
import { MetricoolLiveWidget } from "@/components/dashboard/MetricoolLiveWidget";
import { YouTubeWidget } from "@/components/dashboard/YouTubeWidget";

function fmt(n: number): string {
  if (n >= 1000000) return `$${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}K`;
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function delta(current: number, previous: number): number {
  if (previous === 0) return 0;
  return ((current - previous) / previous) * 100;
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const data = await getDashboardData();

  return (
    <div className="min-h-screen bg-[var(--background)]">
      {/* Top bar */}
      <header className="flex items-center justify-between px-4 py-2 border-b border-[var(--dash-border)] bg-[var(--dash-surface)]">
        <h1 className="text-sm font-bold tracking-tight" style={{ fontFamily: "var(--font-rubik)" }}>
          <span className="text-[var(--ch-vivid)]">Crate</span>
          <span className="text-[var(--foreground)]"> Hackers</span>
          <span className="text-[var(--dash-muted)] font-normal ml-2 text-xs tracking-wider uppercase">Cockpit</span>
        </h1>
        <div className="flex items-center gap-4">
          <a href="/transactions" className="text-[10px] uppercase tracking-wider text-[var(--dash-label)] hover:text-[var(--ch-vivid)] transition-colors">Transactions</a>
          <a href="/admin/uploads" className="text-[10px] uppercase tracking-wider text-[var(--dash-label)] hover:text-[var(--ch-vivid)] transition-colors">Upload Data</a>
          <span className="text-[11px] text-[var(--dash-muted)]">{session.user.email}</span>
          <form action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }}>
            <button type="submit" className="text-[10px] uppercase tracking-wider text-[var(--dash-label)] hover:text-[var(--foreground)] transition-colors px-2 py-1 border border-[var(--dash-border)]">Sign Out</button>
          </form>
        </div>
      </header>

      <div className="p-2 flex flex-col gap-2">

        {/* ============ ROW 1: MONEY ============ */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
          <StatCard
            label="This Week"
            value={fmt(data.revenue.thisWeek)}
            delta={delta(data.revenue.thisWeek, data.revenue.prevWeek)}
            sparkData={data.dailyRevenue}
            sparkColor="var(--ch-gold)"
            valueColor="var(--ch-gold)"
          />
          <StatCard
            label="Revenue 7d"
            value={fmt(data.revenue.d7)}
            sparkColor="var(--ch-gold)"
            valueColor="var(--ch-gold)"
          />
          <StatCard
            label="Revenue 30d"
            value={fmt(data.revenue.d30)}
            delta={delta(data.revenue.d30, data.revenue.prev30d)}
            sparkColor="var(--ch-gold)"
            valueColor="var(--ch-gold)"
          />
          <StatCard
            label="Revenue 90d"
            value={fmt(data.revenue.d90)}
            sparkColor="var(--ch-gold)"
          />
          <StatCard
            label="Revenue 1yr"
            value={fmt(data.revenue.d365)}
            sparkColor="var(--ch-gold)"
          />
          <StatCard
            label="All-Time Revenue"
            value={fmt(data.revenue.allTime)}
            sparkColor="var(--ch-gold)"
          />
        </div>

        {/* ============ ROW 2: MEMBERS + CHURN ============ */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
          <StatCard
            label="New 7d"
            value={data.members.new7d}
            sparkData={data.dailyNewMembers}
            sparkColor="var(--dash-positive)"
            valueColor="var(--dash-positive)"
          />
          <StatCard
            label="New 30d"
            value={data.members.new30d}
            sparkColor="var(--dash-positive)"
            valueColor="var(--dash-positive)"
            suffix={` of ${data.members.total.toLocaleString()}`}
          />
          <StatCard
            label="New 90d"
            value={data.members.new90d}
            sparkColor="var(--dash-positive)"
          />
          <StatCard
            label="New 1yr"
            value={data.members.new365d}
            sparkColor="var(--dash-positive)"
          />
          <StatCard
            label="Active Users"
            value={data.members.activeUsers}
            valueColor="var(--ch-vivid)"
          />
          <StatCard
            label="Churn Rate (30d)"
            value={`${data.churn.rate30d.toFixed(1)}%`}
            valueColor={data.churn.rate30d > 5 ? "var(--dash-negative)" : "var(--ch-orange)"}
          />
        </div>

        {/* ============ ROW 3: CHURN DETAIL + PLAN MIX + DESKTOP ============ */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {/* Churn Detail */}
          <WidgetContainer id="churn" title="Churn & Failed Payments" badge="From Transactions">
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <span className="widget-label">Cancellations 30d</span>
                <p className="stat-number text-lg text-[var(--ch-orange)]">{data.churn.cancellations30d.toLocaleString()}</p>
              </div>
              <div>
                <span className="widget-label">Failed Payments 30d</span>
                <p className="stat-number text-lg text-[var(--dash-negative)]">{data.churn.failedPayments30d.toLocaleString()}</p>
              </div>
              <div>
                <span className="widget-label">Refunds 30d</span>
                <p className="stat-number text-lg">{data.churn.refunds30d.toLocaleString()}</p>
              </div>
              <div>
                <span className="widget-label">Total Churned</span>
                <p className="stat-number text-lg text-[var(--dash-negative)]">{data.churn.totalChurned.toLocaleString()}</p>
              </div>
            </div>
            <div className="flex h-3 w-full mb-1">
              {data.churn.voluntaryTotal > 0 && (
                <div className="h-full" style={{ width: `${(data.churn.voluntaryTotal / (data.churn.totalChurned || 1)) * 100}%`, backgroundColor: "var(--ch-orange)" }} />
              )}
              {data.churn.involuntaryTotal > 0 && (
                <div className="h-full" style={{ width: `${(data.churn.involuntaryTotal / (data.churn.totalChurned || 1)) * 100}%`, backgroundColor: "var(--dash-negative)" }} />
              )}
            </div>
            <div className="flex gap-4 text-[10px]">
              <span><span className="inline-block w-2 h-2 mr-1" style={{ backgroundColor: "var(--ch-orange)" }} />Voluntary: {data.churn.voluntaryTotal.toLocaleString()}</span>
              <span><span className="inline-block w-2 h-2 mr-1" style={{ backgroundColor: "var(--dash-negative)" }} />Involuntary: {data.churn.involuntaryTotal.toLocaleString()}</span>
            </div>
          </WidgetContainer>

          <PlanMixWidget planBreakdown={data.planBreakdown} />
          <DesktopAdoptionWidget desktopAdoption={data.desktopAdoption} />
        </div>

        {/* ============ ROW 4: SUPPORT ============ */}
        <WidgetContainer id="support" title="Support (Freshdesk)" badge="Recent">
          <div className="flex gap-6 mb-3">
            <div>
              <span className="widget-label">Open</span>
              <p className="stat-number text-xl text-[var(--ch-vivid)]">{data.supportStats.open}</p>
            </div>
            <div>
              <span className="widget-label">Pending</span>
              <p className="stat-number text-xl text-[var(--ch-orange)]">{data.supportStats.pending}</p>
            </div>
            <div>
              <span className="widget-label">Resolved</span>
              <p className="stat-number text-xl text-[var(--dash-positive)]">{data.supportStats.resolved}</p>
            </div>
            <div>
              <span className="widget-label">Closed</span>
              <p className="stat-number text-xl text-[var(--dash-muted)]">{data.supportStats.closed}</p>
            </div>
          </div>
          {data.supportStats.recentTickets.length > 0 && (
            <div>
              <span className="widget-label mb-1 block">Recent Tickets</span>
              {data.supportStats.recentTickets.map((t, i) => (
                <div key={i} className="flex items-center gap-2 py-1 border-b border-[var(--dash-border)] text-[11px]">
                  <span className={`px-1 py-0.5 text-[9px] uppercase font-bold ${
                    t.status === "Open" ? "text-[var(--ch-vivid)]" :
                    t.status === "Pending" ? "text-[var(--ch-orange)]" :
                    "text-[var(--dash-muted)]"
                  }`}>{t.status}</span>
                  <span className="text-[var(--foreground)] flex-1 truncate">{t.subject}</span>
                  <span className="text-[var(--dash-muted)] flex-shrink-0">{t.date}</span>
                </div>
              ))}
            </div>
          )}
          {data.supportStats.recentTickets.length === 0 && (
            <p className="text-xs text-[var(--dash-muted)]">No recent tickets. Data syncs from Freshdesk.</p>
          )}
        </WidgetContainer>

        {/* ============ ROW 5: SLACK FEEDS ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
          <WidgetContainer id="slack-bugs" title="Bug Reports" badge="Slack Live">
            {data.slack.bugReports.messages.length > 0 ? (
              <div className="space-y-1">
                {data.slack.bugReports.messages.map((m, i) => (
                  <div key={i} className="py-1.5 border-b border-[var(--dash-border)] text-[11px]">
                    <div className="flex justify-between mb-0.5">
                      <span className="text-[var(--dash-negative)] text-[9px] uppercase font-bold">Bug</span>
                      <span className="text-[var(--dash-muted)]">{m.date}</span>
                    </div>
                    <p className="text-[var(--foreground)] line-clamp-2">{m.text.substring(0, 150)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--dash-muted)]">No recent bug reports</p>
            )}
          </WidgetContainer>

          <WidgetContainer id="slack-features" title="Feature Requests" badge="Slack Live">
            {data.slack.featureRequests.messages.length > 0 ? (
              <div className="space-y-1">
                {data.slack.featureRequests.messages.map((m, i) => (
                  <div key={i} className="py-1.5 border-b border-[var(--dash-border)] text-[11px]">
                    <div className="flex justify-between mb-0.5">
                      <span className="text-[var(--ch-gold)] text-[9px] uppercase font-bold">Feature</span>
                      <span className="text-[var(--dash-muted)]">{m.date}</span>
                    </div>
                    <p className="text-[var(--foreground)] line-clamp-2">{m.text.substring(0, 150)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--dash-muted)]">No recent feature requests</p>
            )}
          </WidgetContainer>
        </div>

        {/* ============ ROW 6: SOCIAL MEDIA (LIVE) + YOUTUBE ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
          <MetricoolLiveWidget data={data.metricoolLive} />
          <YouTubeWidget data={data.youtube} />
        </div>

      </div>
    </div>
  );
}
