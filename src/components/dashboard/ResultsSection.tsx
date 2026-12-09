"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { CrawlResultRecord, CrawlRunRecord } from "@/types/crawler";
import { formatShortDate } from "./types";

interface ResultsSectionProps {
  runs: CrawlRunRecord[];
  activeRun: CrawlRunRecord | null;
  results: CrawlResultRecord[];
  onSelectRun: (runId: number) => void;
}

export function ResultsSection({
  runs,
  activeRun,
  results,
  onSelectRun,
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
    let content = "";
    let mime = "application/json";
    let ext = "json";

    if (format === "json") {
      content = JSON.stringify(results, null, 2);
    } else {
      mime = "text/csv";
      ext = "csv";
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const headers = [
        "Page Name",
        "URL",
        "Overall Status",
        "Page Loaded",
        "HTTP Status",
        "Response ms",
        "Final URL",
        "Same Button Link Status",
        "Matched Link",
        "Timer Status",
        "Payment Links",
        "SEO Score",
        "Errors",
      ];
      const rows = results.map((r) => [
        r.target_name,
        r.url,
        r.overall_status,
        r.page_loaded ? "Yes" : "No",
        r.status_code ?? "ERR",
        r.response_time_ms,
        r.final_url ?? "",
        r.buttons.sameLinkStatus,
        r.buttons.matchedLink ?? "",
        r.timer.status,
        r.payment_links.length,
        r.meta.seoScore ?? 0,
        r.error_messages.join(" | "),
      ]);
      content = [headers, ...rows]
        .map((row) => row.map(esc).join(","))
        .join("\n");
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `webqa-run-${activeRun?.id ?? "latest"}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs">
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
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  Run #{r.id} ({r.trigger_source}) — {r.failed_count} failed
                </option>
              ))}
            </select>
          )}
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
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                filter === status
                  ? "bg-[#7047F5] text-white"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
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
            placeholder="Filter by page, URL, HTTP..."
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
            return (
              <div
                key={cardKey}
                className={`rounded-2xl border p-4 ${
                  r.overall_status === "fail"
                    ? "border-[#EF4444]/40 bg-[#EF4444]/5"
                    : r.overall_status === "warning"
                      ? "border-[#F59E0B]/40 bg-[#F59E0B]/5"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/50"
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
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
                      <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold">
                        HTTP {r.status_code ?? "ERR"}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {r.response_time_ms}ms
                      </span>
                    </div>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 truncate text-xs text-[#7047F5] hover:underline"
                    >
                      {r.url}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {r.meta.redirected && r.final_url && (
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Redirected → {r.final_url}
                      </p>
                    )}
                  </div>
                </div>

                {r.error_messages.length > 0 && (
                  <ul className="mt-3 list-disc space-y-1 rounded-xl border border-[#EF4444]/30 bg-[var(--bg-surface)] p-3 pl-7 text-xs text-[#EF4444]">
                    {r.error_messages.map((err, eIdx) => (
                      <li key={eIdx}>{err}</li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Button Summary */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Buttons ({r.buttons.visible})
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {r.buttons.sameLinkStatus === "all_matched"
                        ? "All buttons share same link"
                        : r.buttons.sameLinkStatus === "mismatched"
                          ? `${r.buttons.mismatchedButtons.length} mismatched`
                          : "No button links"}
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
                        className="mt-1.5 text-[11px] font-semibold text-[#7047F5] cursor-pointer"
                      >
                        {isExpanded ? "Hide buttons" : "Inspect buttons"}
                      </button>
                    )}
                    {isExpanded && (
                      <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto border-t border-[var(--border-subtle)] pt-1.5 text-[10px]">
                        {r.buttons.buttonsFound.map((b, bIdx) => (
                          <li key={bIdx} className="truncate">
                            <strong>{b.name}:</strong> {b.link}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Timer */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Timer
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {r.timer.message}
                    </p>
                  </div>

                  {/* Payment Links */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Payments ({r.payment_links.length})
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {r.payment_links.length === 0
                        ? "None detected"
                        : `${r.payment_links.filter((p) => p.ok).length}/${r.payment_links.length} healthy`}
                    </p>
                  </div>

                  {/* Performance + SEO */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      SEO &amp; Speed
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      SEO Check Score: {r.meta.seoScore ?? 0}/100 • Console Err:{" "}
                      {r.console_errors.length}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
