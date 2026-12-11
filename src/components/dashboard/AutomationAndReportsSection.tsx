"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  Pause,
  Play,
  Plus,
  Printer,
  Send,
  Settings2,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
} from "@/types/crawler";
import { formatShortDate, getNextScheduledCrawlText } from "./types";

interface AutomationSectionProps {
  targets: CrawlTarget[];
  crawling: boolean;
  crawlingTargetId: number | null;
  onRefresh: () => Promise<void>;
  onRunCrawl: (targetId?: number) => Promise<void>;
  onBanner: (banner: { type: "success" | "error"; text: string } | null) => void;
}

export function ScheduledAutomationSection({
  targets,
  crawling,
  crawlingTargetId,
  onRefresh,
  onRunCrawl,
  onBanner,
}: AutomationSectionProps) {
  const [quickName, setQuickName] = useState("");
  const [quickUrl, setQuickUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const activeTargets = targets.filter((t) => t.enabled === 1);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = quickUrl.trim();
    if (!rawUrl) return;
    let derivedName = quickName.trim();
    try {
      const parsed = new URL(rawUrl);
      if (!derivedName) {
        derivedName = `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname.slice(0, 40)}`;
      }
    } catch {
      onBanner({ type: "error", text: "Enter a valid http:// or https:// URL." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: derivedName,
          url: rawUrl,
          expected_statuses: "200,201",
          check_buttons: true,
          check_same_button_link: true,
          check_timers: true,
          check_payment_links: true,
        }),
      });
      if (!res.ok) throw new Error("Failed to add URL");
      setQuickName("");
      setQuickUrl("");
      onBanner({
        type: "success",
        text: `Saved "${derivedName}" to permanent automation schedule.`,
      });
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed saving URL",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#7047F5]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Built-in Cloud Schedule (Self-Crawler)
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            Runs directly inside your app via{" "}
            <code className="rounded bg-[var(--bg-surface-secondary)] px-1.5 py-0.5">
              /api/cron/crawl
            </code>{" "}
            and{" "}
            <code className="rounded bg-[var(--bg-surface-secondary)] px-1.5 py-0.5">
              vercel.json
            </code>{" "}
            with zero GitHub Actions dependency (scheduled twice daily at 9:00 AM
            &amp; 21:00 IST / 03:30 &amp; 15:30 UTC, and you can trigger extra
            runs anytime via HTTP GET/POST to <code>/api/cron/crawl</code>).
          </p>
          <p className="mt-2 text-xs font-semibold text-[#10B981]">
            Next Scheduled Run: {getNextScheduledCrawlText()}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Instant Self-Crawler Trigger
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Executes your TypeScript HTTP + Cheerio crawler immediately across{" "}
              {activeTargets.length} enabled URL(s) and emails the report.
            </p>
          </div>
          <div className="mt-4">
            <button
              type="button"
              disabled={crawling || activeTargets.length === 0}
              onClick={() => onRunCrawl()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7047F5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B5CF6] disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {crawling ? "Crawling..." : "Run Self-Crawler Now"}
            </button>
          </div>
        </div>
      </div>

      {/* Saved Automation Links */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Saved Automation Links ({activeTargets.length} Active /{" "}
              {targets.length} Total)
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Every URL added here stays saved permanently for scheduled runs.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleQuickAdd}
          className="mt-4 flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-3 sm:flex-row"
        >
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder="Page name (optional)"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] sm:w-48"
          />
          <input
            required
            type="url"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="https://yoursite.com/page"
            className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#7047F5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save to Automation"}
          </button>
        </form>

        <div className="mt-4 max-h-80 divide-y divide-[var(--border-subtle)] overflow-y-auto">
          {targets.map((t) => (
            <div
              key={t.id}
              className="flex flex-col gap-2 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      t.enabled === 1
                        ? "bg-[#10B981]"
                        : "bg-[var(--text-secondary)]"
                    }`}
                  />
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {t.name}
                  </span>
                </div>
                <p className="truncate pl-4 text-[11px] text-[var(--text-secondary)]">
                  {t.url}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={crawlingTargetId === t.id}
                  onClick={() => onRunCrawl(t.id)}
                  className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  {crawlingTargetId === t.id ? "..." : "Test"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/targets/${t.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ enabled: t.enabled === 0 }),
                    });
                    await onRefresh();
                  }}
                  className="rounded-md border border-[var(--border-subtle)] p-1 text-[var(--text-primary)] cursor-pointer"
                  title={t.enabled === 1 ? "Pause" : "Enable"}
                >
                  {t.enabled === 1 ? (
                    <Pause className="h-3 w-3" />
                  ) : (
                    <Play className="h-3 w-3 text-[#10B981]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/targets/${t.id}`, { method: "DELETE" });
                    await onRefresh();
                  }}
                  className="rounded-md border border-[#EF4444]/30 p-1 text-[#EF4444] cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface EmailReportsSectionProps {
  alertEmail: string;
  emailProvider: "resend" | "smtp" | "none";
  runs: CrawlRunRecord[];
  activeRun: CrawlRunRecord | null;
  results: CrawlResultRecord[];
  onSelectRun: (runId: number) => void;
  onSaveEmail: (email: string) => Promise<void>;
  onBanner: (banner: { type: "success" | "error"; text: string } | null) => void;
}

export function EmailReportsSection({
  alertEmail,
  emailProvider,
  runs,
  activeRun,
  results,
  onSelectRun,
  onSaveEmail,
  onBanner,
}: EmailReportsSectionProps) {
  const [emailInput, setEmailInput] = useState(alertEmail);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [reportFilter, setReportFilter] = useState<"all" | "fail" | "pass">(
    "all"
  );
  const [viewMode, setViewMode] = useState<"cards" | "html">("cards");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveEmail(emailInput);
    } finally {
      setSaving(false);
    }
  };

  const handleSendReport = async () => {
    setSending(true);
    onBanner(null);
    try {
      const res = await fetch("/api/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: activeRun?.id, previewOnly: false }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Email delivery failed");
      onBanner({
        type: "success",
        text: `Report sent via ${String(data.provider).toUpperCase()} to ${data.to}`,
      });
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Email error",
      });
    } finally {
      setSending(false);
    }
  };

  const passedCount = results.filter((r) => r.overall_status !== "fail").length;
  const failedCount = results.filter((r) => r.overall_status === "fail").length;
  const avgLoadMs =
    results.length > 0
      ? Math.round(
          results.reduce((sum, r) => sum + r.response_time_ms, 0) /
            results.length
        )
      : 0;

  const orderedResults = [
    ...results.filter((r) => r.overall_status === "fail"),
    ...results.filter((r) => r.overall_status !== "fail"),
  ].filter((r) => {
    if (reportFilter === "fail") return r.overall_status === "fail";
    if (reportFilter === "pass") return r.overall_status !== "fail";
    return true;
  });

  const downloadBase = activeRun
    ? `/api/reports/download?runId=${activeRun.id}`
    : "/api/reports/download";

  return (
    <div className="space-y-6">
      {/* 1. Interactive Web Report Viewer & One-Click Downloads */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#7047F5]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Crawl Report Viewer &amp; Downloads
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {activeRun
                ? `Run #${activeRun.id} • ${activeRun.trigger_source} • ${formatShortDate(activeRun.started_at)}`
                : "No crawl runs available yet. Run the crawler to generate a downloadable report."}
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
              href={`${downloadBase}&format=html`}
              aria-disabled={!activeRun || results.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-lg bg-[#7047F5] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#8B5CF6] ${
                !activeRun || results.length === 0
                  ? "pointer-events-none opacity-40"
                  : ""
              }`}
            >
              <Download className="h-3.5 w-3.5" /> HTML Report
            </a>
            <a
              href={`${downloadBase}&format=csv`}
              aria-disabled={!activeRun || results.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#7047F5]/50 ${
                !activeRun || results.length === 0
                  ? "pointer-events-none opacity-40"
                  : ""
              }`}
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            <a
              href={`${downloadBase}&format=json`}
              aria-disabled={!activeRun || results.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#7047F5]/50 ${
                !activeRun || results.length === 0
                  ? "pointer-events-none opacity-40"
                  : ""
              }`}
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </a>
            <a
              href={`${downloadBase}&format=html&inline=1`}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!activeRun || results.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#7047F5]/50 ${
                !activeRun || results.length === 0
                  ? "pointer-events-none opacity-40"
                  : ""
              }`}
            >
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </a>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/60 p-3">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Pages Checked
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {results.length}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/60 p-3">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Passed
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums text-[#10B981]">
              {passedCount}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/60 p-3">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Failed / Errors
            </span>
            <p
              className={`mt-1 text-xl font-bold tabular-nums ${
                failedCount > 0 ? "text-[#EF4444]" : "text-[var(--text-primary)]"
              }`}
            >
              {failedCount}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/60 p-3">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Avg Response Time
            </span>
            <p className="mt-1 text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {results.length > 0 ? `${avgLoadMs}ms` : "—"}
            </p>
          </div>
        </div>

        {/* View Toggle & Status Filter */}
        {results.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(["all", "fail", "pass"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setReportFilter(f)}
                  className={`rounded-lg px-3 py-1.5 font-semibold capitalize transition cursor-pointer ${
                    reportFilter === f
                      ? "bg-[#7047F5] text-white"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {f === "all"
                    ? `All (${results.length})`
                    : f === "fail"
                      ? `Failed (${failedCount})`
                      : `Passed (${passedCount})`}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-[#7047F5] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <FileText className="h-3 w-3" /> Summary View
              </button>
              <button
                type="button"
                onClick={() => setViewMode("html")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 cursor-pointer ${
                  viewMode === "html"
                    ? "bg-[#7047F5] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <Eye className="h-3 w-3" /> Full HTML Report
              </button>
            </div>
          </div>
        )}

        {/* On-Website Report Body */}
        {results.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--border-subtle)] p-10 text-center text-xs text-[var(--text-secondary)]">
            No crawl report generated yet. Click <strong>Run Crawl Now</strong>{" "}
            from Overview or Websites &amp; URLs to see and download the report.
          </div>
        ) : viewMode === "html" ? (
          <div className="mt-4 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white">
            <iframe
              title={`WebQA Report Run ${activeRun?.id ?? "latest"}`}
              src={`${downloadBase}&format=html&inline=1`}
              className="h-[560px] w-full border-0"
            />
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {orderedResults.map((r, i) => {
              const isFail = r.overall_status === "fail";
              const isThankYou =
                r.buttons.whatsappCheckStatus &&
                r.buttons.whatsappCheckStatus !== "skipped";

              return (
                <div
                  key={`${r.target_id}-${i}`}
                  className={`rounded-xl border border-l-4 p-4 text-xs ${
                    isFail
                      ? "border-[#EF4444]/30 border-l-[#EF4444] bg-[#EF4444]/5"
                      : "border-[var(--border-subtle)] border-l-[#10B981] bg-[var(--bg-surface-secondary)]/35"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isFail ? (
                          <XCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                        )}
                        <span className="font-bold text-[var(--text-primary)]">
                          {r.target_name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isThankYou
                              ? "bg-[#10B981]/15 text-[#10B981]"
                              : "bg-[#7047F5]/15 text-[#7047F5]"
                          }`}
                        >
                          {isThankYou ? "Thank-You Page" : "Landing Page"}
                        </span>
                        <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                          HTTP {r.status_code ?? "ERR"} • {r.response_time_ms}ms
                        </span>
                      </div>
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 break-all text-[11px] text-[#7047F5] hover:underline"
                      >
                        {r.url} <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>

                    <div className="text-right text-[11px]">
                      {isThankYou ? (
                        <span
                          className={`font-semibold ${
                            r.buttons.whatsappCheckStatus === "all_whatsapp"
                              ? "text-[#10B981]"
                              : r.buttons.whatsappCheckStatus === "none"
                                ? "text-[var(--text-secondary)]"
                                : "text-[#EF4444]"
                          }`}
                        >
                          {r.buttons.whatsappCheckStatus === "all_whatsapp"
                            ? `WhatsApp link present (${r.buttons.whatsappButtonsCount ?? 1})`
                            : r.buttons.whatsappCheckStatus === "none"
                              ? "No WhatsApp link (OK)"
                              : "WhatsApp check error"}
                        </span>
                      ) : r.buttons.paymentSameLinkStatus === "all_matched" ? (
                        <span className="font-semibold text-[#10B981]">
                          Payment Links Match (
                          {r.buttons.paymentButtonsFound?.length ?? 0})
                        </span>
                      ) : r.buttons.paymentSameLinkStatus === "mismatched" ? (
                        <span className="font-semibold text-[#EF4444]">
                          Payment Link Mismatch (
                          {r.buttons.paymentMismatchedButtons?.length ?? 0})
                        </span>
                      ) : (
                        <span className="text-[var(--text-secondary)]">
                          No payment link on page
                        </span>
                      )}
                    </div>
                  </div>

                  {r.error_messages.length > 0 && (
                    <ul className="mt-2.5 list-disc space-y-1 border-t border-[#EF4444]/20 pt-2 pl-5 text-[#EF4444]">
                      {r.error_messages.map((msg, eIdx) => (
                        <li key={eIdx}>{msg}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Email Delivery Configuration & Quick Send */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#7047F5]" />
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Email Alerts &amp; Delivery
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Provider:{" "}
              <strong className="uppercase text-[var(--text-primary)]">
                {emailProvider === "none" ? "Not Configured" : emailProvider}
              </strong>
              . Automatically emails critical errors after scheduled 9 AM &amp;
              21 PM IST crawls.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
              emailProvider !== "none"
                ? "bg-[#10B981]/15 text-[#10B981]"
                : "bg-[#F59E0B]/15 text-[#F59E0B]"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {emailProvider === "smtp"
              ? "SMTP Primary Ready"
              : emailProvider === "resend"
                ? "Resend Active"
                : "Configure Credentials"}
          </span>
        </div>

        <form
          onSubmit={handleSave}
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-1 gap-2">
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="you@domain.com"
              className="w-full max-w-sm rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#7047F5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
            >
              {saving ? "Saving..." : "Save Email"}
            </button>
          </div>

          <button
            type="button"
            disabled={sending || !activeRun}
            onClick={handleSendReport}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? "Sending..." : "Email This Report"}
          </button>
        </form>
      </div>
    </div>
  );
}

interface SettingsSectionProps {
  dbMode: "turso" | "local_json";
  emailProvider: "resend" | "smtp" | "none";
  telegramConfigured: boolean;
  perfThresholdMs: number;
  requestTimeoutMs: number;
  onSavePerformanceSettings: (
    perfThresholdMs: number,
    requestTimeoutMs?: number
  ) => Promise<void>;
}

export function SettingsSection({
  dbMode,
  emailProvider,
  telegramConfigured,
  perfThresholdMs,
  requestTimeoutMs,
  onSavePerformanceSettings,
}: SettingsSectionProps) {
  const [thresholdInput, setThresholdInput] = useState(
    String(perfThresholdMs)
  );
  const [timeoutInput, setTimeoutInput] = useState(String(requestTimeoutMs));
  const [saving, setSaving] = useState(false);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs">
        <div className="flex items-center gap-2">
          <Settings2 className="h-4 w-4 text-[#7047F5]" />
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Workspace &amp; Platform Settings
          </h2>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-4">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <Database className="h-4 w-4 text-[#10B981]" />
              Database Mode
            </div>
            <p className="mt-1.5 text-[var(--text-secondary)]">
              {dbMode === "turso"
                ? "Turso Cloud LibSQL connected"
                : "Local JSON file storage (data/local-db.json)"}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-4">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <Mail className="h-4 w-4 text-[#7047F5]" />
              Mail Provider
            </div>
            <p className="mt-1.5 uppercase text-[var(--text-secondary)]">
              {emailProvider === "none" ? "Not configured" : emailProvider}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-4">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <CheckCircle2 className="h-4 w-4 text-[#8B5CF6]" />
              Telegram Webhook
            </div>
            <p className="mt-1.5 text-[var(--text-secondary)]">
              {telegramConfigured ? "Configured & Active" : "Optional (Not Set)"}
            </p>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSavePerformanceSettings(
                Number(thresholdInput),
                Number(timeoutInput)
              );
            } finally {
              setSaving(false);
            }
          }}
          className="mt-6 space-y-4 border-t border-[var(--border-subtle)] pt-5 text-xs"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-[var(--text-primary)]">
                Slow Page Warning Threshold (ms)
              </label>
              <input
                type="number"
                min={3500}
                max={30000}
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-[var(--text-primary)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Minimum 3500ms per page crawl; slower pages trigger a high load time error.
              </p>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[var(--text-primary)]">
                HTTP Request / Response Timeout (ms)
              </label>
              <input
                type="number"
                min={2000}
                max={30000}
                value={timeoutInput}
                onChange={(e) => setTimeoutInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-[var(--text-primary)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Each page gets its own timeout timer + up to 3 automatic
                Full-Jitter retries before raising an error.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#7047F5] px-4 py-2 font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
            >
              {saving ? "Saving..." : "Save Req/Resp Settings"}
            </button>
            <Link
              href="/setup"
              className="ml-auto font-semibold text-[#7047F5] hover:underline"
            >
              Open Cloud Deployment Guide →
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
