"use client";

import { useState } from "react";
import { Gauge, Sliders, TrendingDown, Zap } from "lucide-react";
import type { CrawlResultRecord } from "@/types/crawler";

interface PerformanceSectionProps {
  results: CrawlResultRecord[];
  perfThresholdMs: number;
  onSaveThreshold: (ms: number) => Promise<void>;
}

export function PerformanceSection({
  results,
  perfThresholdMs,
  onSaveThreshold,
}: PerformanceSectionProps) {
  const [thresholdInput, setThresholdInput] = useState(
    String(perfThresholdMs)
  );
  const [saving, setSaving] = useState(false);

  const tested = results.filter((r) => r.page_loaded);
  const fastPages = tested.filter(
    (r) => r.response_time_ms <= perfThresholdMs
  );
  const slowPages = tested.filter((r) => r.response_time_ms > perfThresholdMs);

  const avgResponseMs =
    tested.length > 0
      ? Math.round(
          tested.reduce((s, r) => s + r.response_time_ms, 0) / tested.length
        )
      : null;

  const avgDclMs = (() => {
    const vals = tested
      .map((r) => r.performance?.domContentLoadedMs)
      .filter((v): v is number => typeof v === "number");
    return vals.length > 0
      ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
      : null;
  })();

  const avgFcpMs = (() => {
    const vals = tested
      .map((r) => r.performance?.fcpMs)
      .filter((v): v is number => typeof v === "number");
    return vals.length > 0
      ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
      : null;
  })();

  const avgLcpMs = (() => {
    const vals = tested
      .map((r) => r.performance?.lcpMs)
      .filter((v): v is number => typeof v === "number");
    return vals.length > 0
      ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
      : null;
  })();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(thresholdInput);
    if (Number.isNaN(num) || num < 3500) return;
    setSaving(true);
    try {
      await onSaveThreshold(num);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Performance Analytics
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Navigation timing, DOM Content Loaded, First Contentful Paint (FCP),
            Largest Contentful Paint (LCP), Cumulative Layout Shift (CLS), and
            slow requests.
          </p>
        </div>

        <form onSubmit={handleSave} className="flex items-center gap-2 text-xs">
          <Sliders className="h-4 w-4 text-[#7047F5]" />
          <label className="font-medium text-[var(--text-secondary)]">
            Slow Threshold (ms):
          </label>
          <input
            type="number"
            min={3500}
            max={30000}
            value={thresholdInput}
            onChange={(e) => setThresholdInput(e.target.value)}
            className="w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 font-mono text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#7047F5] px-3 py-1.5 font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
          >
            {saving ? "..." : "Apply"}
          </button>
        </form>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Avg Navigation Time
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
            {avgResponseMs !== null ? `${avgResponseMs} ms` : "Not Tested"}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Avg DOM Content Loaded
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
            {avgDclMs !== null ? `${avgDclMs} ms` : "Not Available"}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">Avg FCP / LCP</p>
          <p className="mt-1.5 text-2xl font-bold text-[#8B5CF6]">
            {avgFcpMs !== null ? `${avgFcpMs}ms` : "—"} /{" "}
            {avgLcpMs !== null ? `${avgLcpMs}ms` : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Fast vs Slow Pages (&gt;{perfThresholdMs}ms)
          </p>
          <div className="mt-1.5 flex items-center gap-3 text-lg font-bold">
            <span className="inline-flex items-center gap-1 text-[#10B981]">
              <Zap className="h-4 w-4" /> {fastPages.length} Fast
            </span>
            <span className="inline-flex items-center gap-1 text-[#F59E0B]">
              <TrendingDown className="h-4 w-4" /> {slowPages.length} Slow
            </span>
          </div>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <Gauge className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            No performance data yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Run the self-crawler to record response timing, DOM parse timing, and
            slow requests.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-2.5 pr-3">Page</th>
                <th className="py-2.5 pr-3">Navigation</th>
                <th className="py-2.5 pr-3">DCL</th>
                <th className="py-2.5 pr-3">Load Event</th>
                <th className="py-2.5 pr-3">FCP</th>
                <th className="py-2.5 pr-3">LCP</th>
                <th className="py-2.5 pr-3">CLS</th>
                <th className="py-2.5 pr-3">Slow / Failed Req</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {[...results]
                .sort((a, b) => b.response_time_ms - a.response_time_ms)
                .map((r, i) => {
                  const isSlow = r.response_time_ms > perfThresholdMs;
                  return (
                    <tr key={`${r.target_id}-${i}`}>
                      <td className="max-w-[220px] py-3 pr-3">
                        <p className="truncate font-semibold text-[var(--text-primary)]">
                          {r.target_name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          {r.url}
                        </p>
                      </td>
                      <td className="py-3 pr-3 font-mono font-semibold text-[var(--text-primary)]">
                        {r.response_time_ms}ms
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                        {r.performance?.domContentLoadedMs !== null &&
                        r.performance?.domContentLoadedMs !== undefined
                          ? `${r.performance.domContentLoadedMs}ms`
                          : "—"}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                        {r.performance?.loadEventMs !== null &&
                        r.performance?.loadEventMs !== undefined
                          ? `${r.performance.loadEventMs}ms`
                          : "—"}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                        {r.performance?.fcpMs !== null &&
                        r.performance?.fcpMs !== undefined
                          ? `${r.performance.fcpMs}ms`
                          : "—"}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                        {r.performance?.lcpMs !== null &&
                        r.performance?.lcpMs !== undefined
                          ? `${r.performance.lcpMs}ms`
                          : "—"}
                      </td>
                      <td className="py-3 pr-3 font-mono text-[var(--text-secondary)]">
                        {r.performance?.clsScore !== null &&
                        r.performance?.clsScore !== undefined
                          ? r.performance.clsScore
                          : "—"}
                      </td>
                      <td className="py-3 pr-3 text-[var(--text-secondary)]">
                        {r.performance?.slowRequests?.length ?? 0} slow /{" "}
                        {r.failed_requests.length} failed
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            !r.page_loaded
                              ? "bg-[#EF4444]/15 text-[#EF4444]"
                              : isSlow
                                ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                                : "bg-[#10B981]/15 text-[#10B981]"
                          }`}
                        >
                          {!r.page_loaded
                            ? "Error"
                            : isSlow
                              ? "Slow"
                              : "Fast"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
