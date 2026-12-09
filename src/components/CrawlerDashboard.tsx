"use client";

import { useMemo, useState } from "react";
import type {
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
  CreateTargetInput,
  SavedLinkList,
} from "@/types/crawler";

interface CrawlerDashboardProps {
  initialTargets: CrawlTarget[];
  initialRuns: CrawlRunRecord[];
  initialActiveRun: CrawlRunRecord | null;
  initialResults: CrawlResultRecord[];
  initialSavedLists: SavedLinkList[];
  initialAlertEmail: string;
  initialError?: string | null;
  isVercelWithoutTurso?: boolean;
  emailProvider: "resend" | "smtp" | "none";
  dbMode: "turso" | "local_json";
  telegramConfigured: boolean;
}

type DashboardTab = "overview" | "links" | "automation";
type ResultFilter = "all" | "fail" | "pass" | "warning";

export function CrawlerDashboard({
  initialTargets,
  initialRuns,
  initialActiveRun,
  initialResults,
  initialSavedLists,
  initialAlertEmail,
  initialError = null,
  isVercelWithoutTurso = false,
  emailProvider,
  dbMode,
  telegramConfigured,
}: CrawlerDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [targets, setTargets] = useState<CrawlTarget[]>(initialTargets);
  const [runs, setRuns] = useState<CrawlRunRecord[]>(initialRuns);
  const [activeRun, setActiveRun] = useState<CrawlRunRecord | null>(
    initialActiveRun
  );
  const [results, setResults] = useState<CrawlResultRecord[]>(initialResults);
  const [savedLists, setSavedLists] =
    useState<SavedLinkList[]>(initialSavedLists);

  // Filters & search
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const [resultSearch, setResultSearch] = useState("");
  const [targetSearch, setTargetSearch] = useState("");
  const [expandedButtonsMap, setExpandedButtonsMap] = useState<
    Record<string, boolean>
  >({});

  // Email settings & preview state
  const [alertEmail, setAlertEmail] = useState(initialAlertEmail);
  const [savingEmail, setSavingEmail] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{
    subject: string;
    html: string;
  } | null>(null);

  // Add Links Form State
  const [addMode, setAddMode] = useState<"bulk" | "single">("bulk");
  const [bulkLinks, setBulkLinks] = useState("");
  const [saveFileName, setSaveFileName] = useState("");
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
  const [requiredText, setRequiredText] = useState("");

  // Quick Add inside Automation Tab
  const [quickAutoName, setQuickAutoName] = useState("");
  const [quickAutoUrl, setQuickAutoUrl] = useState("");
  const [savingQuickAuto, setSavingQuickAuto] = useState(false);
  const [showAdvancedLinkTools, setShowAdvancedLinkTools] = useState(false);
  const [showSavedFiles, setShowSavedFiles] = useState(false);

  // Edit Target Inline State
  const [editingTarget, setEditingTarget] = useState<CrawlTarget | null>(null);

  const [crawling, setCrawling] = useState(false);
  const [crawlingTargetId, setCrawlingTargetId] = useState<number | null>(null);
  const [savingTarget, setSavingTarget] = useState(false);
  const [savingList, setSavingList] = useState(false);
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

  const parsedBulkPreview = useMemo(() => {
    const lines = bulkLinks
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: CreateTargetInput[] = [];
    for (const line of lines) {
      let label = "";
      let candidate = line;
      if (line.includes("|")) {
        const parts = line.split("|");
        label = parts[0]?.trim() || "";
        candidate = parts.slice(1).join("|").trim();
      }
      try {
        const u = new URL(candidate);
        if (u.protocol === "http:" || u.protocol === "https:") {
          parsed.push({
            name:
              label ||
              `${u.hostname}${u.pathname === "/" ? "" : u.pathname.slice(0, 40)}`,
            url: u.toString(),
            expected_statuses: expectedStatuses,
            check_buttons: checkButtons,
            check_same_button_link: checkSameButtonLink,
            expected_button_link: expectedButtonLink,
            button_selector: buttonSelector,
            check_timers: checkTimers,
            timer_selector: timerSelector,
            check_payment_links: checkPaymentLinks,
            payment_selector: paymentSelector,
            required_text: requiredText,
          });
        }
      } catch {
        // ignore invalid preview lines
      }
    }
    return { totalLines: lines.length, validItems: parsed };
  }, [
    bulkLinks,
    expectedStatuses,
    checkButtons,
    checkSameButtonLink,
    expectedButtonLink,
    buttonSelector,
    checkTimers,
    timerSelector,
    checkPaymentLinks,
    paymentSelector,
    requiredText,
  ]);

  const refreshData = async (runId?: number) => {
    const [targetsRes, runsRes, listsRes] = await Promise.all([
      fetch("/api/targets"),
      fetch(runId ? `/api/runs?runId=${runId}` : "/api/runs"),
      fetch("/api/lists"),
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
    if (listsRes.ok) {
      const lData = await listsRes.json();
      setSavedLists(lData.lists);
    }
  };

  const handleRunCrawl = async (targetId?: number) => {
    if (targetId) {
      setCrawlingTargetId(targetId);
    } else {
      setCrawling(true);
    }
    setBanner(null);

    try {
      const res = await fetch("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(targetId ? { targetId } : {}),
      });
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
        setActiveTab("overview");
      }
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to start crawl",
      });
    } finally {
      setCrawling(false);
      setCrawlingTargetId(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();

    if (file.name.endsWith(".json")) {
      try {
        const parsed = JSON.parse(text) as Array<
          { name?: string; url?: string } | string
        >;
        if (Array.isArray(parsed)) {
          const lines = parsed
            .map((item) =>
              typeof item === "string"
                ? item
                : item.url
                  ? item.name
                    ? `${item.name} | ${item.url}`
                    : item.url
                  : ""
            )
            .filter(Boolean);
          setBulkLinks(lines.join("\n"));
          setAddMode("bulk");
          setSaveFileName(file.name.replace(/\.(json|txt|csv)$/i, ""));
          setBanner({
            type: "success",
            text: `Loaded ${lines.length} link(s) from ${file.name}.`,
          });
          e.target.value = "";
          return;
        }
      } catch {
        // fall through to line parser
      }
    }

    // Parse .txt or .csv lines
    const cleanedLines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.toLowerCase().startsWith("name,url"))
      .map((line) => {
        if (line.includes(",") && !line.includes("|")) {
          const [col1, col2] = line.split(",").map((s) => s.trim());
          if (col2?.startsWith("http")) return `${col1} | ${col2}`;
          if (col1?.startsWith("http")) return col1;
        }
        return line;
      });

    setBulkLinks(cleanedLines.join("\n"));
    setAddMode("bulk");
    setSaveFileName(file.name.replace(/\.(json|txt|csv)$/i, ""));
    setBanner({
      type: "success",
      text: `Imported ${cleanedLines.length} line(s) from ${file.name}.`,
    });
    e.target.value = "";
  };

  const handleSaveAsFileCollection = async () => {
    const linksToSave =
      parsedBulkPreview.validItems.length > 0
        ? parsedBulkPreview.validItems
        : targets.map((t) => ({
            name: t.name,
            url: t.url,
            expected_statuses: t.expected_statuses,
            check_buttons: t.check_buttons === 1,
            check_same_button_link: t.check_same_button_link === 1,
            expected_button_link: t.expected_button_link || undefined,
            button_selector: t.button_selector || undefined,
            check_timers: t.check_timers === 1,
            timer_selector: t.timer_selector || undefined,
            check_payment_links: t.check_payment_links === 1,
            payment_selector: t.payment_selector || undefined,
            required_text: t.required_text || undefined,
          }));

    if (linksToSave.length === 0) {
      setBanner({
        type: "error",
        text: "Paste links or have at least 1 active target before saving a link file.",
      });
      return;
    }

    const listName =
      saveFileName.trim() ||
      `Saved Links (${new Date().toLocaleDateString()})`;

    setSavingList(true);
    setBanner(null);
    try {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: listName,
          description: `${linksToSave.length} webpage links`,
          links: linksToSave,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save link file");
      setSaveFileName("");
      setBanner({
        type: "success",
        text: `Saved "${listName}" (${linksToSave.length} links) for future reuse!`,
      });
      await refreshData(activeRun?.id);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save list",
      });
    } finally {
      setSavingList(false);
    }
  };

  const handleLoadSavedList = async (list: SavedLinkList) => {
    const rawLines = list.links_json
      .map((l) => `${l.name} | ${l.url}`)
      .join("\n");
    setBulkLinks(rawLines);
    setAddMode("bulk");

    const res = await fetch("/api/targets/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawLinks: rawLines }),
    });
    const data = await res.json();
    if (res.ok) {
      setBanner({
        type: "success",
        text: `Loaded "${list.name}" (${data.insertedCount} link(s) added to active monitor).`,
      });
      await refreshData(activeRun?.id);
    }
  };

  const handleDeleteSavedList = async (id: number) => {
    await fetch(`/api/lists?id=${id}`, { method: "DELETE" });
    await refreshData(activeRun?.id);
  };

  const downloadFile = (
    filename: string,
    content: string,
    mime = "text/plain"
  ) => {
    const blob = new Blob([content], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(blobUrl);
  };

  const handleDownloadTargetsFile = (format: "txt" | "json") => {
    const source =
      parsedBulkPreview.validItems.length > 0
        ? parsedBulkPreview.validItems
        : targets;

    if (format === "json") {
      downloadFile(
        "webqa-links-backup.json",
        JSON.stringify(source, null, 2),
        "application/json"
      );
      return;
    }

    const txt = source.map((item) => `${item.name} | ${item.url}`).join("\n");
    downloadFile("webqa-links.txt", txt, "text/plain");
  };

  const handleExportResults = (format: "csv" | "json") => {
    if (results.length === 0) return;

    if (format === "json") {
      downloadFile(
        `webqa-run-${activeRun?.id ?? "latest"}.json`,
        JSON.stringify(results, null, 2),
        "application/json"
      );
      return;
    }

    const escapeCsv = (val: unknown) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;

    const headers = [
      "Target Name",
      "URL",
      "Overall Status",
      "Page Loaded",
      "HTTP Status",
      "Load Time (ms)",
      "Same Button Link Status",
      "Matched Link",
      "Mismatched Buttons",
      "Timer Status",
      "Payment Links Checked",
      "Errors",
    ];

    const rows = results.map((r) => [
      r.target_name,
      r.url,
      r.overall_status,
      r.page_loaded ? "Yes" : "No",
      r.status_code ?? "ERR",
      r.response_time_ms,
      r.buttons.sameLinkStatus,
      r.buttons.matchedLink ?? "",
      r.buttons.mismatchedButtons.map((m) => `${m.name}: ${m.link}`).join("; "),
      r.timer.status,
      r.payment_links.length,
      r.error_messages.join(" | "),
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\n");

    downloadFile(
      `webqa-run-${activeRun?.id ?? "latest"}.csv`,
      csv,
      "text/csv"
    );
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
            required_text: requiredText,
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
          text: `Saved ${data.insertedCount} link(s) to Automation Links & permanent archive for all future runs!${skippedMsg}`,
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
            required_text: requiredText,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to add target");
        }
        setName("");
        setUrl("");
        setBanner({
          type: "success",
          text: "Saved to Automation Links & permanent archive for all future runs!",
        });
      }

      setExpectedButtonLink("");
      setButtonSelector("");
      setTimerSelector("");
      setPaymentSelector("");
      setRequiredText("");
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

  const handleQuickAddAutomationLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = quickAutoUrl.trim();
    if (!rawUrl) return;

    let derivedName = quickAutoName.trim();
    try {
      const parsed = new URL(rawUrl);
      if (!derivedName) {
        const pathPart =
          parsed.pathname === "/" ? "" : parsed.pathname.slice(0, 40);
        derivedName = `${parsed.hostname}${pathPart}`;
      }
    } catch {
      setBanner({
        type: "error",
        text: "Please enter a valid http:// or https:// URL.",
      });
      return;
    }

    setSavingQuickAuto(true);
    setBanner(null);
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
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save automation link");
      }
      setQuickAutoName("");
      setQuickAutoUrl("");
      setBanner({
        type: "success",
        text: `Saved "${derivedName}" to Automation Links & permanent archive for all future runs!`,
      });
      await refreshData(activeRun?.id);
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Error saving automation link",
      });
    } finally {
      setSavingQuickAuto(false);
    }
  };

  const handleSaveEditTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    await fetch(`/api/targets/${editingTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editingTarget.name,
        url: editingTarget.url,
        expected_statuses: editingTarget.expected_statuses,
        check_buttons: editingTarget.check_buttons === 1,
        check_same_button_link: editingTarget.check_same_button_link === 1,
        expected_button_link: editingTarget.expected_button_link || "",
        button_selector: editingTarget.button_selector || "",
        check_timers: editingTarget.check_timers === 1,
        timer_selector: editingTarget.timer_selector || "",
        check_payment_links: editingTarget.check_payment_links === 1,
        payment_selector: editingTarget.payment_selector || "",
        required_text: editingTarget.required_text || "",
      }),
    });
    setEditingTarget(null);
    setBanner({ type: "success", text: "Updated target configuration." });
    await refreshData(activeRun?.id);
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

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (resultFilter !== "all" && r.overall_status !== resultFilter) {
        return false;
      }
      if (resultSearch.trim()) {
        const q = resultSearch.trim().toLowerCase();
        return (
          r.target_name.toLowerCase().includes(q) ||
          r.url.toLowerCase().includes(q) ||
          String(r.status_code ?? "").includes(q)
        );
      }
      return true;
    });
  }, [results, resultFilter, resultSearch]);

  const filteredTargets = useMemo(() => {
    if (!targetSearch.trim()) return targets;
    const q = targetSearch.trim().toLowerCase();
    return targets.filter(
      (t) =>
        t.name.toLowerCase().includes(q) || t.url.toLowerCase().includes(q)
    );
  }, [targets, targetSearch]);

  const passRate =
    results.length > 0
      ? Math.round(
          (results.filter((r) => r.overall_status !== "fail").length /
            results.length) *
            100
        )
      : 100;

  const avgResponseMs =
    results.length > 0
      ? Math.round(
          results.reduce((s, r) => s + r.response_time_ms, 0) / results.length
        )
      : 0;

  const mismatchedButtonsCount = results.filter(
    (r) => r.buttons.sameLinkStatus === "mismatched"
  ).length;
  const brokenPaymentsCount = results.reduce(
    (sum, r) => sum + r.payment_links.filter((p) => !p.ok).length,
    0
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      {/* Hero Header Bar */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  dbMode === "turso"
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    dbMode === "turso" ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                DB: {dbMode === "turso" ? "Turso Cloud" : "Local JSON"}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  emailProvider !== "none"
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800"
                    : "bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800"
                }`}
              >
                Email:{" "}
                {emailProvider === "smtp"
                  ? "SMTP Ready"
                  : emailProvider === "resend"
                    ? "Resend Ready"
                    : "Configure Email"}
              </span>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800">
                Schedule: 2x Daily (09:53 AM &amp; PM IST)
              </span>
              {telegramConfigured && (
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800">
                  Telegram Active
                </span>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              WebQA Crawler &amp; Monitoring Studio
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Monitor page loading &amp; HTTP errors, button link consistency,
              countdown timers, SEO tags, and payment links.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => refreshData(activeRun?.id)}
              className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => handleRunCrawl()}
              disabled={crawling}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-slate-900 to-indigo-800 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60 dark:from-indigo-600 dark:to-purple-600 cursor-pointer"
            >
              {crawling && (
                <span className="h-2 w-2 animate-ping rounded-full bg-emerald-400" />
              )}
              {crawling ? "Crawling Pages..." : "Run Crawl Now"}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          {[
            {
              id: "overview" as const,
              label: `Overview & Results (${results.length})`,
            },
            {
              id: "links" as const,
              label: `Manage Links & Saved Files (${targets.length})`,
            },
            {
              id: "automation" as const,
              label: "Email Reports & Automation",
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === tab.id
                  ? "bg-slate-900 text-white shadow-xs dark:bg-indigo-600"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
              : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Automation Links
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {targets.filter((t) => t.enabled === 1).length}
            <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
              / {targets.length} active
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Pass Rate (Last Run)
          </p>
          <div className="mt-1.5 flex items-baseline justify-between">
            <p
              className={`text-2xl font-bold ${
                passRate === 100
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {passRate}%
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {results.filter((r) => r.overall_status !== "fail").length}/
              {results.length}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full ${
                passRate === 100 ? "bg-emerald-500" : "bg-amber-500"
              }`}
              style={{ width: `${passRate}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Avg Response Speed
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {avgResponseMs}
            <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
              ms
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Mismatched Buttons
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold ${
              mismatchedButtonsCount > 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {mismatchedButtonsCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Broken Payments
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold ${
              brokenPaymentsCount > 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {brokenPaymentsCount}
          </p>
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: OVERVIEW & CRAWL RESULTS                                     */}
      {/* =================================================================== */}
      {activeTab === "overview" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {/* Controls Row */}
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Crawl Inspection Report
              </h2>
              {activeRun ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Run #{activeRun.id} • Trigger: {activeRun.trigger_source} •{" "}
                  {activeRun.started_at}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No crawls yet. Click &quot;Run Crawl Now&quot; to inspect all
                  links.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {runs.length > 0 && (
                <select
                  value={activeRun?.id || ""}
                  onChange={(e) => refreshData(Number(e.target.value))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
                onClick={() => handleExportResults("csv")}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                Export CSV
              </button>
              <button
                type="button"
                disabled={results.length === 0}
                onClick={() => handleExportResults("json")}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                Export JSON
              </button>
            </div>
          </div>

          {/* Search + Status Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: `All (${results.length})` },
                  {
                    id: "fail",
                    label: `Failed (${results.filter((r) => r.overall_status === "fail").length})`,
                  },
                  {
                    id: "pass",
                    label: `Passed (${results.filter((r) => r.overall_status === "pass").length})`,
                  },
                  {
                    id: "warning",
                    label: `Warnings (${results.filter((r) => r.overall_status === "warning").length})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setResultFilter(f.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    resultFilter === f.id
                      ? "bg-slate-900 text-white dark:bg-indigo-600"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={resultSearch}
              onChange={(e) => setResultSearch(e.target.value)}
              placeholder="Filter results by URL, title, or HTTP code..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 sm:w-72"
            />
          </div>

          {/* Result Cards */}
          {filteredResults.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No matching crawl results found.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredResults.map((r) => {
                const rowKey = `${r.run_id}-${r.target_id}-${r.url}`;
                const expandedBtns = Boolean(expandedButtonsMap[rowKey]);

                return (
                  <div
                    key={rowKey}
                    className={`rounded-2xl border p-5 ${
                      r.overall_status === "fail"
                        ? "border-rose-200 bg-rose-50/35 dark:border-rose-900/60 dark:bg-rose-950/20"
                        : r.overall_status === "warning"
                          ? "border-amber-200 bg-amber-50/35 dark:border-amber-900/60 dark:bg-amber-950/20"
                          : "border-emerald-200 bg-emerald-50/25 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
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
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
                                : "bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300"
                            }`}
                          >
                            {r.page_loaded ? "Page Loaded" : "Failed to Load"}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-mono font-semibold ${
                              r.expected_ok
                                ? "bg-white text-slate-800 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700"
                                : "bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300"
                            }`}
                          >
                            HTTP {r.status_code ?? "ERR"}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {r.response_time_ms} ms
                          </span>
                          {r.meta?.redirected && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                              Redirected
                            </span>
                          )}
                          {r.meta?.hasNoindex && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800 dark:bg-rose-950/80 dark:text-rose-300">
                              NOINDEX
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                          {r.target_name}
                        </h3>
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-indigo-700 hover:underline dark:text-indigo-400"
                        >
                          {r.url}
                        </a>
                        {r.meta?.title && (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Title: {r.meta.title}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={crawlingTargetId === r.target_id}
                        onClick={() => handleRunCrawl(r.target_id)}
                        className="shrink-0 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {crawlingTargetId === r.target_id
                          ? "Testing..."
                          : "Re-test Page"}
                      </button>
                    </div>

                    {r.error_messages.length > 0 && (
                      <ul className="mt-3 space-y-1 rounded-xl border border-rose-200 bg-white p-3 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-slate-900 dark:text-rose-300">
                        {r.error_messages.map((msg, idx) => (
                          <li key={idx}>• {msg}</li>
                        ))}
                      </ul>
                    )}

                    {/* 4 Diagnostic Boxes */}
                    <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                      {/* Buttons Box */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-center justify-between">
                          <p className="font-bold text-slate-900 dark:text-white">
                            Button Same-Link
                          </p>
                          {r.buttons.buttonsFound.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedButtonsMap((prev) => ({
                                  ...prev,
                                  [rowKey]: !expandedBtns,
                                }))
                              }
                              className="text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400 cursor-pointer"
                            >
                              {expandedBtns
                                ? "Hide list"
                                : `View (${r.buttons.buttonsFound.length})`}
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                          Visible: {r.buttons.visible} • Disabled:{" "}
                          {r.buttons.disabled}
                        </p>

                        {r.buttons.sameLinkStatus === "all_matched" && (
                          <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <p className="font-semibold">All buttons match</p>
                            <p className="mt-0.5 break-all font-mono text-[11px]">
                              {r.buttons.matchedLink}
                            </p>
                          </div>
                        )}

                        {r.buttons.sameLinkStatus === "mismatched" && (
                          <div className="mt-2 rounded-lg bg-rose-50 p-2 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                            <p className="font-semibold">Mismatched Links:</p>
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

                        {expandedBtns && (
                          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto border-t border-slate-100 pt-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                            {r.buttons.buttonsFound.map((b, idx) => (
                              <li key={idx} className="break-all">
                                <strong>{b.name}</strong>: <code>{b.link}</code>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Timer Box */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                        <p className="font-bold text-slate-900 dark:text-white">
                          Timer Check
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                          Status:{" "}
                          <strong className="uppercase text-slate-900 dark:text-slate-200">
                            {r.timer.status}
                          </strong>
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                          {r.timer.message}
                        </p>
                        {r.timer.initialText && (
                          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {r.timer.initialText} → {r.timer.afterText}
                          </p>
                        )}
                      </div>

                      {/* Payment Links Box */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                        <p className="font-bold text-slate-900 dark:text-white">
                          Payment Links ({r.payment_links.length})
                        </p>
                        {r.payment_links.length === 0 ? (
                          <p className="mt-1 text-slate-500 dark:text-slate-400">
                            None detected
                          </p>
                        ) : (
                          <ul className="mt-1.5 space-y-1.5">
                            {r.payment_links.map((p, idx) => (
                              <li
                                key={idx}
                                className={
                                  p.ok
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-rose-700 dark:text-rose-400"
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

                      {/* SEO & Content Box */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                        <p className="font-bold text-slate-900 dark:text-white">
                          SEO, SSL &amp; Content
                        </p>
                        <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-400">
                          <li>
                            HTTPS:{" "}
                            <strong
                              className={
                                r.meta?.isHttps
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-700 dark:text-rose-400"
                              }
                            >
                              {r.meta?.isHttps ? "Secure" : "Not HTTPS"}
                            </strong>
                          </li>
                          <li>
                            Meta Description:{" "}
                            {r.meta?.hasDescription ? "Present" : "Missing"}
                          </li>
                          <li>
                            Empty &lt;img&gt; src:{" "}
                            {r.meta?.emptyImageSrcCount ?? 0}
                          </li>
                          {r.meta?.requiredTextMatched !== null && (
                            <li>
                              Keyword Match:{" "}
                              <strong
                                className={
                                  r.meta?.requiredTextMatched
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-rose-700 dark:text-rose-400"
                                }
                              >
                                {r.meta?.requiredTextMatched
                                  ? "Found"
                                  : "Missing"}
                              </strong>
                            </li>
                          )}
                        </ul>
                      </div>
                    </div>

                    {(r.console_errors.length > 0 ||
                      r.failed_requests.length > 0) && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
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
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =================================================================== */}
      {/* TAB 2: MANAGE LINKS & SAVED LINK FILES                              */}
      {/* =================================================================== */}
      {activeTab === "links" && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            ← Back to Overview
          </button>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Simple Add Links Card */}
            <form
              onSubmit={handleAddTargets}
              className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Add Links
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Paste URLs below and click Save.
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setAddMode("bulk")}
                    className={`rounded-md px-2.5 py-1 cursor-pointer ${
                      addMode === "bulk"
                        ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    Multiple
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode("single")}
                    className={`rounded-md px-2.5 py-1 cursor-pointer ${
                      addMode === "single"
                        ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    Single
                  </button>
                </div>
              </div>

              {addMode === "bulk" ? (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Website URLs (one per line)
                    </label>
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {parsedBulkPreview.validItems.length} valid link(s)
                    </span>
                  </div>
                  <textarea
                    required
                    rows={6}
                    value={bulkLinks}
                    onChange={(e) => setBulkLinks(e.target.value)}
                    placeholder={`https://yoursite.com/page-1\nhttps://yoursite.com/page-2\nOffer Page | https://yoursite.com/offer`}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-xs leading-relaxed focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Page Name
                    </label>
                    <input
                      required
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Checkout Page"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Website URL
                    </label>
                    <input
                      required
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder="https://yoursite.com/offer"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {/* Simple 2x2 QA Check Pills */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  What to Check Automatically
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkButtons}
                      onChange={(e) => setCheckButtons(e.target.checked)}
                    />
                    Button Errors
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkSameButtonLink}
                      onChange={(e) =>
                        setCheckSameButtonLink(e.target.checked)
                      }
                    />
                    Same Button Link
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkTimers}
                      onChange={(e) => setCheckTimers(e.target.checked)}
                    />
                    Timers
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkPaymentLinks}
                      onChange={(e) => setCheckPaymentLinks(e.target.checked)}
                    />
                    Payment Links
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingTarget}
                className="w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400 dark:bg-indigo-600 dark:hover:bg-indigo-700 cursor-pointer"
              >
                {savingTarget
                  ? "Saving..."
                  : addMode === "bulk"
                    ? `Save ${parsedBulkPreview.validItems.length || ""} Link(s) to Automation`
                    : "Save Link to Automation"}
              </button>
              <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                Always saved for twice-daily runs &amp; future reuse.
              </p>

              {/* Collapsible Advanced Options & File Import/Export */}
              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setShowAdvancedLinkTools(!showAdvancedLinkTools)
                  }
                  className="flex w-full items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  <span>Advanced Rules &amp; File Import / Backup</span>
                  <span>{showAdvancedLinkTools ? "▲ Hide" : "▼ Show"}</span>
                </button>

                {showAdvancedLinkTools && (
                  <div className="mt-3 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                    {/* Import File */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Import <code>.txt</code> / <code>.csv</code> /{" "}
                        <code>.json</code>:
                      </span>
                      <label className="cursor-pointer rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 dark:bg-slate-700 dark:text-slate-100 dark:ring-slate-600 dark:hover:bg-slate-600">
                        Choose File
                        <input
                          type="file"
                          accept=".txt,.csv,.json"
                          onChange={handleImportFile}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Expected HTTP Codes
                        </label>
                        <input
                          type="text"
                          value={expectedStatuses}
                          onChange={(e) => setExpectedStatuses(e.target.value)}
                          placeholder="200,201"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Required Keyword
                        </label>
                        <input
                          type="text"
                          value={requiredText}
                          onChange={(e) => setRequiredText(e.target.value)}
                          placeholder="e.g. Buy Now"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <input
                        type="text"
                        value={expectedButtonLink}
                        onChange={(e) => setExpectedButtonLink(e.target.value)}
                        placeholder="Expected button link (blank = auto-match)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={buttonSelector}
                        onChange={(e) => setButtonSelector(e.target.value)}
                        placeholder="Custom button CSS selector (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={timerSelector}
                        onChange={(e) => setTimerSelector(e.target.value)}
                        placeholder="Custom timer CSS selector (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={paymentSelector}
                        onChange={(e) => setPaymentSelector(e.target.value)}
                        placeholder="Custom payment CSS selector (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {/* Save Named File / Download */}
                    <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        Export / Named Cloud Backup
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={saveFileName}
                          onChange={(e) => setSaveFileName(e.target.value)}
                          placeholder="Collection name (e.g. Main Funnel)"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={savingList}
                          onClick={handleSaveAsFileCollection}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                        >
                          {savingList ? "..." : "Save"}
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadTargetsFile("txt")}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          Download .TXT
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadTargetsFile("json")}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          Download .JSON
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </form>

            {/* Right: Active Automation Links First, Saved Backups Cleanly Below */}
            <div className="space-y-4 lg:col-span-7">
              {/* Active Targets List */}
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Your Automation Links ({targets.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Crawled automatically twice daily &amp; on &quot;Run Crawl
                      Now&quot;.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={targetSearch}
                    onChange={(e) => setTargetSearch(e.target.value)}
                    placeholder="Search links..."
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-52"
                  />
                </div>

                {/* Inline Edit Panel */}
                {editingTarget && (
                  <form
                    onSubmit={handleSaveEditTarget}
                    className="mt-4 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs dark:border-indigo-800 dark:bg-indigo-950/40"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-900 dark:text-white">
                        Editing: {editingTarget.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => setEditingTarget(null)}
                        className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        required
                        type="text"
                        value={editingTarget.name}
                        onChange={(e) =>
                          setEditingTarget({
                            ...editingTarget,
                            name: e.target.value,
                          })
                        }
                        placeholder="Name"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        required
                        type="url"
                        value={editingTarget.url}
                        onChange={(e) =>
                          setEditingTarget({
                            ...editingTarget,
                            url: e.target.value,
                          })
                        }
                        placeholder="URL"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={editingTarget.expected_statuses}
                        onChange={(e) =>
                          setEditingTarget({
                            ...editingTarget,
                            expected_statuses: e.target.value,
                          })
                        }
                        placeholder="Expected HTTP codes (200,201)"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={editingTarget.required_text || ""}
                        onChange={(e) =>
                          setEditingTarget({
                            ...editingTarget,
                            required_text: e.target.value,
                          })
                        }
                        placeholder="Required keyword (optional)"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={editingTarget.expected_button_link || ""}
                        onChange={(e) =>
                          setEditingTarget({
                            ...editingTarget,
                            expected_button_link: e.target.value,
                          })
                        }
                        placeholder="Expected button link (optional)"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={editingTarget.timer_selector || ""}
                        onChange={(e) =>
                          setEditingTarget({
                            ...editingTarget,
                            timer_selector: e.target.value,
                          })
                        }
                        placeholder="Timer selector (optional)"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </form>
                )}

                <div className="mt-4 max-h-[500px] divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800">
                  {filteredTargets.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                      No links yet. Paste your URLs on the left and click Save!
                    </p>
                  ) : (
                    filteredTargets.map((t) => (
                      <div
                        key={t.id}
                        className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                t.enabled === 1
                                  ? "bg-emerald-500"
                                  : "bg-slate-300 dark:bg-slate-600"
                              }`}
                            />
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {t.name}
                            </p>
                            {t.enabled === 0 && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                Paused
                              </span>
                            )}
                          </div>
                          <p className="truncate pl-4 text-xs text-slate-500 dark:text-slate-400">
                            {t.url}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={crawlingTargetId === t.id}
                            onClick={() => handleRunCrawl(t.id)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {crawlingTargetId === t.id ? "..." : "Test"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTarget(t)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleTarget(t)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {t.enabled === 1 ? "Pause" : "Enable"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTarget(t.id)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Collapsible Saved Link Files */}
              <div className="rounded-3xl border border-slate-200 bg-white px-6 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setShowSavedFiles(!showSavedFiles)}
                  className="flex w-full items-center justify-between text-left cursor-pointer"
                >
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Saved Link Backups ({savedLists.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Auto-saved archive &amp; custom link files you can reload
                      anytime.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {showSavedFiles ? "▲ Hide" : "▼ View"}
                  </span>
                </button>

                {showSavedFiles && (
                  <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {savedLists.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        Add links on the left and your permanent backup file
                        appears here automatically.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {savedLists.map((list) => (
                          <div
                            key={list.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                          >
                            <div>
                              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                {list.name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {list.links_json.length} link(s) • Saved{" "}
                                {new Date(list.created_at).toLocaleDateString()}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleLoadSavedList(list)}
                                className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 cursor-pointer"
                              >
                                Restore
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadFile(
                                    `${list.name.toLowerCase().replace(/\s+/g, "-")}.json`,
                                    JSON.stringify(list.links_json, null, 2),
                                    "application/json"
                                  )
                                }
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Download
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSavedList(list.id)}
                                className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: EMAIL REPORTS & AUTOMATION                                   */}
      {/* =================================================================== */}
      {activeTab === "automation" && (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            ← Back to Overview
          </button>

          <form
            onSubmit={handleSaveEmail}
            className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-end md:justify-between"
          >
            <div className="flex-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Email Report Delivery
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Every twice-daily crawl emails a full breakdown of page loading,
                matched vs mismatched button names &amp; links, timers, and
                payment links.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <input
                  type="email"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full max-w-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={savingEmail}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 cursor-pointer"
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
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                Preview Email Report
              </button>
              <button
                type="button"
                disabled={sendingEmail || !activeRun}
                onClick={() => handlePreviewOrSendEmail(false)}
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {sendingEmail ? "Sending..." : "Send Last Report Now"}
              </button>
            </div>
          </form>

          {emailPreview && (
            <div className="rounded-3xl border border-slate-300 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Email Preview
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Subject: {emailPreview.subject}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEmailPreview(null)}
                  className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
              <div
                className="max-h-[480px] overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800"
                dangerouslySetInnerHTML={{ __html: emailPreview.html }}
              />
            </div>
          )}

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Saved Automation Links (
                    {targets.filter((t) => t.enabled === 1).length} Active)
                  </h2>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800">
                    Always Saved for Future Runs
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Every link added here or in the Links tab is permanently saved
                  in your database and automatically included in every
                  twice-daily cloud run (04:23 &amp; 16:23 UTC).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("links")}
                className="shrink-0 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                Bulk Import / Advanced Rules →
              </button>
            </div>

            <form
              onSubmit={handleQuickAddAutomationLink}
              className="mt-4 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/50 sm:flex-row"
            >
              <input
                type="text"
                value={quickAutoName}
                onChange={(e) => setQuickAutoName(e.target.value)}
                placeholder="Page name (optional)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-48"
              />
              <input
                required
                type="url"
                value={quickAutoUrl}
                onChange={(e) => setQuickAutoUrl(e.target.value)}
                placeholder="https://yoursite.com/page-to-automate"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={savingQuickAuto}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-700 cursor-pointer"
              >
                {savingQuickAuto ? "Saving..." : "+ Save to Automation"}
              </button>
            </form>

            <div className="mt-4 max-h-72 divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800">
              {targets.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No automation links saved yet. Add a URL above and it will
                  stay saved permanently for all scheduled runs.
                </p>
              ) : (
                targets.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            t.enabled === 1
                              ? "bg-emerald-500"
                              : "bg-slate-300 dark:bg-slate-600"
                          }`}
                        />
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {t.name}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            t.enabled === 1
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                          }`}
                        >
                          {t.enabled === 1 ? "In 2x Daily Schedule" : "Paused"}
                        </span>
                      </div>
                      <p className="truncate pl-4 text-[11px] text-slate-500 dark:text-slate-400">
                        {t.url}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={crawlingTargetId === t.id}
                        onClick={() => handleRunCrawl(t.id)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {crawlingTargetId === t.id ? "..." : "Test"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleTarget(t)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.enabled === 1 ? "Pause" : "Enable"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTarget(t.id)}
                        className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cloud Twice-Daily Schedule (GitHub Actions)
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Your repository includes{" "}
                <code>.github/workflows/crawl.yml</code> configured to run on
                free Ubuntu runners at <strong>04:23 UTC</strong> and{" "}
                <strong>16:23 UTC</strong> (09:53 AM &amp; 09:53 PM IST) every
                day, even when your PC is powered off.
              </p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                What Each Crawl Inspects
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-400">
                <li>
                  HTTP Status codes (`200`, `201`, `404`, `500`, `505`,
                  `520–526`)
                </li>
                <li>Button same-link match + mismatched button names/links</li>
                <li>Countdown timers (ticking vs frozen vs expired)</li>
                <li>Payment gateway links (HTTPS, 404/505, expired session)</li>
                <li>
                  SEO title, meta description, noindex, empty images, keywords
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
