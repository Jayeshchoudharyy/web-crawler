"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Database,
  Eye,
  Mail,
  Pause,
  Play,
  Plus,
  Send,
  Settings2,
  Trash2,
} from "lucide-react";
import type { CrawlRunRecord, CrawlTarget } from "@/types/crawler";
import { getNextScheduledCrawlText } from "./types";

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
  activeRun: CrawlRunRecord | null;
  onSaveEmail: (email: string) => Promise<void>;
  onBanner: (banner: { type: "success" | "error"; text: string } | null) => void;
}

export function EmailReportsSection({
  alertEmail,
  emailProvider,
  activeRun,
  onSaveEmail,
  onBanner,
}: EmailReportsSectionProps) {
  const [emailInput, setEmailInput] = useState(alertEmail);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<{
    subject: string;
    html: string;
  } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveEmail(emailInput);
    } finally {
      setSaving(false);
    }
  };

  const handleReport = async (previewOnly: boolean) => {
    setSending(true);
    onBanner(null);
    try {
      const res = await fetch("/api/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: activeRun?.id, previewOnly }),
      });
      const data = await res.json();
      if (previewOnly) {
        if (!res.ok) throw new Error(data.error || "Preview failed");
        setPreview({ subject: data.subject, html: data.html });
        return;
      }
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

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#7047F5]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Email Reports &amp; Delivery
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Active delivery provider:{" "}
              <strong className="uppercase text-[var(--text-primary)]">
                {emailProvider === "none" ? "Not Configured" : emailProvider}
              </strong>
              . Sends full page load, button link match, timer, and payment
              reports after crawls.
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
          className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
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

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={sending || !activeRun}
              onClick={() => handleReport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" /> Preview HTML Report
            </button>
            <button
              type="button"
              disabled={sending || !activeRun}
              onClick={() => handleReport(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? "Sending..." : "Send Last Report"}
            </button>
          </div>
        </form>
      </div>

      {preview && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <p className="text-xs font-bold text-[var(--text-primary)]">
              Subject: {preview.subject}
            </p>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Close
            </button>
          </div>
          <div
            className="max-h-[460px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-white p-2"
            dangerouslySetInnerHTML={{ __html: preview.html }}
          />
        </div>
      )}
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
                min={200}
                max={30000}
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-[var(--text-primary)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Pages slower than this trigger a high load time error.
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
                Uses AbortSignal.timeout + HEAD probes &amp; 512KB stream caps
                for fast socket reuse.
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
