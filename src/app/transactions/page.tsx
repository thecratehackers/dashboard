"use client";

import { useState, useEffect, useCallback } from "react";

interface Transaction {
  id: string;
  email: string;
  transactionType: string;
  product: string | null;
  amount: number;
  revenue: number | null;
  processor: string | null;
  processorTransactionId: string | null;
  subscriptionId: string | null;
  paymentNumber: number | null;
  isTrial: boolean;
  isAutomaticCancellation: boolean;
  occurredAt: string;
  source: string;
}

interface Summary {
  totalTransactions: number;
  totalAmount: number;
  totalRevenue: number;
  byType: { type: string; count: number; amount: number }[];
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const TYPE_COLORS: Record<string, string> = {
  sale: "var(--dash-positive)",
  rebill: "var(--ch-gold)",
  refund: "var(--ch-orange)",
  cancellation: "var(--dash-negative)",
  failed_payment: "var(--dash-negative)",
};

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [type, setType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    if (search) params.set("search", search);
    params.set("page", page.toString());
    params.set("limit", "50");

    try {
      const res = await fetch(`/api/transactions?${params}`);
      const data = await res.json();
      setTransactions(data.transactions || []);
      setSummary(data.summary || null);
      setPagination(data.pagination || null);
    } catch {
      console.error("Failed to fetch transactions");
    } finally {
      setLoading(false);
    }
  }, [type, dateFrom, dateTo, search, page]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleFilter = () => {
    setPage(1);
    fetchData();
  };

  return (
    <div className="min-h-screen bg-[var(--background)]">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-2 border-b border-[var(--dash-border)] bg-[var(--dash-surface)]">
        <h1
          className="text-sm font-bold tracking-tight"
          style={{ fontFamily: "var(--font-rubik)" }}
        >
          <span className="text-[var(--ch-vivid)]">Transactions</span>
          <span className="text-[var(--dash-muted)] font-normal ml-2 text-xs tracking-wider uppercase">
            Single Source of Truth
          </span>
        </h1>
        <div className="flex items-center gap-3">
          <a
            href="/dashboard"
            className="text-[10px] uppercase tracking-wider text-[var(--dash-label)] hover:text-[var(--foreground)] transition-colors px-2 py-1 border border-[var(--dash-border)]"
          >
            Dashboard
          </a>
          <a
            href="/admin/uploads"
            className="text-[10px] uppercase tracking-wider text-[var(--dash-label)] hover:text-[var(--ch-vivid)] transition-colors px-2 py-1 border border-[var(--dash-border)]"
          >
            Import CSV
          </a>
        </div>
      </header>

      <div className="p-4">
        {/* Filters — Paul's recommendation */}
        <div className="flex flex-wrap gap-3 mb-4 p-3 bg-[var(--dash-surface)] border border-[var(--dash-border)]">
          <div>
            <label className="widget-label block mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => { setType(e.target.value); setPage(1); }}
              className="bg-[var(--background)] text-[var(--foreground)] border border-[var(--dash-border)] px-2 py-1 text-xs"
            >
              <option value="">All Types</option>
              <option value="sale">Sale</option>
              <option value="rebill">Rebill</option>
              <option value="refund">Refund</option>
              <option value="cancellation">Cancellation</option>
              <option value="failed_payment">Failed Payment</option>
            </select>
          </div>

          <div>
            <label className="widget-label block mb-1">From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-[var(--background)] text-[var(--foreground)] border border-[var(--dash-border)] px-2 py-1 text-xs"
            />
          </div>

          <div>
            <label className="widget-label block mb-1">To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-[var(--background)] text-[var(--foreground)] border border-[var(--dash-border)] px-2 py-1 text-xs"
            />
          </div>

          <div>
            <label className="widget-label block mb-1">Search Email</label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="email@example.com"
              className="bg-[var(--background)] text-[var(--foreground)] border border-[var(--dash-border)] px-2 py-1 text-xs w-48"
              onKeyDown={(e) => e.key === "Enter" && handleFilter()}
            />
          </div>

          <div className="flex items-end">
            <button
              onClick={handleFilter}
              className="bg-[var(--ch-vivid)] text-white px-3 py-1 text-xs font-bold uppercase tracking-wider hover:opacity-90"
            >
              Filter
            </button>
          </div>
        </div>

        {/* Summary cards */}
        {summary && (
          <div className="flex flex-wrap gap-3 mb-4">
            <div className="bg-[var(--dash-surface)] border border-[var(--dash-border)] px-4 py-2">
              <span className="widget-label">Transactions</span>
              <p className="stat-number text-lg">{summary.totalTransactions.toLocaleString()}</p>
            </div>
            <div className="bg-[var(--dash-surface)] border border-[var(--dash-border)] px-4 py-2">
              <span className="widget-label">Total Amount</span>
              <p className="stat-number text-lg text-[var(--ch-gold)]">
                ${summary.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="bg-[var(--dash-surface)] border border-[var(--dash-border)] px-4 py-2">
              <span className="widget-label">Net Revenue</span>
              <p className="stat-number text-lg text-[var(--dash-positive)]">
                ${(summary.totalRevenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            {summary.byType.map((t) => (
              <div key={t.type} className="bg-[var(--dash-surface)] border border-[var(--dash-border)] px-4 py-2">
                <span className="widget-label">{t.type}</span>
                <p className="stat-number text-sm">
                  {t.count} <span className="text-[var(--dash-muted)] text-xs">(${t.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })})</span>
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Table */}
        <div className="bg-[var(--dash-surface)] border border-[var(--dash-border)] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--dash-border)]">
                {["Date", "Email", "Type", "Product", "Amount", "Revenue", "Payment #", "Processor", "Source"].map((h) => (
                  <th
                    key={h}
                    className="px-3 py-2 text-left widget-label font-medium"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-[var(--dash-muted)]">
                    Loading...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-[var(--dash-muted)]">
                    No transactions found. Import a Kartra CSV to get started.
                  </td>
                </tr>
              ) : (
                transactions.map((t) => (
                  <tr
                    key={t.id}
                    className="border-b border-[var(--dash-border)] hover:bg-[var(--dash-surface-hover)]"
                  >
                    <td className="px-3 py-1.5 tabular-nums text-[var(--dash-label)]">
                      {new Date(t.occurredAt).toLocaleDateString()}{" "}
                      <span className="text-[var(--dash-muted)]">
                        {new Date(t.occurredAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-[var(--foreground)]">{t.email}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className="px-1.5 py-0.5 text-[10px] uppercase font-bold"
                        style={{
                          color: TYPE_COLORS[t.transactionType] || "var(--dash-muted)",
                          backgroundColor: `color-mix(in srgb, ${TYPE_COLORS[t.transactionType] || "var(--dash-muted)"} 15%, transparent)`,
                        }}
                      >
                        {t.transactionType}
                        {t.isAutomaticCancellation && " (auto)"}
                      </span>
                      {t.isTrial && (
                        <span className="ml-1 text-[9px] text-[var(--dash-muted)]">trial</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--dash-label)]">{t.product || "-"}</td>
                    <td className="px-3 py-1.5 tabular-nums stat-number">
                      ${t.amount.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums stat-number text-[var(--dash-positive)]">
                      {t.revenue !== null ? `$${t.revenue.toFixed(2)}` : "-"}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-[var(--dash-muted)]">
                      {t.paymentNumber || "-"}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--dash-muted)]">{t.processor || "-"}</td>
                    <td className="px-3 py-1.5 text-[var(--dash-muted)]">{t.source}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-[var(--dash-muted)]">
              Showing {(pagination.page - 1) * pagination.limit + 1}-
              {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
              {pagination.total.toLocaleString()}
            </span>
            <div className="flex gap-1">
              <button
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page <= 1}
                className="px-2 py-1 text-xs border border-[var(--dash-border)] text-[var(--dash-label)] disabled:opacity-30"
              >
                Prev
              </button>
              <span className="px-2 py-1 text-xs text-[var(--dash-muted)]">
                {pagination.page} / {pagination.totalPages}
              </span>
              <button
                onClick={() => setPage(Math.min(pagination.totalPages, page + 1))}
                disabled={page >= pagination.totalPages}
                className="px-2 py-1 text-xs border border-[var(--dash-border)] text-[var(--dash-label)] disabled:opacity-30"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
