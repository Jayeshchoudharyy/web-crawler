"use client";

import { useMemo, useState } from "react";
import {
  FolderArchive,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  Search,
  Trash2,
} from "lucide-react";
import type {
  CrawlResultRecord,
  CrawlTarget,
  SavedLinkList,
  TargetCategory,
} from "@/types/crawler";
import { SectionUrlCard } from "./SectionUrlCard";
import {
  CATEGORY_LABELS,
  formatShortDate,
} from "./types";

const CATEGORY_OPTIONS_TWO: Array<{ value: TargetCategory; label: string }> = [
  { value: "landing", label: "Landing Page" },
  { value: "thank_you", label: "Thank-You Page" },
];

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
  const [showSavedLists, setShowSavedLists] = useState(false);

  // Table Controls & Bulk Selection
  const [sectionTab, setSectionTab] = useState<
    "all" | "landing_payment" | "thank_you"
  >("all");
  const [search, setSearch] = useState("");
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

  const { landingTargets, thankYouTargets } = useMemo(() => {
    const lp: CrawlTarget[] = [];
    const ty: CrawlTarget[] = [];
    for (const t of targets) {
      if (t.category === "thank_you") ty.push(t);
      else lp.push(t);
    }
    return { landingTargets: lp, thankYouTargets: ty };
  }, [targets]);

  const latestByTargetId = useMemo(() => {
    const map = new Map<number, CrawlResultRecord>();
    for (const r of results) {
      map.set(r.target_id, r);
    }
    return map;
  }, [results]);

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = targets.filter((t) => {
      if (sectionTab === "thank_you" && t.category !== "thank_you") {
        return false;
      }
      if (sectionTab === "landing_payment" && t.category === "thank_you") {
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
      {/* Top Row: Two Identical-Feature Link Input Sections (Landing Pages & Thank-You Pages) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionUrlCard
          sectionType="landing"
          sectionTargets={landingTargets}
          onRefresh={onRefresh}
          onBanner={onBanner}
        />
        <SectionUrlCard
          sectionType="thank_you"
          sectionTargets={thankYouTargets}
          onRefresh={onRefresh}
          onBanner={onBanner}
        />
      </div>

        {/* Bottom: Full-Width Monitored URLs Directory (Runs Both Landing & Thank-You Together) */}
        <div className="min-w-0 space-y-4">
          <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-5">
            {/* Section Tabs + Run Both */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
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
                  1. Landing Pages ({landingTargets.length})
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
                  2. Thank-You Pages ({thankYouTargets.length})
                </button>
              </div>
              <button
                type="button"
                disabled={crawling || targets.length === 0}
                onClick={() => onRunCrawl()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#7047F5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8B5CF6] disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                {crawling ? "Crawling Both..." : "Run Crawler (Both Types)"}
              </button>
            </div>

            {/* Search / Filter / Sort Bar */}
            <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Monitored Websites &amp; URLs ({filteredTargets.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Crawler automatically checks both Landing Pages (payment link
                  match) and Thank-You Pages (WhatsApp link check) in every run.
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
                    {CATEGORY_OPTIONS_TWO.map((c) => (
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
                    {CATEGORY_OPTIONS_TWO.map((c) => (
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
  );
}
