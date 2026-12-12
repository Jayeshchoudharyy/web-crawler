"use client";

import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  ExternalLink,
  FileText,
  Globe,
  Link2Off,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type {
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
} from "@/types/crawler";
import { ChartsSection } from "./ChartsSection";
import { CodeIssueCard } from "./CodeAnalysisSection";
import {
  formatShortDate,
  getNextScheduledCrawlText,
  type NavSection,
} from "./types";

interface OverviewSectionProps {
  targets: CrawlTarget[];
  runs: CrawlRunRecord[];
  activeRun: CrawlRunRecord | null;
  results: CrawlResultRecord[];
  recentResults: CrawlResultRecord[];
  crawling: boolean;
  onRefresh: () => void;
  onRunCrawl: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenCodeAnalysis?: (url: string) => void;
}

export function OverviewSection({
  targets,
  runs,
  activeRun,
  results,
  recentResults,
  crawling,
  onRefresh,
  onRunCrawl,
  onNavigate,
  onOpenCodeAnalysis,
}: OverviewSectionProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedPages, setExpandedPages] = useState<Record<string, boolean>>(
    {}
  );

  const handleCopyFix = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // Clipboard blocked
    }
  };
  const hasCrawlData = Boolean(activeRun && results.length > 0);
  const activeTargetsCount = targets.filter((t) => t.enabled === 1).length;

  const passedCount = results.filter((r) => r.overall_status !== "fail").length;
  const failedCount = results.filter((r) => r.overall_status === "fail").length;
  const passRate = hasCrawlData
    ? Math.round((passedCount / results.length) * 100)
    : null;

  const uptimeCount = results.filter((r) => r.page_loaded).length;
  const uptimeRate = hasCrawlData
    ? Math.round((uptimeCount / results.length) * 100)
    : null;

  const avgResponseMs = hasCrawlData
    ? Math.round(
        results.reduce((sum, r) => sum + r.response_time_ms, 0) / results.length
      )
    : null;

  const brokenLinksCount = hasCrawlData
    ? results.reduce(
        (sum, r) =>
          sum +
          r.buttons.brokenHrefCount +
          (r.meta.brokenInternalLinks?.length ?? 0) +
          (r.meta.brokenExternalLinks?.length ?? 0),
        0
      )
    : null;

  const criticalIssuesCount = hasCrawlData
    ? results.reduce((sum, r) => sum + r.error_messages.length, 0)
    : null;

  // Previous crawl deltas if >= 2 runs exist
  const previousRun = runs.length > 1 ? runs[1] : null;
  const prevResults = previousRun
    ? recentResults.filter((r) => r.run_id === previousRun.id)
    : [];
  const prevPassRate =
    previousRun && previousRun.total_targets > 0
      ? Math.round((previousRun.passed_count / previousRun.total_targets) * 100)
      : null;
  const prevAvgMs =
    prevResults.length > 0
      ? Math.round(
          prevResults.reduce((s, r) => s + r.response_time_ms, 0) /
            prevResults.length
        )
      : null;

  const lastSuccessRun =
    runs.find((r) => r.status === "completed" && r.failed_count === 0) ??
    runs.find((r) => r.status === "completed") ??
    null;

  const metrics = [
    {
      label: "Total Monitored URLs",
      value: String(targets.length),
      sub: `${activeTargetsCount} scheduled active`,
      delta: null,
      icon: Globe,
      tone: "text-[#7047F5]",
      badge: "bg-[#7047F5]/10 text-[#7047F5]",
      onClick: () => onNavigate("websites"),
    },
    {
      label: "Active Monitoring URLs",
      value: String(activeTargetsCount),
      sub: `${targets.length - activeTargetsCount} paused`,
      delta: null,
      icon: Activity,
      tone: "text-[#10B981]",
      badge: "bg-[#10B981]/10 text-[#10B981]",
      onClick: () => onNavigate("websites"),
    },
    {
      label: "Website Uptime",
      value: uptimeRate !== null ? `${uptimeRate}%` : "Not Tested",
      sub: hasCrawlData
        ? `${uptimeCount}/${results.length} loaded (<400)`
        : "Run crawl to measure",
      delta: null,
      icon: ShieldCheck,
      tone:
        uptimeRate === null
          ? "text-[var(--text-secondary)]"
          : uptimeRate === 100
            ? "text-[#10B981]"
            : "text-[#F59E0B]",
      badge: "bg-[#10B981]/10 text-[#10B981]",
      onClick: () => onNavigate("results"),
    },
    {
      label: "Latest Pass Rate",
      value: passRate !== null ? `${passRate}%` : "Not Tested",
      sub: hasCrawlData
        ? `${passedCount}/${results.length} passed checks`
        : "No crawl executed yet",
      delta:
        passRate !== null && prevPassRate !== null
          ? `${passRate - prevPassRate >= 0 ? "+" : ""}${passRate - prevPassRate}% vs prev`
          : null,
      icon: CheckCircle2,
      tone:
        passRate === null
          ? "text-[var(--text-secondary)]"
          : passRate === 100
            ? "text-[#10B981]"
            : "text-[#F59E0B]",
      badge: "bg-[#8B5CF6]/10 text-[#8B5CF6]",
      onClick: () => onNavigate("results"),
    },
    {
      label: "Failed URLs",
      value: hasCrawlData ? String(failedCount) : "Not Tested",
      sub: hasCrawlData
        ? failedCount === 0
          ? "All inspected pages healthy"
          : "Require attention"
        : "Awaiting first run",
      delta:
        hasCrawlData && previousRun
          ? `${failedCount - previousRun.failed_count >= 0 ? "+" : ""}${failedCount - previousRun.failed_count} vs prev`
          : null,
      icon: AlertOctagon,
      tone:
        !hasCrawlData
          ? "text-[var(--text-secondary)]"
          : failedCount > 0
            ? "text-[#EF4444]"
            : "text-[#10B981]",
      badge:
        failedCount > 0
          ? "bg-[#EF4444]/10 text-[#EF4444]"
          : "bg-[#10B981]/10 text-[#10B981]",
      onClick: () => onNavigate("results"),
    },
    {
      label: "Avg Response Time",
      value: avgResponseMs !== null ? `${avgResponseMs} ms` : "Not Tested",
      sub: hasCrawlData ? "HTTP server latency avg" : "Awaiting crawl",
      delta:
        avgResponseMs !== null && prevAvgMs !== null
          ? `${avgResponseMs - prevAvgMs >= 0 ? "+" : ""}${avgResponseMs - prevAvgMs}ms vs prev`
          : null,
      icon: Clock,
      tone: "text-[#8B5CF6]",
      badge: "bg-[#8B5CF6]/10 text-[#8B5CF6]",
      onClick: () => onNavigate("performance"),
    },
    {
      label: "Broken Links",
      value: brokenLinksCount !== null ? String(brokenLinksCount) : "Not Tested",
      sub: hasCrawlData ? "Buttons + page anchors" : "Awaiting crawl",
      delta: null,
      icon: Link2Off,
      tone:
        brokenLinksCount === null
          ? "text-[var(--text-secondary)]"
          : brokenLinksCount > 0
            ? "text-[#EF4444]"
            : "text-[#10B981]",
      badge: "bg-[#F59E0B]/10 text-[#F59E0B]",
      onClick: () => onNavigate("links"),
    },
    {
      label: "Critical Issues",
      value:
        criticalIssuesCount !== null ? String(criticalIssuesCount) : "Not Tested",
      sub: hasCrawlData ? "Across latest crawl run" : "Awaiting crawl",
      delta: null,
      icon: TrendingUp,
      tone:
        criticalIssuesCount === null
          ? "text-[var(--text-secondary)]"
          : criticalIssuesCount > 0
            ? "text-[#EF4444]"
            : "text-[#10B981]",
      badge: "bg-[#EF4444]/10 text-[#EF4444]",
      onClick: () => onNavigate("results"),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[#7047F5]/[0.07] via-[var(--bg-surface)] to-[#10B981]/[0.05] p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-0.5 font-medium text-[#10B981]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                {activeTargetsCount > 0
                  ? "Monitoring Active"
                  : "No Active Targets"}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-0.5 text-[var(--text-secondary)]">
                Last Successful Crawl:{" "}
                <strong className="text-[var(--text-primary)]">
                  {lastSuccessRun
                    ? formatShortDate(lastSuccessRun.started_at)
                    : "Not Tested"}
                </strong>
              </span>
              <span className="rounded-full border border-[#7047F5]/30 bg-[#7047F5]/10 px-2.5 py-0.5 font-medium text-[#7047F5]">
                Next Scheduled: {getNextScheduledCrawlText()}
              </span>
            </div>

            <h1 className="mt-3 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Monitoring Overview
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)] sm:text-sm">
              Real-time webpage availability, button link consistency,
              technical SEO hygiene, performance timings, and payment link
              verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("code")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/50 cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5 text-[#7047F5]" />
              Code Analysis
            </button>
            <button
              type="button"
              onClick={() => onNavigate("insights")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#7047F5]" />
              Page Insights
            </button>
            <button
              type="button"
              onClick={() => onNavigate("reports")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#7047F5]" />
              Reports &amp; Downloads
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={onRunCrawl}
              disabled={crawling || targets.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7047F5] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#8B5CF6] disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {crawling ? "Crawling..." : "Run Crawl Now"}
            </button>
          </div>
        </div>
      </div>

      {/* 8 Analytics Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.label}
              type="button"
              onClick={m.onClick}
              className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left shadow-2xs transition duration-150 hover:-translate-y-0.5 hover:border-[#7047F5]/50 hover:shadow-md cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {m.label}
                </span>
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg ${m.badge}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p
                className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${m.tone}`}
              >
                {m.value}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-[var(--text-secondary)]">
                  {m.sub}
                </span>
                {m.delta && (
                  <span className="shrink-0 font-semibold text-[#8B5CF6]">
                    {m.delta}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Code Analysis Bugs & Fixes on Overview */}
      {hasCrawlData && (() => {
        const analyzed = results.filter((r) => Boolean(r.meta.codeAnalysis));
        const getBugs = (r: CrawlResultRecord) =>
          (r.meta.codeAnalysis?.issues || []).filter(
            (iss) => iss.severity !== "info"
          );
        const pagesWithErrors = analyzed
          .filter((r) => getBugs(r).length > 0)
          .sort((a, b) => {
            const aCrit = getBugs(a).filter((i) => i.severity === "critical").length;
            const bCrit = getBugs(b).filter((i) => i.severity === "critical").length;
            if (bCrit !== aCrit) return bCrit - aCrit;
            return getBugs(b).length - getBugs(a).length;
          });
        const totalCritical = analyzed.reduce(
          (s, r) =>
            s + getBugs(r).filter((i) => i.severity === "critical").length,
          0
        );
        const totalWarnings = analyzed.reduce(
          (s, r) =>
            s + getBugs(r).filter((i) => i.severity === "warning").length,
          0
        );
        const totalIss = totalCritical + totalWarnings;
        const avgCodeScore =
          analyzed.length > 0
            ? Math.round(
                analyzed.reduce(
                  (s, r) => s + (r.meta.codeAnalysis?.score ?? 0),
                  0
                ) / analyzed.length
              )
            : null;

        return (
          <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    analyzed.length === 0
                      ? "bg-[#7047F5]/15 text-[#7047F5]"
                      : totalCritical > 0
                        ? "bg-[#EF4444]/15 text-[#EF4444]"
                        : totalIss > 0
                          ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                          : "bg-[#10B981]/15 text-[#10B981]"
                  }`}
                >
                  <Code2 className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
                    Page Code Analysis Results
                    {avgCodeScore !== null ? ` • Avg Score ${avgCodeScore}/100` : ""}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {analyzed.length === 0
                      ? "Code analysis has not run yet for this crawl snapshot. Click Run Crawl Now to inspect HTML, JS, CSS, and assets across all pages."
                      : totalIss === 0
                        ? `All ${analyzed.length} crawled page(s) passed with zero HTML, JS, CSS, or broken-asset code errors.`
                        : `Found ${totalIss} code issue(s) across ${pagesWithErrors.length} page(s) (${totalCritical} critical, ${totalWarnings} warning) with broken snippets & fixes below.`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {analyzed.length > 0 && (
                  <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)]">
                    {analyzed.length}/{results.length} Analyzed
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate("code")}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#7047F5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
                >
                  Open Full Code Studio →
                </button>
              </div>
            </div>

            {pagesWithErrors.length > 0 && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                {pagesWithErrors.map((r, idx) => {
                  const ca = r.meta.codeAnalysis!;
                  const bugIssues = getBugs(r);
                  const bugCritCount = bugIssues.filter(
                    (i) => i.severity === "critical"
                  ).length;
                  const pageKey = `${r.target_id}-${idx}`;
                  const showAll = Boolean(expandedPages[pageKey]);
                  const visibleIssues = showAll
                    ? bugIssues
                    : bugIssues.slice(0, 2);

                  return (
                    <div
                      key={pageKey}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/30 p-4"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-xs font-bold text-[var(--text-primary)] sm:text-sm">
                              {r.target_name}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                bugCritCount > 0
                                  ? "bg-[#EF4444]/15 text-[#EF4444]"
                                  : "bg-[#F59E0B]/15 text-[#F59E0B]"
                              }`}
                            >
                              Code Score: {ca.score}/100 • {bugIssues.length}{" "}
                              bug(s)
                            </span>
                          </div>
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-0.5 inline-flex items-center gap-1 break-all text-[11px] text-[#7047F5] hover:underline"
                          >
                            {r.url}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {bugIssues.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPages((prev) => ({
                                  ...prev,
                                  [pageKey]: !showAll,
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
                            >
                              {showAll ? (
                                <>
                                  Show Fewer <ChevronUp className="h-3 w-3" />
                                </>
                              ) : (
                                <>
                                  Show All {bugIssues.length}{" "}
                                  <ChevronDown className="h-3 w-3" />
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenCodeAnalysis
                                ? onOpenCodeAnalysis(r.url)
                                : onNavigate("code")
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#7047F5]/10 px-2.5 py-1 text-[11px] font-semibold text-[#7047F5] hover:bg-[#7047F5]/20 cursor-pointer"
                          >
                            Inspect in Studio →
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2.5">
                        {visibleIssues.map((iss) => (
                          <CodeIssueCard
                            key={iss.id}
                            issue={iss}
                            copyKey={`ov-${pageKey}-${iss.id}`}
                            copiedId={copiedId}
                            onCopy={(id, text) => void handleCopyFix(id, text)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Historical Charts */}
      <ChartsSection
        runs={runs}
        recentResults={recentResults}
        latestResults={results}
      />
    </div>
  );
}
