"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  ShieldCheck,
} from "lucide-react";
import type { CrawlResultRecord, CrawlRunRecord } from "@/types/crawler";
import { filterByTimeRange, formatShortDate, type TimeRange } from "./types";

interface ChartsSectionProps {
  runs: CrawlRunRecord[];
  recentResults: CrawlResultRecord[];
  latestResults: CrawlResultRecord[];
}

export function ChartsSection({
  runs,
  recentResults,
  latestResults,
}: ChartsSectionProps) {
  const [timeRange, setTimeRange] = useState<TimeRange>("7d");
  const [activeRunIdx, setActiveRunIdx] = useState<number | null>(null);

  const filteredRuns = useMemo(() => {
    const matched = filterByTimeRange(runs, (r) => r.started_at, timeRange);
    return [...matched].sort((a, b) => a.id - b.id);
  }, [runs, timeRange]);

  const filteredResults = useMemo(() => {
    return filterByTimeRange(recentResults, (r) => r.checked_at, timeRange);
  }, [recentResults, timeRange]);

  // 1. Success Rate + Failed Count per Run
  const runSeries = useMemo(() => {
    return filteredRuns.slice(-14).map((run) => {
      const total = run.total_targets || run.passed_count + run.failed_count;
      const rate =
        total > 0 ? Math.round((run.passed_count / total) * 100) : 0;
      const runRes = filteredResults.filter((r) => r.run_id === run.id);
      const avgMs =
        runRes.length > 0
          ? Math.round(
              runRes.reduce((s, r) => s + r.response_time_ms, 0) / runRes.length
            )
          : 0;
      const upCount = runRes.filter((r) => r.page_loaded).length;
      const uptime =
        runRes.length > 0 ? Math.round((upCount / runRes.length) * 100) : rate;
      const failedReqTotal = runRes.reduce(
        (s, r) => s + r.failed_requests.length,
        0
      );
      return {
        id: run.id,
        label: `#${run.id}`,
        date: formatShortDate(run.started_at),
        successRate: rate,
        failedCount: run.failed_count,
        failedRequests: failedReqTotal,
        avgResponseMs: avgMs,
        uptime,
      };
    });
  }, [filteredRuns, filteredResults]);

  // 2. Issue Distribution (from latest results or filtered results)
  const issueDistribution = useMemo(() => {
    const src = latestResults.length > 0 ? latestResults : filteredResults;
    const httpErrors = src.filter((r) => !r.expected_ok).length;
    const buttonIssues = src.filter(
      (r) =>
        r.buttons.sameLinkStatus === "mismatched" ||
        r.buttons.brokenHrefCount > 0 ||
        r.buttons.disabled > 0
    ).length;
    const timerIssues = src.filter(
      (r) => r.timer.status === "frozen" || r.timer.status === "expired"
    ).length;
    const paymentIssues = src.reduce(
      (sum, r) => sum + r.payment_links.filter((p) => !p.ok).length,
      0
    );
    const seoWarnings = src.reduce(
      (sum, r) =>
        sum +
        (r.meta.seoIssues?.filter((i) => i.severity !== "info").length ?? 0),
      0
    );
    const entries = [
      { label: "HTTP / Load Errors", count: httpErrors, color: "#EF4444" },
      { label: "Button / Link Issues", count: buttonIssues, color: "#F59E0B" },
      { label: "Timer Issues", count: timerIssues, color: "#8B5CF6" },
      { label: "Payment Issues", count: paymentIssues, color: "#EC4899" },
      { label: "Critical/Warn SEO", count: seoWarnings, color: "#3B82F6" },
    ];
    const maxCount = Math.max(1, ...entries.map((e) => e.count));
    return { entries, maxCount, total: entries.reduce((s, e) => s + e.count, 0) };
  }, [latestResults, filteredResults]);

  const ranges: Array<{ id: TimeRange; label: string }> = [
    { id: "24h", label: "Last 24 Hours" },
    { id: "7d", label: "Last 7 Days" },
    { id: "30d", label: "Last 30 Days" },
    { id: "90d", label: "Last 90 Days" },
  ];

  const maxMs = Math.max(
    500,
    ...runSeries.map((d) => d.avgResponseMs)
  );
  const maxFailures = Math.max(
    1,
    ...runSeries.map((d) => Math.max(d.failedCount, d.failedRequests))
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Monitoring Trends &amp; Telemetry
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Calculated directly from historical crawl runs stored in your
            database.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs font-medium">
          {ranges.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setTimeRange(r.id)}
              className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                timeRange === r.id
                  ? "bg-[#7047F5] text-white shadow-2xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {runSeries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <BarChart3 className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            No crawl history for this time range
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Run a crawl now or wait for the scheduled run to populate historical
            pass rate, response time, and uptime charts.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* 1. Crawl Success Rate Chart */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs transition hover:border-[#7047F5]/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Crawl Success Rate
                </h3>
              </div>
              <span className="rounded-full bg-[#10B981]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#10B981]">
                {activeRunIdx !== null && runSeries[activeRunIdx]
                  ? `Run ${runSeries[activeRunIdx].label}: ${runSeries[activeRunIdx].successRate}%`
                  : `Latest: ${runSeries[runSeries.length - 1]?.successRate ?? 0}%`}
              </span>
            </div>
            <div className="mt-4">
              <div className="flex h-36 items-end gap-1.5 sm:gap-2">
                {runSeries.map((pt, idx) => (
                  <button
                    key={pt.id}
                    type="button"
                    onMouseEnter={() => setActiveRunIdx(idx)}
                    onClick={() => setActiveRunIdx(idx)}
                    className="group flex flex-1 flex-col items-center gap-1 cursor-pointer focus:outline-none"
                    title={`Run ${pt.label} (${pt.date}): ${pt.successRate}%`}
                  >
                    <span
                      className={`text-[10px] font-semibold transition ${
                        activeRunIdx === idx
                          ? "text-[var(--text-primary)] opacity-100"
                          : "text-[var(--text-secondary)] opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {pt.successRate}%
                    </span>
                    <div
                      className={`flex h-28 w-full items-end rounded-md bg-[var(--bg-surface-secondary)] p-0.5 transition ${
                        activeRunIdx === idx ? "ring-1 ring-[#7047F5]" : ""
                      }`}
                    >
                      <div
                        className="w-full rounded-sm transition-all duration-300"
                        style={{
                          height: `${Math.max(4, pt.successRate)}%`,
                          backgroundColor:
                            pt.successRate >= 90
                              ? "#10B981"
                              : pt.successRate >= 60
                                ? "#F59E0B"
                                : "#EF4444",
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      {pt.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Website Response Time Chart */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs transition hover:border-[#7047F5]/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#7047F5]" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Website Response Time (ms)
                </h3>
              </div>
              <span className="rounded-full bg-[#8B5CF6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#8B5CF6]">
                {activeRunIdx !== null && runSeries[activeRunIdx]
                  ? `Run ${runSeries[activeRunIdx].label}: ${runSeries[activeRunIdx].avgResponseMs}ms`
                  : `Latest: ${runSeries[runSeries.length - 1]?.avgResponseMs ?? 0}ms`}
              </span>
            </div>
            <div className="mt-4">
              <div className="flex h-36 items-end gap-1.5 sm:gap-2">
                {runSeries.map((pt, idx) => {
                  const pct = Math.round((pt.avgResponseMs / maxMs) * 100);
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onMouseEnter={() => setActiveRunIdx(idx)}
                      onClick={() => setActiveRunIdx(idx)}
                      className="group flex flex-1 flex-col items-center gap-1 cursor-pointer focus:outline-none"
                      title={`Run ${pt.label} (${pt.date}): ${pt.avgResponseMs}ms`}
                    >
                      <span
                        className={`text-[10px] font-semibold transition ${
                          activeRunIdx === idx
                            ? "text-[var(--text-primary)] opacity-100"
                            : "text-[var(--text-secondary)] opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        {pt.avgResponseMs}
                      </span>
                      <div
                        className={`flex h-28 w-full items-end rounded-md bg-[var(--bg-surface-secondary)] p-0.5 transition ${
                          activeRunIdx === idx ? "ring-1 ring-[#7047F5]" : ""
                        }`}
                      >
                        <div
                          className="w-full rounded-sm bg-[#7047F5] transition-all duration-300"
                          style={{ height: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        {pt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Failed Requests & Pages Over Time */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Failed URLs &amp; Subrequests Over Time
                </h3>
              </div>
              <span className="text-xs text-[var(--text-secondary)]">
                Total failed runs:{" "}
                {runSeries.reduce((s, p) => s + p.failedCount, 0)}
              </span>
            </div>
            <div className="mt-4 flex h-32 items-end gap-2">
              {runSeries.map((pt) => {
                const combined = Math.max(pt.failedCount, pt.failedRequests);
                const pct = Math.round((combined / maxFailures) * 100);
                return (
                  <div
                    key={pt.id}
                    className="group flex flex-1 flex-col items-center gap-1"
                    title={`Run ${pt.label}: ${pt.failedCount} failed page(s), ${pt.failedRequests} failed subrequest(s)`}
                  >
                    <span className="text-[10px] font-medium text-[#EF4444] opacity-0 transition group-hover:opacity-100">
                      {pt.failedCount}/{pt.failedRequests}
                    </span>
                    <div className="flex h-24 w-full items-end rounded-md bg-[var(--bg-surface-secondary)] p-0.5">
                      <div
                        className="w-full rounded-sm transition-all"
                        style={{
                          height: `${combined === 0 ? 4 : Math.max(10, pct)}%`,
                          backgroundColor:
                            combined === 0 ? "#10B981" : "#EF4444",
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Uptime History + Issue Distribution */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#8B5CF6]" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Uptime History &amp; Issue Distribution
                </h3>
              </div>
              <span className="text-xs text-[var(--text-secondary)]">
                {issueDistribution.total} issue(s)
              </span>
            </div>

            {/* Uptime strip */}
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                Uptime per run (HTTP &lt; 400):
              </p>
              <div className="flex gap-1">
                {runSeries.map((pt) => (
                  <div
                    key={pt.id}
                    className="h-5 flex-1 rounded-sm transition hover:opacity-80"
                    title={`Run ${pt.label} (${pt.date}): ${pt.uptime}% uptime`}
                    style={{
                      backgroundColor:
                        pt.uptime === 100
                          ? "#10B981"
                          : pt.uptime >= 80
                            ? "#F59E0B"
                            : "#EF4444",
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Issue bars */}
            <div className="mt-4 space-y-2">
              {issueDistribution.entries.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">
                      {item.label}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-secondary)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${item.count === 0 ? 0 : Math.max(6, Math.round((item.count / issueDistribution.maxCount) * 100))}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
