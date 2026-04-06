"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";

interface FunnelStage {
  stage: string;
  label: string;
  count: number;
  percentage: number;
  dropoff: number;
}

interface Customer {
  id: string;
  email: string;
  name: string | null;
  company: string | null;
  planType: string | null;
  currentStage: string;
  stuckSinceDays: number;
  purchasedAt: string;
  lastPurchasedAt: string | null;
  purchaseCount: number;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  appDownloadedAt: string | null;
  totalLogins: number;
  cratesCreated: number;
  desktopFetches: number;
  desktopRecentFetches: number;
  desktopLastUsedAt: string | null;
  _count: {
    tickets: number;
    errors: number;
  };
}

interface FunnelData {
  funnel: FunnelStage[];
  stuckCounts: Record<string, number>;
  summary: {
    total: number;
    totalNew: number;
    totalReturning: number;
    atRisk: number;
    churned: number;
    conversionRate: number;
  };
}

const STAGE_COLORS: Record<string, string> = {
  purchased: "bg-blue-500",
  logged_in: "bg-purple-500",
  engaged: "bg-green-500",
  at_risk: "bg-amber-500",
  churned: "bg-red-500",
};

const STAGE_LABELS: Record<string, string> = {
  purchased: "Purchased",
  logged_in: "Logged In",
  engaged: "Engaged",
  at_risk: "At risk",
  churned: "Churned",
};

const COHORT_LABELS: Record<string, string> = {
  all: "All users",
  new: "New users (first-time)",
  returning: "Returning users",
};

export default function JourneysClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialStage = searchParams.get("stage") || "all";

  const [funnelData, setFunnelData] = useState<FunnelData | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [daysBack, setDaysBack] = useState(30);
  const [stageFilter, setStageFilter] = useState(initialStage);
  const [customerType, setCustomerType] = useState("all"); // all, new, returning
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const cohortLabel = COHORT_LABELS[customerType] || "All users";

  const fetchFunnel = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/stats/funnel?daysBack=${daysBack}&customerType=${customerType}`,
      );
      if (res.ok) {
        const data = await res.json();
        setFunnelData(data);
      }
    } catch (err) {
      console.error("Failed to fetch funnel:", err);
    }
  }, [daysBack, customerType]);

  const fetchCustomers = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        daysBack: daysBack.toString(),
        stage: stageFilter,
        customerType,
        search,
      });
      const res = await fetch(`/api/journeys?${params}`);
      if (res.ok) {
        const data = await res.json();
        setCustomers(data.customers);
        setTotalPages(data.pagination.totalPages);
      }
    } catch (err) {
      console.error("Failed to fetch customers:", err);
    }
  }, [page, daysBack, stageFilter, customerType, search]);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchFunnel(), fetchCustomers()]).finally(() => {
      setLoading(false);
    });
  }, [fetchFunnel, fetchCustomers]);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  return (
    <div className="min-h-screen bg-slate-950">
      {/* Header */}
      <nav className="bg-slate-900 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold text-white tracking-tight">
              <span className="text-cyan-400">Crate</span>Hackers Journey
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/sync"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
            >
              Sync History
            </a>
            <a
              href="/dashboard"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
            >
              Dashboard
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Cohort + time range */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex items-center gap-2">
              <label className="text-slate-400 text-sm">Time Range:</label>
              <select
                value={daysBack}
                onChange={(e) => {
                  setDaysBack(parseInt(e.target.value, 10));
                  setPage(1);
                }}
                className="bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
              >
                <option value={7}>Last 7 days</option>
                <option value={14}>Last 14 days</option>
                <option value={30}>Last 30 days</option>
                <option value={60}>Last 60 days</option>
                <option value={90}>Last 90 days</option>
                <option value={365}>Last year</option>
                <option value={9999}>All time</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 text-sm">Cohort:</span>
              <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden">
                {(["all", "new", "returning"] as const).map((type, index) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setCustomerType(type);
                      setPage(1);
                    }}
                    className={`px-3 py-2 text-sm font-medium transition-colors ${
                      customerType === type
                        ? "bg-slate-700 text-white"
                        : "text-slate-300 hover:bg-slate-800"
                    } ${index < 2 ? "border-r border-slate-700" : ""}`}
                  >
                    {COHORT_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Funnel Visualization */}
        {funnelData && funnelData.funnel.length > 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 mb-8">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Customer Funnel
                </h2>
                <p className="text-slate-400 text-sm mt-1">
                  {cohortLabel} · Last {daysBack} days
                </p>
              </div>
            </div>
            <div className="space-y-3">
              {funnelData.funnel.map((stage, index) => {
                const maxCount = funnelData.funnel[0]?.count || 1;
                const widthPercent = Math.max(
                  (stage.count / maxCount) * 100,
                  5,
                );
                const isSelected = stageFilter === stage.stage;

                return (
                  <div
                    key={stage.stage}
                    className={`relative cursor-pointer rounded-lg transition-all ${isSelected ? "bg-slate-800/50 ring-1 ring-cyan-500" : "hover:bg-slate-800/30"}`}
                    onClick={() => {
                      setStageFilter(isSelected ? "all" : stage.stage);
                      setPage(1);
                    }}
                  >
                    <div className="flex items-center gap-4 p-1">
                      <div className="w-32 text-right">
                        <span
                          className={`text-sm ${isSelected ? "text-cyan-400 font-medium" : "text-slate-400"}`}
                        >
                          {stage.label}
                        </span>
                      </div>
                      <div className="flex-1 relative h-10">
                        <div
                          className={`absolute inset-y-0 left-0 ${STAGE_COLORS[stage.stage]} rounded-r-lg transition-all duration-500 ${isSelected ? "opacity-100" : "opacity-80"}`}
                          style={{ width: `${widthPercent}%` }}
                        />
                        <div className="absolute inset-y-0 left-0 flex items-center px-3">
                          <span className="text-white font-bold text-lg drop-shadow-lg">
                            {stage.count}
                          </span>
                          <span className="text-white/70 text-sm ml-2">
                            ({stage.percentage}%)
                          </span>
                        </div>
                      </div>
                      {index > 0 && stage.dropoff > 0 && (
                        <div className="w-20 text-right">
                          <span className="text-red-400 text-sm">
                            -{stage.dropoff}% drop
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Customer list filters */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-6">
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex items-center gap-2">
              <label className="text-slate-400 text-sm">Stage:</label>
              <select
                value={stageFilter}
                onChange={(e) => {
                  setStageFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
              >
                <option value="all">All Stages</option>
                <option value="at_risk">⚠️ At Risk (3+ days stuck)</option>
                {Object.entries(STAGE_LABELS)
                  .filter(([value]) => value !== "at_risk")
                  .map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <input
                type="text"
                placeholder="Search by email, name, or company..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-slate-800 border border-slate-700 text-white placeholder-slate-500 rounded-lg px-4 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        {/* Customer List */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-800/50">
                <tr>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    Customer
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    Plan
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    Stage
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    Purchased
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    First Login
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    Activity
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    App Usage
                  </th>
                  <th className="text-left text-slate-400 text-xs font-medium uppercase tracking-wider px-4 py-3">
                    Issues
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {loading ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-12 text-center text-slate-500"
                    >
                      Loading...
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-12 text-center text-slate-500"
                    >
                      No customers found.
                    </td>
                  </tr>
                ) : (
                  customers.map((customer) => (
                    <tr
                      key={customer.id}
                      onClick={() => router.push(`/journeys/${customer.id}`)}
                      className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-start gap-2">
                          <div>
                            <p className="text-white font-medium flex items-center gap-1.5">
                              {customer.email}
                              {customer.purchaseCount > 1 && (
                                <span
                                  className="inline-flex items-center px-1.5 py-0.5 bg-violet-900/50 text-violet-300 text-xs rounded"
                                  title={`Returning customer - ${customer.purchaseCount} purchases`}
                                >
                                  ♻️ {customer.purchaseCount}x
                                </span>
                              )}
                            </p>
                            {customer.name && (
                              <p className="text-slate-400 text-sm">
                                {customer.name}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex px-2 py-1 rounded text-xs font-medium ${
                            customer.planType === "Annual"
                              ? "bg-purple-900/50 text-purple-300"
                              : customer.planType === "Trial"
                                ? "bg-slate-700 text-slate-300"
                                : "bg-cyan-900/50 text-cyan-300"
                          }`}
                        >
                          {customer.planType || "Unknown"}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${STAGE_COLORS[customer.currentStage]}`}
                          />
                          <span className="text-slate-300 text-sm">
                            {STAGE_LABELS[customer.currentStage] ||
                              customer.currentStage}
                          </span>
                          {customer.stuckSinceDays >= 3 && (
                            <span className="text-amber-400 text-xs">
                              ({customer.stuckSinceDays}d stuck)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-slate-400 text-sm">
                        {formatDate(customer.purchasedAt)}
                      </td>
                      <td className="px-4 py-4 text-slate-400 text-sm">
                        {formatDate(customer.firstLoginAt)}
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-slate-400 text-sm">
                          <span>{customer.totalLogins} logins</span>
                          {customer.cratesCreated > 0 && (
                            <span className="ml-2">
                              • {customer.cratesCreated} crates
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        {customer.desktopFetches > 0 ? (
                          <div className="flex items-center gap-2">
                            <span
                              className="text-green-400 text-lg"
                              title="Uses desktop app"
                            >
                              🖥️
                            </span>
                            <span className="text-slate-400 text-xs">
                              {customer.desktopFetches}
                            </span>
                            {customer.desktopRecentFetches > 0 && (
                              <span
                                className="text-emerald-400 text-xs"
                                title="Active in last 7 days"
                              >
                                ({customer.desktopRecentFetches} recent)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span
                            className="text-slate-600 text-sm"
                            title="No desktop app usage"
                          >
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex gap-2">
                          {customer._count.tickets > 0 && (
                            <span className="text-amber-400 text-sm">
                              {customer._count.tickets} tickets
                            </span>
                          )}
                          {customer._count.errors > 0 && (
                            <span className="text-red-400 text-sm">
                              {customer._count.errors} errors
                            </span>
                          )}
                          {customer._count.tickets === 0 &&
                            customer._count.errors === 0 && (
                              <span className="text-slate-500 text-sm">—</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800/30 border-t border-slate-800">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1 bg-slate-800 text-slate-300 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-700 transition-colors"
              >
                Previous
              </button>
              <span className="text-slate-400 text-sm">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1 bg-slate-800 text-slate-300 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-700 transition-colors"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
