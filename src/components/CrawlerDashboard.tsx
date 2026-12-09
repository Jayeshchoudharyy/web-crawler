"use client";

import { useMemo, useState } from "react";
import type {
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
} from "@/types/crawler";

interface CrawlerDashboardProps {
  initialTargets: CrawlTarget[];
  initialRuns: CrawlRunRecord[];
  initialActiveRun: CrawlRunRecord | null;
  initialResults: CrawlResultRecord[];
  initialAlertEmail: string;
  initialError?: string | null;
  isVercelWithoutTurso?: boolean;
  emailProvider: "resend" | "smtp" | "none";
  dbMode: "turso" | "local_json";
  telegramConfigured: boolean;
}

export function CrawlerDashboard({
  initialTargets,
  initialRuns,
  initialActiveRun,
  initialResults,
  initialAlertEmail,
  initialError = null,
  isVercelWithoutTurso = false,
  emailProvider,
  dbMode,
  telegramConfigured,
}: CrawlerDashboardProps) {
  const [targets, setTargets] = useState<CrawlTarget[]>(initialTargets);
  const [runs, setRuns] = useState<CrawlRunRecord[]>(initialRuns);
  const [activeRun, setActiveRun] = useState<CrawlRunRecord | null>(
    initialActiveRun
  );
  const [results, setResults] = useState<CrawlResultRecord[]>(initialResults);

  // Email settings & preview state
  const [alertEmail, setAlertEmail] = useState(initialAlertEmail);
  const [savingEmail, setSavingEmail] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{
    subject: string;
    html: string;
  } | null>(null);

  // Add Links Mode: "bulk" (Multiple Links Adding Section) or "single"
  const [addMode, setAddMode] = useState<"bulk" | "single">("bulk");
  const [bulkLinks, setBulkLinks] = useState("");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [expectedStatuses, setExpectedStatuses] = useState("200,201");
  const [checkButtons, setCheckButtons] = useState(true);
  const [checkSameButtonLink, setCheckSameButtonLink] = useState(true);
  const [expectedButtonLink, setExpectedButtonLink] = useState("");
  const [buttonSelector, setButtonSelector] = useState("");
  const [checkTimers, setCheckTimers] = useState(true);
  const [timerSelector, setTimerSelector] = useState("");
  const [checkPaymentLinks, setCheckPaymentLinks] = useState(true);
  const [paymentSelector, setPaymentSelector] = useState("");

  const [crawling, setCrawling] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(
    initialError
      ? { type: "error", text: initialError }
      : isVercelWithoutTurso
        ? {
            type: "error",
            text: "Turso DB is not configured yet on Vercel. Using temporary /tmp storage — add TURSO_DATABASE_URL & TURSO_AUTH_TOKEN in Vercel Environment Variables for permanent storage.",
          }
        : null
  );

  const detectedBulkCount = useMemo(() => {
    return bulkLinks
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean).length;
  }, [bulkLinks]);

  const refreshData = async (runId?: number) => {
    const [targetsRes, runsRes] = await Promise.all([
      fetch("/api/targets"),
      fetch(runId ? `/api/runs?runId=${runId}` : "/api/runs"),
    ]);
    if (targetsRes.ok) {
      const tData = await targetsRes.json();
      setTargets(tData.targets);
    }
    if (runsRes.ok) {
      const rData = await runsRes.json();
      setRuns(rData.runs);
      setActiveRun(rData.activeRun);
      setResults(rData.results);
    }
  };

  const handleRunCrawl = async () => {
    setCrawling(true);
    setBanner(null);
    try {
      const res = await fetch("/api/crawl", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Crawl failed");
      }

      if (data.mode === "github_dispatch") {
        setBanner({ type: "success", text: data.message });
      } else {
        setBanner({
          type: "success",
          text: `Crawl Run #${data.runId} finished: ${data.passedCount} passed/warning, ${data.failedCount} failed.`,
        });
        await refreshData(data.runId);
      }
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to start crawl",
      });
    } finally {
      setCrawling(false);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmail(true);
    setBanner(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save email");
      setBanner({
        type: "success",
        text: alertEmail
          ? `Saved alert recipient: ${alertEmail}`
          : "Cleared recipient email.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Error saving email",
      });
    } finally {
      setSavingEmail(false);
    }
  };

  const handlePreviewOrSendEmail = async (previewOnly: boolean) => {
    setSendingEmail(true);
    setBanner(null);
    try {
      const res = await fetch("/api/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runId: activeRun?.id,
          previewOnly,
        }),
      });
      const data = await res.json();

      if (previewOnly) {
        if (!res.ok) throw new Error(data.error || "Preview failed");
        setEmailPreview({ subject: data.subject, html: data.html });
        return;
      }

      if (!res.ok) {
        if (data.html) {
          setEmailPreview({ subject: data.subject, html: data.html });
        }
        throw new Error(data.error || "Email send failed");
      }

      setBanner({
        type: "success",
        text: `Email report sent via ${data.provider.toUpperCase()} to ${data.to}!`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Email error",
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleAddTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTarget(true);
    setBanner(null);

    try {
      if (addMode === "bulk") {
        const res = await fetch("/api/targets/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawLinks: bulkLinks,
            expected_statuses: expectedStatuses,
            check_buttons: checkButtons,
            check_same_button_link: checkSameButtonLink,
            expected_button_link: expectedButtonLink,
            button_selector: buttonSelector,
            check_timers: checkTimers,
            timer_selector: timerSelector,
            check_payment_links: checkPaymentLinks,
            payment_selector: paymentSelector,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to add bulk links");
        }
        setBulkLinks("");
        const skippedMsg =
          data.skippedInvalid?.length > 0
            ? ` (Skipped ${data.skippedInvalid.length} invalid line(s))`
            : "";
        setBanner({
          type: "success",
          text: `Added ${data.insertedCount} webpage link(s) to monitor!${skippedMsg}`,
        });
      } else {
        const res = await fetch("/api/targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            url,
            expected_statuses: expectedStatuses,
            check_buttons: checkButtons,
            check_same_button_link: checkSameButtonLink,
            expected_button_link: expectedButtonLink,
            button_selector: buttonSelector,
            check_timers: checkTimers,
            timer_selector: timerSelector,
            check_payment_links: checkPaymentLinks,
            payment_selector: paymentSelector,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to add target");
        }
        setName("");
        setUrl("");
        setBanner({ type: "success", text: "Added new monitored webpage!" });
      }

      setExpectedButtonLink("");
      setButtonSelector("");
      setTimerSelector("");
      setPaymentSelector("");
      await refreshData(activeRun?.id);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Error adding target",
      });
    } finally {
      setSavingTarget(false);
    }
  };

  const handleToggleTarget = async (target: CrawlTarget) => {
    await fetch(`/api/targets/${target.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: target.enabled === 0 }),
    });
    await refreshData(activeRun?.id);
  };

  const handleDeleteTarget = async (id: number) => {
    await fetch(`/api/targets/${id}`, { method: "DELETE" });
    await refreshData(activeRun?.id);
  };

  const httpErrorsCount = results.filter((r) => !r.expected_ok).length;
  const mismatchedButtonsCount = results.filter(
    (r) => r.buttons.sameLinkStatus === "mismatched"
  ).length;
  const brokenPaymentsCount = results.reduce(
    (sum, r) => sum + r.payment_links.filter((p) => !p.ok).length,
    0
  );

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                dbMode === "turso"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              DB: {dbMode === "turso" ? "Turso Cloud" : "Local JSON Store"}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                emailProvider !== "none"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              Email:{" "}
              {emailProvider === "smtp"
                ? "SMTP Ready"
                : emailProvider === "resend"
                  ? "Resend Ready"
                  : "Set SMTP/Resend in .env.local"}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                telegramConfigured
                  ? "bg-sky-100 text-sky-800"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              Telegram: {telegramConfigured ? "Ready" : "Optional"}
            </span>
          </div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Webpage QA, Button-Link & Email Monitor
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Verifies page loading (200/201/404/505), whether all buttons share
            the same link, timers, and payment links — and emails the full
            report twice daily.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunCrawl}
          disabled={crawling}
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:bg-slate-400 cursor-pointer"
        >
          {crawling ? "Running Playwright Checks..." : "Run Crawl Now"}
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Email Report Settings Bar */}
      <form
        onSubmit={handleSaveEmail}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 md:flex-row md:items-end md:justify-between"
      >
        <div className="flex-1">
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Email Report Recipient (Full Crawl Details + Matched / Mismatched
            Button Links)
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              value={alertEmail}
              onChange={(e) => setAlertEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full max-w-sm rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingEmail}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              {savingEmail ? "Saving..." : "Save Email"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sendingEmail || !activeRun}
            onClick={() => handlePreviewOrSendEmail(true)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Preview Email Report
          </button>
          <button
            type="button"
            disabled={sendingEmail || !activeRun}
            onClick={() => handlePreviewOrSendEmail(false)}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            {sendingEmail ? "Sending..." : "Send Last Report Now"}
          </button>
        </div>
      </form>

      {/* Email Preview Panel */}
      {emailPreview && (
        <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Email Preview
              </p>
              <p className="text-sm font-bold text-slate-900">
                Subject: {emailPreview.subject}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEmailPreview(null)}
              className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Close Preview
            </button>
          </div>
          <div
            className="max-h-[480px] overflow-y-auto rounded-xl border border-slate-100"
            dangerouslySetInnerHTML={{ __html: emailPreview.html }}
          />
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Monitored Pages
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {targets.filter((t) => t.enabled === 1).length}
            <span className="ml-1.5 text-sm font-normal text-slate-500">
              / {targets.length} total
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Page Load / HTTP Errors
          </p>
          <p
            className={`mt-2 text-3xl font-bold ${
              httpErrorsCount > 0 ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {httpErrorsCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Mismatched Button Links
          </p>
          <p
            className={`mt-2 text-3xl font-bold ${
              mismatchedButtonsCount > 0 ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {mismatchedButtonsCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Broken / Expired Payments
          </p>
          <p
            className={`mt-2 text-3xl font-bold ${
              brokenPaymentsCount > 0 ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {brokenPaymentsCount}
          </p>
        </div>
      </div>

      {/* Multiple Links Adding Section + Targets List */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAddTargets}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Add Webpage Links
            </h2>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAddMode("bulk")}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  addMode === "bulk"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                Multiple Links
              </button>
              <button
                type="button"
                onClick={() => setAddMode("single")}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  addMode === "single"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                Single Link
              </button>
            </div>
          </div>

          {addMode === "bulk" ? (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Paste Multiple Webpage Links (one per line) *
                </label>
                <span className="text-[11px] font-medium text-slate-500">
                  {detectedBulkCount} line(s)
                </span>
              </div>
              <textarea
                required
                rows={5}
                value={bulkLinks}
                onChange={(e) => setBulkLinks(e.target.value)}
                placeholder={`https://yoursite.com/offer-1\nhttps://yoursite.com/offer-2\nLanding Page 3 | https://yoursite.com/offer-3`}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed focus:border-slate-900 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Tip: Paste plain URLs or use <code>Page Name | URL</code> per
                line.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Label / Page Name *
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Pricing Checkout Page"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Full URL *
                </label>
                <input
                  required
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://yoursite.com/offer"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Expected HTTP Codes (comma-separated)
            </label>
            <input
              type="text"
              value={expectedStatuses}
              onChange={(e) => setExpectedStatuses(e.target.value)}
              placeholder="200,201"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="space-y-2 pt-1 text-xs">
            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={checkButtons}
                onChange={(e) => setCheckButtons(e.target.checked)}
              />
              Audit buttons (disabled, empty labels, broken hrefs)
            </label>

            {checkButtons && (
              <div className="ml-5 space-y-2 border-l-2 border-slate-200 pl-3">
                <label className="flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={checkSameButtonLink}
                    onChange={(e) => setCheckSameButtonLink(e.target.checked)}
                  />
                  Verify all buttons on page contain the SAME link
                </label>
                <input
                  type="text"
                  value={expectedButtonLink}
                  onChange={(e) => setExpectedButtonLink(e.target.value)}
                  placeholder="Optional expected link (blank = auto-match all buttons)"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  value={buttonSelector}
                  onChange={(e) => setButtonSelector(e.target.value)}
                  placeholder="Optional button CSS selector (e.g. .cta-btn)"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={checkTimers}
                onChange={(e) => setCheckTimers(e.target.checked)}
              />
              Check countdown timer (verify ticking vs frozen/expired)
            </label>
            {checkTimers && (
              <input
                type="text"
                value={timerSelector}
                onChange={(e) => setTimerSelector(e.target.value)}
                placeholder="Optional timer CSS selector (e.g. .countdown)"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
              />
            )}

            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={checkPaymentLinks}
                onChange={(e) => setCheckPaymentLinks(e.target.checked)}
              />
              Check payment links (HTTPS, 404/505, expired session)
            </label>
            {checkPaymentLinks && (
              <input
                type="text"
                value={paymentSelector}
                onChange={(e) => setPaymentSelector(e.target.value)}
                placeholder="Optional payment button CSS selector"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={savingTarget}
            className="w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400 cursor-pointer"
          >
            {savingTarget
              ? "Adding..."
              : addMode === "bulk"
                ? `Add ${detectedBulkCount || ""} Webpage Link(s)`
                : "Add Target"}
          </button>
        </form>

        {/* Monitored Targets List */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <h2 className="text-lg font-bold text-slate-900">
            Monitored Targets ({targets.length})
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            All enabled links are crawled automatically twice daily and emailed
            to your inbox.
          </p>

          <div className="mt-4 max-h-[470px] divide-y divide-slate-100 overflow-y-auto pr-1">
            {targets.map((t) => (
              <div
                key={t.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        t.enabled === 1 ? "bg-emerald-500" : "bg-slate-300"
                      }`}
                    />
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {t.name}
                    </p>
                  </div>
                  <p className="truncate text-xs text-slate-500">{t.url}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      Expect: {t.expected_statuses}
                    </span>
                    {t.check_same_button_link === 1 && (
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-700">
                        Same Button Link
                      </span>
                    )}
                    {t.check_timers === 1 && (
                      <span className="rounded bg-slate-100 px-2 py-0.5">
                        Timer
                      </span>
                    )}
                    {t.check_payment_links === 1 && (
                      <span className="rounded bg-slate-100 px-2 py-0.5">
                        Payments
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleTarget(t)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {t.enabled === 1 ? "Pause" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTarget(t.id)}
                    className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Crawl Results */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Crawl Inspection Report
            </h2>
            {activeRun ? (
              <p className="text-xs text-slate-500">
                Run #{activeRun.id} • Trigger: {activeRun.trigger_source} •{" "}
                {activeRun.started_at}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                No crawls yet. Click &quot;Run Crawl Now&quot; to inspect all
                enabled targets.
              </p>
            )}
          </div>

          {runs.length > 0 && (
            <select
              value={activeRun?.id || ""}
              onChange={(e) => refreshData(Number(e.target.value))}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  Run #{r.id} ({r.trigger_source}) — {r.failed_count} failed
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mt-5 space-y-4">
          {results.map((r) => (
            <div
              key={`${r.run_id}-${r.target_id}-${r.url}`}
              className={`rounded-2xl border p-5 ${
                r.overall_status === "fail"
                  ? "border-rose-200 bg-rose-50/40"
                  : r.overall_status === "warning"
                    ? "border-amber-200 bg-amber-50/40"
                    : "border-emerald-200 bg-emerald-50/30"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                        r.overall_status === "fail"
                          ? "bg-rose-600 text-white"
                          : r.overall_status === "warning"
                            ? "bg-amber-500 text-slate-950"
                            : "bg-emerald-600 text-white"
                      }`}
                    >
                      {r.overall_status}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        r.page_loaded
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {r.page_loaded ? "Page Loaded" : "Page Failed to Load"}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-mono font-semibold ${
                        r.expected_ok
                          ? "bg-white text-slate-800 ring-1 ring-slate-200"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      HTTP {r.status_code ?? "ERR"}
                    </span>
                    <span className="text-xs text-slate-500">
                      {r.response_time_ms} ms
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900">
                    {r.target_name}
                  </h3>
                  <p className="text-xs text-slate-600">{r.url}</p>
                </div>
              </div>

              {/* Error List */}
              {r.error_messages.length > 0 && (
                <ul className="mt-3 space-y-1 rounded-xl border border-rose-200 bg-white p-3 text-xs text-rose-800">
                  {r.error_messages.map((msg, idx) => (
                    <li key={idx}>• {msg}</li>
                  ))}
                </ul>
              )}

              {/* Detailed Breakdown */}
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {/* Buttons Same-Link Box */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                  <p className="font-bold text-slate-900">
                    Button Same-Link Audit
                  </p>
                  <p className="mt-1 text-slate-600">
                    Visible Buttons: {r.buttons.visible} • Disabled:{" "}
                    {r.buttons.disabled}
                  </p>

                  {r.buttons.sameLinkStatus === "all_matched" && (
                    <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-emerald-800">
                      <p className="font-semibold">
                        All buttons contain the SAME link
                      </p>
                      <p className="mt-0.5 break-all font-mono text-[11px]">
                        Matched Link: {r.buttons.matchedLink}
                      </p>
                    </div>
                  )}

                  {r.buttons.sameLinkStatus === "mismatched" && (
                    <div className="mt-2 rounded-lg bg-rose-50 p-2 text-rose-800">
                      <p className="font-semibold">
                        Mismatched Button Links Found:
                      </p>
                      {r.buttons.matchedLink && (
                        <p className="mt-0.5 break-all font-mono text-[11px] text-slate-700">
                          Reference: {r.buttons.matchedLink}
                        </p>
                      )}
                      <ul className="mt-1 space-y-1">
                        {r.buttons.mismatchedButtons.map((mb, idx) => (
                          <li key={idx} className="break-all">
                            • <strong>{mb.name}</strong> →{" "}
                            <code>{mb.link}</code>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Timer Box */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                  <p className="font-bold text-slate-900">Timer Check</p>
                  <p className="mt-1 text-slate-600">
                    Status:{" "}
                    <strong className="uppercase">{r.timer.status}</strong>
                  </p>
                  <p className="mt-1 text-slate-600">{r.timer.message}</p>
                  {r.timer.initialText && (
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {r.timer.initialText} → {r.timer.afterText}
                    </p>
                  )}
                </div>

                {/* Payment Links Box */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                  <p className="font-bold text-slate-900">
                    Payment Links ({r.payment_links.length})
                  </p>
                  {r.payment_links.length === 0 ? (
                    <p className="mt-1 text-slate-500">
                      No payment links detected
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {r.payment_links.map((p, idx) => (
                        <li
                          key={idx}
                          className={
                            p.ok ? "text-emerald-700" : "text-rose-700"
                          }
                        >
                          <strong>{p.label}</strong> (
                          {p.statusCode ?? "ERR"}) —{" "}
                          {p.ok ? "Healthy" : p.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Console / Network Subrequest Errors */}
              {(r.console_errors.length > 0 ||
                r.failed_requests.length > 0) && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold">
                    Runtime Console / Subrequest Warnings
                  </p>
                  {r.console_errors.map((ce, i) => (
                    <p key={i} className="mt-0.5 truncate">
                      Console: {ce}
                    </p>
                  ))}
                  {r.failed_requests.map((fr, i) => (
                    <p key={i} className="mt-0.5 truncate">
                      HTTP {fr.status}: {fr.url}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
