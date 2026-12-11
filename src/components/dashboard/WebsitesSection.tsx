"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileUp,
  FolderArchive,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type {
  CrawlResultRecord,
  CrawlTarget,
  SavedLinkList,
  TargetCategory,
} from "@/types/crawler";
import {
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  formatShortDate,
} from "./types";

function parseBulkLinkLines(raw: string) {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const valid: Array<{ name: string; url: string }> = [];
  const invalid: string[] = [];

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
        valid.push({
          name:
            label ||
            `${u.hostname}${u.pathname === "/" ? "" : u.pathname.slice(0, 40)}`,
          url: u.toString(),
        });
      } else {
        invalid.push(line);
      }
    } catch {
      invalid.push(line);
    }
  }
  return { totalLines: lines.length, valid, invalid };
}

interface WebsitesSectionProps {
  targets: CrawlTarget[];
  results: CrawlResultRecord[];
  savedLists: SavedLinkList[];
  crawling: boolean;
  crawlingTargetId: number | null;
  onRefresh: () => Promise<void>;
  onRunCrawl: (targetId?: number, targetIds?: number[]) => Promise<void>;
  onBanner: (banner: { type: "success" | "error"; text: string } | null) => void;
}

export function WebsitesSection({
  targets,
  results,
  savedLists,
  crawling,
  crawlingTargetId,
  onRefresh,
  onRunCrawl,
  onBanner,
}: WebsitesSectionProps) {
  // Add URL Form
  const [addMode, setAddMode] = useState<"bulk" | "single">("bulk");
  const [bulkLinks, setBulkLinks] = useState("");
  const [singleName, setSingleName] = useState("");
  const [singleUrl, setSingleUrl] = useState("");
  const [category, setCategory] = useState<TargetCategory>("landing");
  const [expectedStatuses, setExpectedStatuses] = useState("200,201");
  const [requiredText, setRequiredText] = useState("");
  const [checkButtons, setCheckButtons] = useState(true);
  const [checkSameButtonLink, setCheckSameButtonLink] = useState(true);
  const [expectedButtonLink, setExpectedButtonLink] = useState("");
  const [buttonSelector, setButtonSelector] = useState("");
  const [checkTimers, setCheckTimers] = useState(true);
  const [timerSelector, setTimerSelector] = useState("");
  const [checkPaymentLinks, setCheckPaymentLinks] = useState(true);
  const [paymentSelector, setPaymentSelector] = useState("");
  const [saveFileName, setSaveFileName] = useState("");
  const [savingTarget, setSavingTarget] = useState(false);
  const [savingList, setSavingList] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSavedLists, setShowSavedLists] = useState(false);

  // Section 2: Thank-You Pages (WhatsApp Button Link Check)
  const [tyMode, setTyMode] = useState<"bulk" | "single">("bulk");
  const [tyBulkLinks, setTyBulkLinks] = useState("");
  const [tySingleName, setTySingleName] = useState("");
  const [tySingleUrl, setTySingleUrl] = useState("");
  const [savingThankYou, setSavingThankYou] = useState(false);

  // Table Controls & Bulk Selection
  const [sectionTab, setSectionTab] = useState<
    "all" | "landing_payment" | "thank_you"
  >("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<TargetCategory | "all">(
    "all"
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "paused" | "failing"
  >("all");
  const [sortBy, setSortBy] = useState<
    "newest" | "name" | "response_ms" | "issues"
  >("newest");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkCategory, setBulkCategory] = useState<TargetCategory>("landing");
  const [bulkBusy, setBulkBusy] = useState(false);

  // Edit Target
  const [editingTarget, setEditingTarget] = useState<CrawlTarget | null>(null);

  const validSelectedIds = useMemo(() => {
    const existing = new Set(targets.map((t) => t.id));
    return selectedIds.filter((id) => existing.has(id));
  }, [selectedIds, targets]);

  const { landingPaymentCount, thankYouCount } = useMemo(() => {
    let lp = 0;
    let ty = 0;
    for (const t of targets) {
      if (t.category === "thank_you") ty++;
      else lp++;
    }
    return { landingPaymentCount: lp, thankYouCount: ty };
  }, [targets]);

  const latestByTargetId = useMemo(() => {
    const map = new Map<number, CrawlResultRecord>();
    for (const r of results) {
      map.set(r.target_id, r);
    }
    return map;
  }, [results]);

  const parsedBulkPreview = useMemo(
    () => parseBulkLinkLines(bulkLinks),
    [bulkLinks]
  );
  const parsedThankYouPreview = useMemo(
    () => parseBulkLinkLines(tyBulkLinks),
    [tyBulkLinks]
  );

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = targets.filter((t) => {
      if (sectionTab === "thank_you" && t.category !== "thank_you") {
        return false;
      }
      if (sectionTab === "landing_payment" && t.category === "thank_you") {
        return false;
      }
      if (categoryFilter !== "all" && t.category !== categoryFilter) {
        return false;
      }
      const res = latestByTargetId.get(t.id);
      if (statusFilter === "active" && t.enabled !== 1) return false;
      if (statusFilter === "paused" && t.enabled !== 0) return false;
      if (statusFilter === "failing" && res?.overall_status !== "fail") {
        return false;
      }
      if (q) {
        return (
          t.name.toLowerCase().includes(q) ||
          t.url.toLowerCase().includes(q) ||
          CATEGORY_LABELS[t.category].toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "response_ms") {
        const msA = latestByTargetId.get(a.id)?.response_time_ms ?? 999999;
        const msB = latestByTargetId.get(b.id)?.response_time_ms ?? 999999;
        return msB - msA;
      }
      if (sortBy === "issues") {
        const issA =
          latestByTargetId.get(a.id)?.error_messages.length ?? 0;
        const issB =
          latestByTargetId.get(b.id)?.error_messages.length ?? 0;
        return issB - issA;
      }
      return b.id - a.id;
    });
  }, [
    targets,
    sectionTab,
    search,
    categoryFilter,
    statusFilter,
    sortBy,
    latestByTargetId,
  ]);

  const allVisibleSelected =
    filteredTargets.length > 0 &&
    filteredTargets.every((t) => validSelectedIds.includes(t.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredTargets.map((t) => t.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAddTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTarget(true);
    onBanner(null);

    try {
      if (addMode === "bulk") {
        if (parsedBulkPreview.valid.length === 0) {
          throw new Error("Please enter at least one valid http:// or https:// URL.");
        }
        const res = await fetch("/api/targets/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawLinks: bulkLinks,
            category,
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
        if (!res.ok) throw new Error(data.error || "Failed to save links");
        setBulkLinks("");
        onBanner({
          type: "success",
          text: `Saved ${data.insertedCount} URL(s) to Automation Monitor & Archive!${
            data.skippedInvalid?.length
              ? ` (Skipped ${data.skippedInvalid.length} invalid line(s))`
              : ""
          }`,
        });
      } else {
        const res = await fetch("/api/targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: singleName,
            url: singleUrl,
            category,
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
        if (!res.ok) throw new Error(data.error || "Failed to save URL");
        setSingleName("");
        setSingleUrl("");
        onBanner({
          type: "success",
          text: "Saved URL to Automation Monitor & permanent archive!",
        });
      }
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save links",
      });
    } finally {
      setSavingTarget(false);
    }
  };

  const handleAddThankYouTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingThankYou(true);
    onBanner(null);

    try {
      if (tyMode === "bulk") {
        if (parsedThankYouPreview.valid.length === 0) {
          throw new Error(
            "Please enter at least one valid Thank-You http:// or https:// URL."
          );
        }
        const res = await fetch("/api/targets/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawLinks: tyBulkLinks,
            category: "thank_you" satisfies TargetCategory,
            expected_statuses: "200,201",
            check_buttons: true,
            check_same_button_link: true,
            check_timers: false,
            check_payment_links: false,
          }),
        });
        const data = await res.json();
        if (!res.ok)
          throw new Error(data.error || "Failed to save Thank-You URLs");
        setTyBulkLinks("");
        onBanner({
          type: "success",
          text: `Saved ${data.insertedCount} Thank-You URL(s) for WhatsApp button verification!`,
        });
      } else {
        const res = await fetch("/api/targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: tySingleName,
            url: tySingleUrl,
            category: "thank_you" satisfies TargetCategory,
            expected_statuses: "200,201",
            check_buttons: true,
            check_same_button_link: true,
            check_timers: false,
            check_payment_links: false,
          }),
        });
        const data = await res.json();
        if (!res.ok)
          throw new Error(data.error || "Failed to save Thank-You URL");
        setTySingleName("");
        setTySingleUrl("");
        onBanner({
          type: "success",
          text: "Saved Thank-You URL for WhatsApp button verification!",
        });
      }
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to save Thank-You URLs",
      });
    } finally {
      setSavingThankYou(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const cleaned = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.toLowerCase().startsWith("name,url"))
      .map((line) => {
        if (line.includes(",") && !line.includes("|")) {
          const [c1, c2] = line.split(",").map((s) => s.trim());
          if (c2?.startsWith("http")) return `${c1} | ${c2}`;
          if (c1?.startsWith("http")) return c1;
        }
        return line;
      });
    setBulkLinks(cleaned.join("\n"));
    setAddMode("bulk");
    setSaveFileName(file.name.replace(/\.(txt|csv|json)$/i, ""));
    onBanner({
      type: "success",
      text: `Loaded ${cleaned.length} line(s) from ${file.name}. Click Save to add them.`,
    });
    e.target.value = "";
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(blobUrl);
  };

  const handleSaveArchive = async () => {
    if (targets.length === 0) return;
    setSavingList(true);
    try {
      const listName =
        saveFileName.trim() || `Saved Links (${new Date().toLocaleDateString()})`;
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: listName,
          description: `${targets.length} URL(s)`,
          links: targets.map((t) => ({
            name: t.name,
            url: t.url,
            category: t.category,
            expected_statuses: t.expected_statuses,
            check_buttons: t.check_buttons === 1,
            check_same_button_link: t.check_same_button_link === 1,
            check_timers: t.check_timers === 1,
            check_payment_links: t.check_payment_links === 1,
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to save list");
      setSaveFileName("");
      onBanner({ type: "success", text: `Saved "${listName}" to cloud archive.` });
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed saving list",
      });
    } finally {
      setSavingList(false);
    }
  };

  const handleBulkAction = async (
    action: "pause" | "resume" | "delete" | "assign_category",
    cat?: TargetCategory
  ) => {
    if (validSelectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const count = validSelectedIds.length;
      const res = await fetch("/api/targets/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: validSelectedIds,
          action,
          category: cat,
        }),
      });
      if (!res.ok) throw new Error("Bulk action failed");
      setSelectedIds([]);
      onBanner({
        type: "success",
        text: `Updated ${count} selected URL(s).`,
      });
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Bulk update failed",
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleToggleTarget = async (target: CrawlTarget) => {
    await fetch(`/api/targets/${target.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: target.enabled === 0 }),
    });
    await onRefresh();
  };

  const handleDeleteTarget = async (id: number) => {
    await fetch(`/api/targets/${id}`, { method: "DELETE" });
    setSelectedIds((prev) => prev.filter((item) => item !== id));
    await onRefresh();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    await fetch(`/api/targets/${editingTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editingTarget.name,
        url: editingTarget.url,
        category: editingTarget.category,
        expected_statuses: editingTarget.expected_statuses,
        expected_button_link: editingTarget.expected_button_link || "",
        timer_selector: editingTarget.timer_selector || "",
        required_text: editingTarget.required_text || "",
      }),
    });
    setEditingTarget(null);
    onBanner({ type: "success", text: "Target updated." });
    await onRefresh();
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Two Dedicated Input Sections (1. Landing/Payment, 2. Thank-You WhatsApp) */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
          <form
            onSubmit={handleAddTargets}
            className="min-w-0 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  1. Landing &amp; Payment Pages
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Checks loading, speed, and if a payment link exists, verifies
                  all page buttons match it.
                </p>
              </div>
            <div className="inline-flex shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setAddMode("bulk")}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  addMode === "bulk"
                    ? "bg-[#7047F5] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Multiple
              </button>
              <button
                type="button"
                onClick={() => setAddMode("single")}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${
                  addMode === "single"
                    ? "bg-[#7047F5] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Single
              </button>
            </div>
          </div>

          {addMode === "bulk" ? (
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label className="font-medium text-[var(--text-primary)]">
                  Paste URLs (one per line)
                </label>
                <span className="font-medium text-[#10B981]">
                  {parsedBulkPreview.valid.length} valid
                  {parsedBulkPreview.invalid.length > 0 &&
                    ` • ${parsedBulkPreview.invalid.length} invalid`}
                </span>
              </div>
              <textarea
                required
                rows={5}
                value={bulkLinks}
                onChange={(e) => setBulkLinks(e.target.value)}
                placeholder={`https://yoursite.com/page-1\nhttps://yoursite.com/page-2`}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[#7047F5] focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                  Page Name
                </label>
                <input
                  required
                  type="text"
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  placeholder="Checkout Page"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[#7047F5] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                  URL
                </label>
                <input
                  required
                  type="url"
                  value={singleUrl}
                  onChange={(e) => setSingleUrl(e.target.value)}
                  placeholder="https://yoursite.com/checkout"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[#7047F5] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TargetCategory)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[#7047F5] focus:outline-none"
            >
              {CATEGORY_OPTIONS.filter((opt) => opt.value !== "thank_you").map(
                (opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            {[
              {
                label: "Button Errors",
                checked: checkButtons,
                onChange: setCheckButtons,
              },
              {
                label: "Same Button Link",
                checked: checkSameButtonLink,
                onChange: setCheckSameButtonLink,
              },
              {
                label: "Timers",
                checked: checkTimers,
                onChange: setCheckTimers,
              },
              {
                label: "Payment Links",
                checked: checkPaymentLinks,
                onChange: setCheckPaymentLinks,
              },
            ].map((chk) => (
              <label
                key={chk.label}
                className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-2 text-[var(--text-primary)] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={chk.checked}
                  onChange={(e) => chk.onChange(e.target.checked)}
                />
                <span>{chk.label}</span>
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={savingTarget}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#7047F5] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#8B5CF6] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {savingTarget ? "Saving..." : "Save to Automation"}
          </button>

          {/* Collapsible CSV Import & Advanced Rules */}
          <div className="border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex w-full items-center justify-between text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>CSV Import, Backup &amp; Custom Rules</span>
              {showAdvanced ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-3 text-xs">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-2 hover:border-[#7047F5]/60">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <FileUp className="h-3.5 w-3.5 text-[#7047F5]" />
                    Import .CSV / .TXT / .JSON
                  </span>
                  <span className="text-[11px] text-[#7047F5]">Browse</span>
                  <input
                    type="file"
                    accept=".csv,.txt,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={expectedStatuses}
                    onChange={(e) => setExpectedStatuses(e.target.value)}
                    placeholder="HTTP (200,201)"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    value={requiredText}
                    onChange={(e) => setRequiredText(e.target.value)}
                    placeholder="Keyword (optional)"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                  />
                </div>
                <input
                  type="text"
                  value={expectedButtonLink}
                  onChange={(e) => setExpectedButtonLink(e.target.value)}
                  placeholder="Expected button link (blank = auto)"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={buttonSelector}
                  onChange={(e) => setButtonSelector(e.target.value)}
                  placeholder="Button CSS selector (optional)"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={timerSelector}
                  onChange={(e) => setTimerSelector(e.target.value)}
                  placeholder="Timer CSS selector (optional)"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={paymentSelector}
                  onChange={(e) => setPaymentSelector(e.target.value)}
                  placeholder="Payment CSS selector (optional)"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />

                <div className="flex gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <input
                    type="text"
                    value={saveFileName}
                    onChange={(e) => setSaveFileName(e.target.value)}
                    placeholder="Backup file name"
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={savingList}
                    onClick={handleSaveArchive}
                    className="rounded-lg bg-[#7047F5] px-3 py-1.5 font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
                  >
                    {savingList ? "..." : "Save"}
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        "webqa-urls.csv",
                        [
                          "name,url,category",
                          ...targets.map(
                            (t) => `"${t.name}","${t.url}","${t.category}"`
                          ),
                        ].join("\n"),
                        "text/csv"
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    <Download className="h-3 w-3" /> Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        "webqa-urls.json",
                        JSON.stringify(targets, null, 2),
                        "application/json"
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    <Download className="h-3 w-3" /> Export JSON
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>

          {/* Input Section 2: Thank-You Pages (WhatsApp Button Link Check) */}
          <form
            onSubmit={handleAddThankYouTargets}
            className="min-w-0 space-y-4 rounded-2xl border border-[#10B981]/30 bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4 shrink-0 text-[#10B981]" />
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    2. Thank-You Pages (WhatsApp)
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Verifies every button on each Thank-You page contains a
                  WhatsApp link; sends mail error if not.
                </p>
              </div>
              <div className="inline-flex shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setTyMode("bulk")}
                  className={`rounded-md px-2.5 py-1 cursor-pointer ${
                    tyMode === "bulk"
                      ? "bg-[#10B981] text-white"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Multiple
                </button>
                <button
                  type="button"
                  onClick={() => setTyMode("single")}
                  className={`rounded-md px-2.5 py-1 cursor-pointer ${
                    tyMode === "single"
                      ? "bg-[#10B981] text-white"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Single
                </button>
              </div>
            </div>

            {tyMode === "bulk" ? (
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label className="font-medium text-[var(--text-primary)]">
                    Paste Thank-You URLs (one per line)
                  </label>
                  <span className="font-medium text-[#10B981]">
                    {parsedThankYouPreview.valid.length} valid
                    {parsedThankYouPreview.invalid.length > 0 &&
                      ` • ${parsedThankYouPreview.invalid.length} invalid`}
                  </span>
                </div>
                <textarea
                  required
                  rows={4}
                  value={tyBulkLinks}
                  onChange={(e) => setTyBulkLinks(e.target.value)}
                  placeholder={`https://yoursite.com/thank-you/\nhttps://yoursite.com/thank-you-fb/`}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[#10B981] focus:outline-none"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                    Thank-You Page Name
                  </label>
                  <input
                    required
                    type="text"
                    value={tySingleName}
                    onChange={(e) => setTySingleName(e.target.value)}
                    placeholder="Workshop Thank You Page"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                    Thank-You URL
                  </label>
                  <input
                    required
                    type="url"
                    value={tySingleUrl}
                    onChange={(e) => setTySingleUrl(e.target.value)}
                    placeholder="https://yoursite.com/thank-you/"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={savingThankYou}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#059669] disabled:opacity-50 cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {savingThankYou ? "Saving..." : "Save Thank-You URL(s)"}
            </button>
          </form>
        </div>

        {/* Right: Managed URLs Directory */}
        <div className="min-w-0 space-y-4 xl:col-span-8">
          <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-5">
            {/* Section Tabs */}
            <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] pb-3 text-xs">
              <button
                type="button"
                onClick={() => setSectionTab("all")}
                className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                  sectionTab === "all"
                    ? "bg-[#7047F5] text-white"
                    : "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                All URLs ({targets.length})
              </button>
              <button
                type="button"
                onClick={() => setSectionTab("landing_payment")}
                className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                  sectionTab === "landing_payment"
                    ? "bg-[#7047F5] text-white"
                    : "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                1. Landing &amp; Payment ({landingPaymentCount})
              </button>
              <button
                type="button"
                onClick={() => setSectionTab("thank_you")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                  sectionTab === "thank_you"
                    ? "bg-[#10B981] text-white"
                    : "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                2. Thank-You WhatsApp ({thankYouCount})
              </button>
            </div>

            {/* Search / Filter / Sort Bar */}
            <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Monitored Websites &amp; URLs ({filteredTargets.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Select multiple URLs for bulk testing, categorization, or
                  pause/resume.
                </p>
              </div>

              <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                <div className="relative w-full sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search URL or name..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] focus:border-[#7047F5] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:contents">
                  <select
                    value={categoryFilter}
                    onChange={(e) =>
                      setCategoryFilter(e.target.value as TargetCategory | "all")
                    }
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:w-auto"
                  >
                    <option value="all">All Categories</option>
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value as "all" | "active" | "paused" | "failing"
                      )
                    }
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:w-auto"
                  >
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="failing">Failing</option>
                  </select>
                </div>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as
                        | "newest"
                        | "name"
                        | "response_ms"
                        | "issues"
                    )
                  }
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:w-auto"
                >
                  <option value="newest">Newest</option>
                  <option value="name">Name A–Z</option>
                  <option value="response_ms">Slowest First</option>
                  <option value="issues">Most Issues</option>
                </select>
              </div>
            </div>

            {/* Bulk Action Bar */}
            {validSelectedIds.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7047F5]/40 bg-[#7047F5]/10 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  {validSelectedIds.length} URL(s) selected
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={crawling}
                    onClick={() => onRunCrawl(undefined, validSelectedIds)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#7047F5] px-2.5 py-1 font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
                  >
                    <Play className="h-3 w-3" /> Test Selected
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkAction("resume")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkAction("pause")}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Pause
                  </button>
                  <select
                    value={bulkCategory}
                    onChange={(e) =>
                      setBulkCategory(e.target.value as TargetCategory)
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-primary)]"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() =>
                      handleBulkAction("assign_category", bulkCategory)
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Set Category
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkAction("delete")}
                    className="rounded-lg bg-[#EF4444]/15 px-2.5 py-1 font-semibold text-[#EF4444] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}

            {/* Inline Edit Form */}
            {editingTarget && (
              <form
                onSubmit={handleSaveEdit}
                className="mt-4 space-y-3 rounded-xl border border-[#7047F5]/40 bg-[var(--bg-surface-secondary)] p-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Edit Target: {editingTarget.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingTarget(null)}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    required
                    type="text"
                    value={editingTarget.name}
                    onChange={(e) =>
                      setEditingTarget({ ...editingTarget, name: e.target.value })
                    }
                    placeholder="Page name"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                  />
                  <input
                    required
                    type="url"
                    value={editingTarget.url}
                    onChange={(e) =>
                      setEditingTarget({ ...editingTarget, url: e.target.value })
                    }
                    placeholder="URL"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                  />
                  <select
                    value={editingTarget.category}
                    onChange={(e) =>
                      setEditingTarget({
                        ...editingTarget,
                        category: e.target.value as TargetCategory,
                      })
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#7047F5] px-4 py-1.5 font-semibold text-white hover:bg-[#8B5CF6] cursor-pointer"
                >
                  Save Changes
                </button>
              </form>
            )}

            {/* Mobile Card List (< md) */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {filteredTargets.length > 0 && (
                <label className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/50 px-3 py-2 text-xs font-medium text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all visible URLs"
                    />
                    Select all ({filteredTargets.length})
                  </span>
                  <span>{validSelectedIds.length} selected</span>
                </label>
              )}

              {filteredTargets.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-10 text-center text-xs text-[var(--text-secondary)]">
                  No URLs match the current filter.
                </div>
              ) : (
                filteredTargets.map((t) => {
                  const res = latestByTargetId.get(t.id);
                  const issueCount = res ? res.error_messages.length : null;
                  return (
                    <div
                      key={`m-${t.id}`}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/35 p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={validSelectedIds.includes(t.id)}
                            onChange={() => toggleSelectOne(t.id)}
                            aria-label={`Select ${t.name}`}
                            className="mt-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[var(--text-primary)]">
                              {t.name}
                            </p>
                            <p className="break-all text-[11px] text-[var(--text-secondary)]">
                              {t.url}
                            </p>
                            <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                              Last crawl:{" "}
                              {res ? formatShortDate(res.checked_at) : "Not Tested"}
                            </p>
                          </div>
                        </div>
                        {res ? (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              res.expected_ok
                                ? "bg-[#10B981]/15 text-[#10B981]"
                                : "bg-[#EF4444]/15 text-[#EF4444]"
                            }`}
                          >
                            {res.status_code ?? "ERR"}
                          </span>
                        ) : (
                          <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                            Not Tested
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                          {CATEGORY_LABELS[t.category] || "Custom"}
                        </span>
                        <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[var(--text-primary)]">
                          {res ? `${res.response_time_ms}ms` : "—"}
                        </span>
                        <span
                          className={`rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-semibold ${
                            issueCount === null
                              ? "text-[var(--text-secondary)]"
                              : issueCount === 0
                                ? "text-[#10B981]"
                                : "text-[#EF4444]"
                          }`}
                        >
                          {issueCount === null
                            ? "Issues: —"
                            : `${issueCount} issue${issueCount === 1 ? "" : "s"}`}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                            t.enabled === 1
                              ? "bg-[#10B981]/10 text-[#10B981]"
                              : "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              t.enabled === 1
                                ? "bg-[#10B981]"
                                : "bg-[var(--text-secondary)]"
                            }`}
                          />
                          {t.enabled === 1 ? "2x Daily" : "Paused"}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                        <button
                          type="button"
                          disabled={crawlingTargetId === t.id}
                          onClick={() => onRunCrawl(t.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[#7047F5]/60 cursor-pointer"
                        >
                          <Play className="h-3 w-3" /> Test
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTarget(t)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[#7047F5]/60 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleTarget(t)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[#7047F5]/60 cursor-pointer"
                        >
                          {t.enabled === 1 ? (
                            <>
                              <Pause className="h-3 w-3" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3 text-[#10B981]" /> Resume
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTarget(t.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/30 px-2.5 py-1 text-[11px] font-medium text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Table (>= md) */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-2.5 pr-2">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        aria-label="Select all visible URLs"
                      />
                    </th>
                    <th className="py-2.5 pr-3">Page &amp; URL</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3">HTTP</th>
                    <th className="py-2.5 pr-3">Speed</th>
                    <th className="py-2.5 pr-3">Issues</th>
                    <th className="py-2.5 pr-3">Schedule</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredTargets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-10 text-center text-xs text-[var(--text-secondary)]"
                      >
                        No URLs match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTargets.map((t) => {
                      const res = latestByTargetId.get(t.id);
                      const issueCount = res ? res.error_messages.length : null;
                      return (
                        <tr
                          key={t.id}
                          className="transition hover:bg-[var(--bg-surface-secondary)]/60"
                        >
                          <td className="py-3 pr-2 align-top">
                            <input
                              type="checkbox"
                              checked={validSelectedIds.includes(t.id)}
                              onChange={() => toggleSelectOne(t.id)}
                              aria-label={`Select ${t.name}`}
                            />
                          </td>
                          <td className="max-w-[240px] py-3 pr-3 align-top">
                            <p className="truncate font-semibold text-[var(--text-primary)]">
                              {t.name}
                            </p>
                            <p className="truncate text-[11px] text-[var(--text-secondary)]">
                              {t.url}
                            </p>
                            <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                              Last crawl:{" "}
                              {res ? formatShortDate(res.checked_at) : "Not Tested"}
                            </p>
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <span className="inline-block rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                              {CATEGORY_LABELS[t.category] || "Custom"}
                            </span>
                          </td>
                          <td className="py-3 pr-3 align-top">
                            {res ? (
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  res.expected_ok
                                    ? "bg-[#10B981]/15 text-[#10B981]"
                                    : "bg-[#EF4444]/15 text-[#EF4444]"
                                }`}
                              >
                                {res.status_code ?? "ERR"}
                              </span>
                            ) : (
                              <span className="text-[var(--text-secondary)]">
                                Not Tested
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 align-top font-mono text-[11px] text-[var(--text-primary)]">
                            {res ? `${res.response_time_ms}ms` : "—"}
                          </td>
                          <td className="py-3 pr-3 align-top">
                            {issueCount === null ? (
                              <span className="text-[var(--text-secondary)]">—</span>
                            ) : issueCount === 0 ? (
                              <span className="font-semibold text-[#10B981]">
                                0
                              </span>
                            ) : (
                              <span className="font-semibold text-[#EF4444]">
                                {issueCount}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                t.enabled === 1
                                  ? "bg-[#10B981]/10 text-[#10B981]"
                                  : "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  t.enabled === 1
                                    ? "bg-[#10B981]"
                                    : "bg-[var(--text-secondary)]"
                                }`}
                              />
                              {t.enabled === 1 ? "2x Daily" : "Paused"}
                            </span>
                          </td>
                          <td className="py-3 text-right align-top">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={crawlingTargetId === t.id}
                                onClick={() => onRunCrawl(t.id)}
                                title="Test URL now"
                                className="rounded-md border border-[var(--border-subtle)] p-1.5 text-[var(--text-primary)] hover:border-[#7047F5]/60 cursor-pointer"
                              >
                                <Play className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTarget(t)}
                                title="Edit URL"
                                className="rounded-md border border-[var(--border-subtle)] p-1.5 text-[var(--text-primary)] hover:border-[#7047F5]/60 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleTarget(t)}
                                title={t.enabled === 1 ? "Pause" : "Resume"}
                                className="rounded-md border border-[var(--border-subtle)] p-1.5 text-[var(--text-primary)] hover:border-[#7047F5]/60 cursor-pointer"
                              >
                                {t.enabled === 1 ? (
                                  <Pause className="h-3 w-3" />
                                ) : (
                                  <Play className="h-3 w-3 text-[#10B981]" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTarget(t.id)}
                                title="Delete URL"
                                className="rounded-md border border-[#EF4444]/30 p-1.5 text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Saved Link Archive Collapsible */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setShowSavedLists(!showSavedLists)}
              className="flex w-full items-center justify-between text-xs cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                <FolderArchive className="h-4 w-4 text-[#7047F5]" />
                Saved Link Backups ({savedLists.length})
              </span>
              <span className="text-[var(--text-secondary)]">
                {showSavedLists ? "Hide" : "View"}
              </span>
            </button>
            {showSavedLists && (
              <div className="mt-3 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
                {savedLists.map((list) => (
                  <div
                    key={list.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--text-primary)]">
                        {list.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {list.links_json.length} link(s)
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const raw = list.links_json
                            .map((l) => `${l.name} | ${l.url}`)
                            .join("\n");
                          await fetch("/api/targets/bulk", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ rawLinks: raw }),
                          });
                          await onRefresh();
                          onBanner({
                            type: "success",
                            text: `Restored links from "${list.name}".`,
                          });
                        }}
                        className="rounded-md bg-[#7047F5] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/lists?id=${list.id}`, {
                            method: "DELETE",
                          });
                          await onRefresh();
                        }}
                        className="rounded-md border border-[#EF4444]/30 px-2.5 py-1 text-[11px] text-[#EF4444] cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
