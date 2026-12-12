"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Code2,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  Timer,
  XCircle,
} from "lucide-react";
import { buildCsvReport } from "@/lib/csv-report";
import type { CrawlResultRecord, CrawlRunRecord } from "@/types/crawler";
import { formatShortDate } from "./types";

interface ResultsSectionProps {
  runs: CrawlRunRecord[];
  activeRun: CrawlRunRecord | null;
  results: CrawlResultRecord[];
  perfThresholdMs: number;
  crawlingTargetId: number | null;
  onSelectRun: (runId: number) => void;
  onRetestTarget: (targetId: number) => Promise<void>;
  onOpenReports?: () => void;
  onOpenPageInsights?: (url: string) => void;
  onOpenCodeAnalysis?: (url: string) => void;
}

export function ResultsSection({
  runs,
  activeRun,
  results,
  perfThresholdMs,
  crawlingTargetId,
  onSelectRun,
  onRetestTarget,
  onOpenReports,
  onOpenPageInsights,
  onOpenCodeAnalysis,
}: ResultsSectionProps) {
  const [filter, setFilter] = useState<"all" | "fail" | "pass" | "warning">(
    "all"
  );
  const [search, setSearch] = useState("");
  const [expandedButtonsMap, setExpandedButtonsMap] = useState<
    Record<string, boolean>
  >({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (filter !== "all" && r.overall_status !== filter) return false;
      if (q) {
        return (
          r.target_name.toLowerCase().includes(q) ||
          r.url.toLowerCase().includes(q) ||
          String(r.status_code ?? "").includes(q)
        );
      }
      return true;
    });
  }, [results, filter, search]);

  const exportFile = (format: "csv" | "json") => {
    if (results.length === 0) return;
    const isJson = format === "json";
    const content = isJson
      ? JSON.stringify(results, null, 2)
      : buildCsvReport(results);
    const blob = new Blob([content], {
      type: isJson ? "application/json" : "text/csv",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `webqa-run-${activeRun?.id ?? "latest"}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const htmlDownloadHref = activeRun
    ? `/api/reports/download?runId=${activeRun.id}&format=html`
    : "/api/reports/download?format=html";

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Crawl Inspection Results
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {activeRun
              ? `Run #${activeRun.id} • ${activeRun.trigger_source} • ${formatShortDate(activeRun.started_at)}`
              : "No crawl runs recorded yet."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {runs.length > 0 && (
            <select
              value={activeRun?.id || ""}
              onChange={(e) => onSelectRun(Number(e.target.value))}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] sm:w-auto"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  Run #{r.id} ({r.trigger_source}) — {r.failed_count} failed
                </option>
              ))}
            </select>
          )}
          <a
            href={htmlDownloadHref}
            aria-disabled={results.length === 0}
            className={`inline-flex items-center gap-1 rounded-lg bg-[#7047F5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8B5CF6] ${
              results.length === 0 ? "pointer-events-none opacity-40" : ""
            }`}
          >
            <Download className="h-3.5 w-3.5" /> HTML
          </a>
          <button
            type="button"
            disabled={results.length === 0}
            onClick={() => exportFile("csv")}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#7047F5]/50 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            disabled={results.length === 0}
            onClick={() => exportFile("json")}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#7047F5]/50 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          {onOpenReports && (
            <button
              type="button"
              onClick={onOpenReports}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#7047F5]/50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#7047F5]" /> Full Report
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(["all", "fail", "warning", "pass"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition cursor-pointer ${
                filter === status
                  ? "bg-[#7047F5] text-white shadow-2xs"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {status} (
              {status === "all"
                ? results.length
                : results.filter((r) => r.overall_status === status).length}
              )
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search page, URL, HTTP..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] sm:w-64"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-10 text-center text-xs text-[var(--text-secondary)]">
          No results to display for the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r, idx) => {
            const cardKey = `${r.target_id}-${idx}`;
            const isExpanded = Boolean(expandedButtonsMap[cardKey]);
            const speedPct = Math.min(
              100,
              Math.round((r.response_time_ms / perfThresholdMs) * 100)
            );
            const isSlow = r.response_time_ms > perfThresholdMs;
            const codeBugs = (r.meta.codeAnalysis?.issues || []).filter(
              (i) => i.severity !== "info"
            );
            const codeCritCount = codeBugs.filter(
              (i) => i.severity === "critical"
            ).length;

            return (
              <div
                key={cardKey}
                className={`rounded-2xl border p-4 transition ${
                  r.overall_status === "fail"
                    ? "border-[#EF4444]/40 bg-[#EF4444]/5"
                    : r.overall_status === "warning"
                      ? "border-[#F59E0B]/40 bg-[#F59E0B]/5"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/50 hover:border-[#7047F5]/40"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {r.overall_status === "fail" ? (
                        <XCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
                      ) : r.overall_status === "warning" ? (
                        <ShieldAlert className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                      )}
                      <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {r.target_name}
                      </h3>
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          r.expected_ok
                            ? "bg-[#10B981]/15 text-[#10B981]"
                            : "bg-[#EF4444]/15 text-[#EF4444]"
                        }`}
                      >
                        HTTP {r.status_code ?? "ERR"}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${
                          isSlow
                            ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                            : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {r.response_time_ms}ms
                      </span>
                    </div>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs text-[#7047F5] hover:underline"
                    >
                      <span className="truncate">{r.url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 self-start">
                    {onOpenPageInsights && (
                      <button
                        type="button"
                        onClick={() => onOpenPageInsights(r.url)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/60 cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3 text-[#7047F5]" />
                        Page Insights
                      </button>
                    )}
                    {onOpenCodeAnalysis && (
                      <button
                        type="button"
                        onClick={() => onOpenCodeAnalysis(r.url)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/60 cursor-pointer"
                      >
                        <Code2 className="h-3 w-3 text-[#7047F5]" />
                        {r.meta.codeAnalysis
                          ? `Inspect Code (${codeBugs.length})`
                          : "Inspect Code"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={crawlingTargetId === r.target_id}
                      onClick={() => onRetestTarget(r.target_id)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/60 cursor-pointer"
                    >
                      <Play className="h-3 w-3 text-[#7047F5]" />
                      {crawlingTargetId === r.target_id ? "Testing..." : "Re-test"}
                    </button>
                  </div>
                </div>

                {/* Speed bar vs threshold */}
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(4, speedPct)}%`,
                        backgroundColor: isSlow ? "#F59E0B" : "#10B981",
                      }}
                    />
                  </div>
                </div>

                {r.error_messages.length > 0 && (
                  <ul className="mt-3 list-disc space-y-1 rounded-xl border border-[#EF4444]/30 bg-[var(--bg-surface)] p-3 pl-7 text-xs text-[#EF4444]">
                    {r.error_messages.map((err, eIdx) => (
                      <li key={eIdx} className="break-words">
                        {err}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Payment Button Link Match */}
                  {/* Payment or Thank-You WhatsApp Link Match */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    {r.buttons.whatsappCheckStatus &&
                    r.buttons.whatsappCheckStatus !== "skipped" ? (
                      <>
                        <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                          <Link2 className="h-3.5 w-3.5 text-[#10B981]" />
                          <span>Thank-You WhatsApp Links</span>
                        </div>
                        <p
                          className={`mt-1 text-[11px] font-medium ${
                            r.buttons.whatsappCheckStatus === "all_whatsapp"
                              ? "text-[#10B981]"
                              : r.buttons.whatsappCheckStatus === "none"
                                ? "text-[var(--text-secondary)]"
                                : "text-[#EF4444]"
                          }`}
                        >
                          {r.buttons.whatsappCheckStatus === "all_whatsapp"
                            ? `WhatsApp link present (${r.buttons.whatsappButtonsCount ?? 1} button${(r.buttons.whatsappButtonsCount ?? 1) === 1 ? "" : "s"})`
                            : r.buttons.whatsappCheckStatus === "none"
                              ? "No WhatsApp link on page (OK)"
                              : "WhatsApp check error"}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                          <CreditCard className="h-3.5 w-3.5 text-[#7047F5]" />
                          <span>Payment Button Links</span>
                        </div>
                        <p
                          className={`mt-1 text-[11px] font-medium ${
                            r.buttons.paymentSameLinkStatus === "mismatched"
                              ? "text-[#EF4444]"
                              : r.buttons.paymentSameLinkStatus === "all_matched"
                                ? "text-[#10B981]"
                                : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {r.buttons.paymentSameLinkStatus === "all_matched"
                            ? `All ${r.buttons.paymentButtonsFound?.length ?? 0} match same URL`
                            : r.buttons.paymentSameLinkStatus === "mismatched"
                              ? `${r.buttons.paymentMismatchedButtons?.length ?? 0} mismatched`
                              : "No payment button links"}
                        </p>
                        {r.buttons.paymentMatchedLink && (
                          <p className="mt-1 truncate font-mono text-[10px] text-[var(--text-secondary)]">
                            {r.buttons.paymentMatchedLink}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Other Button Links Match */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <Link2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
                      <span>Other Button Links</span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        r.buttons.sameLinkStatus === "mismatched"
                          ? "text-[#EF4444]"
                          : r.buttons.sameLinkStatus === "all_matched"
                            ? "text-[#10B981]"
                            : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {r.buttons.sameLinkStatus === "all_matched"
                        ? "All linked buttons match"
                        : r.buttons.sameLinkStatus === "mismatched"
                          ? `${r.buttons.mismatchedButtons.length} mismatched`
                          : "Ignored (payment links only)"}
                    </p>
                    {r.buttons.buttonsFound.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedButtonsMap((prev) => ({
                            ...prev,
                            [cardKey]: !prev[cardKey],
                          }))
                        }
                        className="mt-1 text-[11px] font-semibold text-[#7047F5] cursor-pointer"
                      >
                        {isExpanded
                          ? "Hide links"
                          : `Inspect ${r.buttons.buttonsFound.length} link(s)`}
                      </button>
                    )}
                  </div>

                  {/* Gateway Health */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      <span>Gateway Reachability</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {r.payment_links.length === 0
                        ? "None detected"
                        : `${r.payment_links.filter((p) => p.ok).length}/${r.payment_links.length} reachable`}
                    </p>
                  </div>

                  {/* Timer, SEO & Code Health Info */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <Timer className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <span>Diagnostics &amp; Code</span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                      Timer: {r.timer.status} • SEO: {r.meta.seoScore ?? 0}/100
                    </p>
                    {r.meta.codeAnalysis && (
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`font-semibold ${
                            codeCritCount > 0
                              ? "text-[#EF4444]"
                              : codeBugs.length > 0
                                ? "text-[#F59E0B]"
                                : "text-[#10B981]"
                          }`}
                        >
                          Code: {r.meta.codeAnalysis.score}/100
                          {codeBugs.length > 0
                            ? ` • ${codeBugs.length} bug(s)`
                            : " • Clean"}
                        </span>
                        {onOpenCodeAnalysis && codeBugs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenCodeAnalysis(r.url)}
                            className="font-semibold text-[#7047F5] hover:underline cursor-pointer"
                          >
                            View Fixes →
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {isExpanded && r.buttons.buttonsFound.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <p className="mb-1.5 font-semibold text-[var(--text-primary)]">
                      Linked Buttons Detected on Page ({r.buttons.buttonsFound.length})
                    </p>
                    <ul className="max-h-40 space-y-1 overflow-y-auto text-[11px]">
                      {r.buttons.buttonsFound.map((b, bIdx) => (
                        <li
                          key={bIdx}
                          className="flex flex-col gap-0.5 rounded-lg bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <strong className="text-[var(--text-primary)]">
                            {b.name}
                          </strong>
                          <span className="truncate font-mono text-[#7047F5]">
                            {b.link}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
