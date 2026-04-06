"use client";

import { useState, useCallback } from "react";

interface UploadResult {
  success: boolean;
  batchId?: string;
  period?: { start: string; end: string };
  platformsFound?: number;
  totalMetrics?: number;
  summary?: {
    platform: string;
    account: string;
    metricsCount: number;
    metrics: Record<string, number>;
  }[];
  error?: string;
  details?: string;
}

export default function UploadsPage() {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [history, setHistory] = useState<UploadResult[]>([]);

  const handleUpload = useCallback(async (file: File) => {
    setUploading(true);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    // Route to correct importer based on file type
    const isPDF = file.name.toLowerCase().endsWith(".pdf");
    const isCSV = file.name.toLowerCase().endsWith(".csv");
    const endpoint = isPDF
      ? "/api/import/metricool"
      : isCSV
        ? "/api/import/kartra-transactions"
        : "/api/import/metricool"; // Default to metricool

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        body: formData,
      });
      const data: UploadResult = await res.json();
      setResult(data);
      if (data.success) {
        setHistory((prev) => [data, ...prev]);
      }
    } catch {
      setResult({ success: false, error: "Upload failed. Check your connection." });
    } finally {
      setUploading(false);
    }
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) handleUpload(file);
    },
    [handleUpload]
  );

  const onFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleUpload(file);
    },
    [handleUpload]
  );

  return (
    <div className="min-h-screen bg-[var(--background)] p-6">
      {/* Header */}
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1
              className="text-xl font-bold"
              style={{ fontFamily: "var(--font-rubik)" }}
            >
              <span className="text-[var(--ch-vivid)]">Upload</span> Data
            </h1>
            <p className="text-sm text-[var(--dash-muted)] mt-1">
              Drop a Metricool PDF here. The dashboard updates automatically.
            </p>
          </div>
          <a
            href="/dashboard"
            className="text-[11px] uppercase tracking-wider text-[var(--dash-label)] hover:text-[var(--foreground)] transition-colors px-3 py-1.5 border border-[var(--dash-border)]"
          >
            Back to Dashboard
          </a>
        </div>

        {/* Drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`border-2 border-dashed p-12 text-center transition-colors cursor-pointer ${
            dragging
              ? "border-[var(--ch-vivid)] bg-[var(--ch-vivid)]/5"
              : "border-[var(--dash-border)] hover:border-[var(--ch-orange)]"
          }`}
          onClick={() => document.getElementById("file-input")?.click()}
        >
          <input
            id="file-input"
            type="file"
            accept=".pdf,.csv,.CSV,.PDF"
            onChange={onFileSelect}
            className="hidden"
          />

          {uploading ? (
            <div>
              <div className="text-[var(--ch-vivid)] text-lg font-bold mb-2">
                Processing...
              </div>
              <p className="text-sm text-[var(--dash-muted)]">
                Extracting metrics from your PDF
              </p>
            </div>
          ) : (
            <div>
              <div className="text-4xl mb-3">📊</div>
              <div className="text-lg font-bold text-[var(--foreground)] mb-1">
                Drop your file here
              </div>
              <p className="text-sm text-[var(--dash-muted)]">
                Supports: Metricool PDFs (.pdf) and Kartra transaction CSVs (.csv)
              </p>
            </div>
          )}
        </div>

        {/* Result */}
        {result && (
          <div
            className={`mt-4 p-4 border ${
              result.success
                ? "border-[var(--dash-positive)] bg-[var(--dash-positive)]/5"
                : "border-[var(--dash-negative)] bg-[var(--dash-negative)]/5"
            }`}
          >
            {result.success ? (
              <>
                <div className="text-[var(--dash-positive)] font-bold mb-2">
                  Import successful
                </div>
                <div className="text-sm text-[var(--dash-label)] mb-3">
                  Period: {result.period?.start?.split("T")[0]} to{" "}
                  {result.period?.end?.split("T")[0]} | {result.totalMetrics}{" "}
                  metrics from {result.platformsFound} platforms
                </div>

                {result.summary?.map((s, i) => (
                  <div
                    key={i}
                    className="mb-3 p-3 bg-[var(--dash-surface)] border border-[var(--dash-border)]"
                  >
                    <div className="widget-label mb-1">
                      {s.platform} ({s.account})
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {Object.entries(s.metrics).map(([k, v]) => (
                        <span key={k} className="text-xs">
                          <span className="text-[var(--dash-muted)]">
                            {k.replace(/_/g, " ")}:
                          </span>{" "}
                          <span className="stat-number text-[var(--foreground)]">
                            {typeof v === "number" ? v.toLocaleString() : v}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <div>
                <div className="text-[var(--dash-negative)] font-bold">
                  Import failed
                </div>
                <p className="text-sm text-[var(--dash-muted)] mt-1">
                  {result.error}
                  {result.details && ` - ${result.details}`}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Upload history */}
        {history.length > 1 && (
          <div className="mt-6">
            <h2 className="widget-label mb-2">Previous Uploads This Session</h2>
            {history.slice(1).map((h, i) => (
              <div
                key={i}
                className="text-xs text-[var(--dash-muted)] py-1 border-b border-[var(--dash-border)]"
              >
                {h.period?.start?.split("T")[0]} to{" "}
                {h.period?.end?.split("T")[0]} | {h.totalMetrics} metrics |{" "}
                {h.platformsFound} platforms
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
