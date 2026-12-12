"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  Info,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";
import type { LiveCodeAnalysisResponse } from "@/crawler/engine";
import type {
  CodeAnalysisAudit,
  CodeAnalysisIssue,
  CodeIssueCategory,
  CrawlResultRecord,
  CrawlTarget,
} from "@/types/crawler";

interface CodeAnalysisSectionProps {
  targets: CrawlTarget[];
  results: CrawlResultRecord[];
  initialUrl?: string | null;
}

interface UnifiedCodeEntry {
  key: string;
  name: string;
  url: string;
  statusCode: number | null;
  responseTimeMs: number | null;
  isLive: boolean;
  codeAnalysis: CodeAnalysisAudit | null;
}

const CATEGORY_LABELS: Record<CodeIssueCategory | "all", string> = {
  all: "All Categories",
  javascript: "JavaScript",
  html: "HTML",
  css: "CSS",
  assets: "Assets & Media",
  links: "Links & Buttons",
  security: "Security / HTTPS",
  accessibility: "Accessibility",
};

const CATEGORY_BADGE_TONES: Record<CodeIssueCategory, string> = {
  javascript: "bg-[#F59E0B]/15 text-[#F59E0B]",
  html: "bg-[#7047F5]/15 text-[#7047F5]",
  css: "bg-[#06B6D4]/15 text-[#06B6D4]",
  assets: "bg-[#EF4444]/15 text-[#EF4444]",
  links: "bg-[#EC4899]/15 text-[#EC4899]",
  security: "bg-[#F97316]/15 text-[#F97316]",
  accessibility: "bg-[#10B981]/15 text-[#10B981]",
};

export function CodeIssueCard({
  issue,
  copyKey,
  copiedId,
  onCopy,
}: {
  issue: CodeAnalysisIssue;
  copyKey: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  const isCopied = copiedId === copyKey;

  const sevStyles =
    issue.severity === "critical"
      ? {
          border: "border-[#EF4444]/35",
          badge: "bg-[#EF4444]/15 text-[#EF4444]",
          icon: <XCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />,
        }
      : issue.severity === "warning"
        ? {
            border: "border-[#F59E0B]/35",
            badge: "bg-[#F59E0B]/15 text-[#F59E0B]",
            icon: (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
            ),
          }
        : {
            border: "border-[var(--border-subtle)]",
            badge: "bg-[#7047F5]/15 text-[#7047F5]",
            icon: <Info className="h-4 w-4 shrink-0 text-[#7047F5]" />,
          };

  return (
    <div
      className={`rounded-xl border ${sevStyles.border} bg-[var(--bg-surface-secondary)]/35 p-4 text-xs`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {sevStyles.icon}
        <span className="font-bold text-[var(--text-primary)]">
          {issue.title}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${sevStyles.badge}`}
        >
          {issue.severity}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${CATEGORY_BADGE_TONES[issue.category]}`}
        >
          {issue.category}
        </span>
        {issue.line !== null && (
          <span className="ml-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
            Line {issue.line}
          </span>
        )}
      </div>

      <p className="mt-2.5 leading-relaxed text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Error Details:</strong>{" "}
        {issue.reason}
      </p>

      <div className="mt-3 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/5 p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#EF4444]">
          <span className="inline-flex items-center gap-1.5">
            <FileCode2 className="h-3.5 w-3.5" />
            Broken Code {issue.line !== null ? `(Line ${issue.line})` : ""}
          </span>
        </div>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
          <code>{issue.brokenCode}</code>
        </pre>
      </div>

      <div className="mt-2.5 rounded-lg border border-[#10B981]/30 bg-[#10B981]/5 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#10B981]">
            <Wrench className="h-3.5 w-3.5" />
            Recommended Solution
          </span>
          {issue.fixedCode && (
            <button
              type="button"
              onClick={() => onCopy(copyKey, issue.fixedCode!)}
              className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/35 bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[#10B981] hover:bg-[#10B981]/10 cursor-pointer"
            >
              {isCopied ? (
                <>
                  <Check className="h-3 w-3" />
                  Copied Fix
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy Fix
                </>
              )}
            </button>
          )}
        </div>
        <p className="mt-1.5 leading-relaxed text-[var(--text-primary)]">
          {issue.solution}
        </p>
        {issue.fixedCode && (
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-[#10B981]/25 bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[#10B981]">
            <code>{issue.fixedCode}</code>
          </pre>
        )}
      </div>
    </div>
  );
}

export function CodeAnalysisSection({
  targets,
  results,
  initialUrl = null,
}: CodeAnalysisSectionProps) {
  const defaultInputUrl =
    initialUrl || targets[0]?.url || results[0]?.url || "";
  const [urlInput, setUrlInput] = useState(defaultInputUrl);
  const [analyzingUrl, setAnalyzingUrl] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [liveMap, setLiveMap] = useState<
    Record<string, LiveCodeAnalysisResponse>
  >({});
  const [customUrls, setCustomUrls] = useState<string[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "errors" | "clean">(
    "errors"
  );
  const [categoryFilter, setCategoryFilter] = useState<
    CodeIssueCategory | "all"
  >("all");
  const [severityFilter, setSeverityFilter] = useState<
    "all" | "critical" | "warning"
  >("all");
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runLiveAnalysis = async (targetUrl: string) => {
    const clean = targetUrl.trim();
    if (!clean) return;
    setAnalyzingUrl(clean);
    setScanError(null);
    try {
      const res = await fetch("/api/code-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: clean }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: LiveCodeAnalysisResponse;
        error?: string;
      };
      if (!res.ok || !data.analysis) {
        setScanError(data.error || "Unable to analyze page code.");
        return;
      }
      const normKey = data.analysis.url;
      setLiveMap((prev) => ({
        ...prev,
        [clean]: data.analysis!,
        [normKey]: data.analysis!,
      }));
      if (
        !results.some((r) => r.url === clean || r.url === normKey) &&
        !customUrls.includes(normKey)
      ) {
        setCustomUrls((prev) => [normKey, ...prev]);
      }
      setExpandedKeys((prev) => ({ ...prev, [normKey]: true, [clean]: true }));
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : "Network error while scanning code."
      );
    } finally {
      setAnalyzingUrl(null);
    }
  };

  const entries = useMemo<UnifiedCodeEntry[]>(() => {
    const list: UnifiedCodeEntry[] = [];
    const seen = new Set<string>();

    for (const u of customUrls) {
      const live = liveMap[u];
      if (!live) continue;
      seen.add(u);
      list.push({
        key: u,
        name: live.title || u.replace(/^https?:\/\//, ""),
        url: live.url,
        statusCode: live.statusCode,
        responseTimeMs: live.responseTimeMs,
        isLive: true,
        codeAnalysis: live.codeAnalysis,
      });
    }

    for (const r of results) {
      seen.add(r.url);
      const live = liveMap[r.url];
      list.push({
        key: r.url,
        name: r.target_name,
        url: r.url,
        statusCode: live ? live.statusCode : r.status_code,
        responseTimeMs: live ? live.responseTimeMs : r.response_time_ms,
        isLive: Boolean(live),
        codeAnalysis: live
          ? live.codeAnalysis
          : r.meta?.codeAnalysis ?? null,
      });
    }

    for (const t of targets) {
      if (seen.has(t.url)) continue;
      const live = liveMap[t.url];
      list.push({
        key: t.url,
        name: t.name,
        url: t.url,
        statusCode: live ? live.statusCode : null,
        responseTimeMs: live ? live.responseTimeMs : null,
        isLive: Boolean(live),
        codeAnalysis: live ? live.codeAnalysis : null,
      });
    }

    if (initialUrl) {
      list.sort((a, b) =>
        a.url === initialUrl ? -1 : b.url === initialUrl ? 1 : 0
      );
    }

    return list;
  }, [customUrls, initialUrl, liveMap, results, targets]);

  const getBugIssues = (ca: CodeAnalysisAudit | null) =>
    (ca?.issues || []).filter((iss) => iss.severity !== "info");

  const analyzedEntries = entries.filter((e) => e.codeAnalysis !== null);
  const cleanCount = analyzedEntries.filter(
    (e) => getBugIssues(e.codeAnalysis).length === 0
  ).length;
  const totalCritical = analyzedEntries.reduce(
    (s, e) =>
      s +
      getBugIssues(e.codeAnalysis).filter((i) => i.severity === "critical")
        .length,
    0
  );
  const totalWarnings = analyzedEntries.reduce(
    (s, e) =>
      s +
      getBugIssues(e.codeAnalysis).filter((i) => i.severity === "warning")
        .length,
    0
  );
  const avgScore =
    analyzedEntries.length > 0
      ? Math.round(
          analyzedEntries.reduce(
            (s, e) => s + (e.codeAnalysis?.score ?? 0),
            0
          ) / analyzedEntries.length
        )
      : null;

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      const ca = entry.codeAnalysis;
      const bugIssues = (ca?.issues || []).filter(
        (iss) => iss.severity !== "info"
      );
      if (statusFilter === "errors" && (!ca || bugIssues.length === 0)) {
        return false;
      }
      if (statusFilter === "clean" && (!ca || bugIssues.length > 0)) {
        return false;
      }

      if (ca && (categoryFilter !== "all" || severityFilter !== "all")) {
        const hasMatch = bugIssues.some((iss) => {
          const catOk =
            categoryFilter === "all" || iss.category === categoryFilter;
          const sevOk =
            severityFilter === "all" || iss.severity === severityFilter;
          return catOk && sevOk;
        });
        if (!hasMatch) return false;
      }

      if (!q) return true;
      const headerMatch =
        entry.name.toLowerCase().includes(q) ||
        entry.url.toLowerCase().includes(q);
      const issueMatch = bugIssues.some(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.brokenCode.toLowerCase().includes(q) ||
          i.reason.toLowerCase().includes(q)
      );
      return headerMatch || issueMatch;
    });
  }, [entries, search, statusFilter, categoryFilter, severityFilter]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const renderIssueCard = (entryKey: string, iss: CodeAnalysisIssue) => (
    <CodeIssueCard
      key={iss.id}
      issue={iss}
      copyKey={`${entryKey}-${iss.id}`}
      copiedId={copiedId}
      onCopy={(id, text) => void handleCopy(id, text)}
    />
  );

  return (
    <div className="space-y-6">
      {/* Header + Live Code Scanner */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Code2 className="h-5 w-5 text-[#7047F5]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Complete Page Code Analysis &amp; Fix Studio
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Inspects HTML markup, inline JavaScript syntax (V8 compiler),
              JSON-LD structured data, inline CSS braces, broken scripts &amp;
              stylesheets, empty/missing images, duplicate IDs, mixed content,
              and dead links—showing exact broken code lines and ready-to-copy
              solutions.
            </p>
          </div>
        </div>

        {/* Live Inspector Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLiveAnalysis(urlInput);
          }}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          {targets.length > 0 && (
            <select
              value={
                targets.some((t) => t.url === urlInput) ? urlInput : "custom"
              }
              onChange={(e) => {
                if (e.target.value !== "custom") {
                  setUrlInput(e.target.value);
                }
              }}
              aria-label="Choose monitored page"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] sm:w-64"
            >
              {targets.map((t) => (
                <option key={t.id} value={t.url}>
                  {t.name}
                </option>
              ))}
              {!targets.some((t) => t.url === urlInput) && (
                <option value="custom">Custom URL</option>
              )}
            </select>
          )}
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://yoursite.com/page"
            required
            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="submit"
            disabled={analyzingUrl !== null || !urlInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#7047F5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B5CF6] disabled:opacity-60 cursor-pointer"
          >
            {analyzingUrl === urlInput.trim() ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Scanning Code...
              </>
            ) : (
              <>
                <Code2 className="h-3.5 w-3.5" />
                Analyze Page Code
              </>
            )}
          </button>
        </form>

        {scanError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-[#EF4444]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[11px] text-[var(--text-secondary)]">
            Pages Analyzed
          </p>
          <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">
            {analyzedEntries.length}
            <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">
              / {entries.length}
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[11px] text-[var(--text-secondary)]">
            Clean Pages (0 Bugs)
          </p>
          <p className="mt-1 text-xl font-bold text-[#10B981]">
            {analyzedEntries.length > 0 ? cleanCount : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[11px] text-[var(--text-secondary)]">
            Critical Code Bugs
          </p>
          <p className="mt-1 text-xl font-bold text-[#EF4444]">
            {analyzedEntries.length > 0 ? totalCritical : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[11px] text-[var(--text-secondary)]">
            Warning Bugs
          </p>
          <p className="mt-1 text-xl font-bold text-[#F59E0B]">
            {analyzedEntries.length > 0 ? totalWarnings : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[11px] text-[var(--text-secondary)]">
            Avg Code Health
          </p>
          <p className="mt-1 text-xl font-bold text-[#7047F5]">
            {avgScore !== null ? `${avgScore}/100` : "Not Tested"}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search page name, error title, or broken code..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] py-2 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "errors" | "clean")
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="errors">Bugs Found Only</option>
            <option value="all">All Pages</option>
            <option value="clean">Clean Only</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as CodeIssueCategory | "all")
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(
                e.target.value as "all" | "critical" | "warning"
              )
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="all">All Bug Severities</option>
            <option value="critical">Critical Bugs</option>
            <option value="warning">Warning Bugs</option>
          </select>
        </div>
      </div>

      {/* Results List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          {statusFilter === "errors" && analyzedEntries.length > 0 ? (
            <>
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#10B981]" />
              <p className="mt-2 text-sm font-semibold text-[#10B981]">
                No code bugs found across {analyzedEntries.length} analyzed page(s)
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Switch filter to &quot;All Pages&quot; if you want to inspect clean page stats, or paste a URL above to test live.
              </p>
            </>
          ) : (
            <>
              <Code2 className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
              <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                No matching code bugs found
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Paste any URL above to run an instant live bug scan, or run a
                full crawl to scan every monitored page.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredEntries.map((entry) => {
            const ca = entry.codeAnalysis;
            const matchingIssues = getBugIssues(ca).filter((iss) => {
              const catOk =
                categoryFilter === "all" || iss.category === categoryFilter;
              const sevOk =
                severityFilter === "all" || iss.severity === severityFilter;
              return catOk && sevOk;
            });

            const defaultExpanded =
              entry.url === initialUrl ||
              entry.isLive ||
              matchingIssues.length > 0;
            const isExpanded =
              expandedKeys[entry.key] !== undefined
                ? expandedKeys[entry.key]
                : defaultExpanded;

            const scoreColor =
              !ca
                ? "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
                : ca.score >= 90
                  ? "bg-[#10B981]/15 text-[#10B981]"
                  : ca.score >= 65
                    ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                    : "bg-[#EF4444]/15 text-[#EF4444]";

            return (
              <div
                key={entry.key}
                className={`rounded-2xl border bg-[var(--bg-surface)] p-5 shadow-2xs ${
                  initialUrl && entry.url === initialUrl
                    ? "border-[#7047F5]/60 ring-1 ring-[#7047F5]/20"
                    : "border-[var(--border-subtle)]"
                }`}
              >
                {/* Page Header */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {entry.name}
                      </p>
                      {entry.isLive && (
                        <span className="rounded-full bg-[#7047F5]/15 px-2 py-0.5 text-[10px] font-semibold text-[#7047F5]">
                          Live Scan
                        </span>
                      )}
                      {entry.statusCode !== null && (
                        <span className="rounded bg-[var(--bg-surface-secondary)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                          HTTP {entry.statusCode}
                          {entry.responseTimeMs !== null
                            ? ` • ${entry.responseTimeMs}ms`
                            : ""}
                        </span>
                      )}
                    </div>
                    <a
                      href={entry.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 break-all text-xs text-[#7047F5] hover:underline"
                    >
                      {entry.url}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${scoreColor}`}
                    >
                      {ca ? `Code Score: ${ca.score}/100` : "Not Scanned Yet"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void runLiveAnalysis(entry.url)}
                      disabled={analyzingUrl !== null}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#7047F5]/50 cursor-pointer"
                    >
                      {analyzingUrl === entry.url ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7047F5]" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 text-[#7047F5]" />
                      )}
                      {ca ? "Re-Analyze" : "Scan Code"}
                    </button>
                    {ca && ca.totalIssues > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedKeys((prev) => ({
                            ...prev,
                            [entry.key]: !isExpanded,
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {isExpanded ? (
                          <>
                            Hide <ChevronUp className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            Show ({matchingIssues.length}){" "}
                            <ChevronDown className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Stats Strip */}
                {ca && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-secondary)]">
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      Lines: <strong className="text-[var(--text-primary)]">{ca.stats.htmlLines}</strong>
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      HTML:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {Math.round((ca.stats.htmlBytes / 1024) * 10) / 10} KB
                      </strong>
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      Scripts:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {ca.stats.scriptTags}
                      </strong>
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      Stylesheets/CSS:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {ca.stats.stylesheetLinks + ca.stats.styleTags}
                      </strong>
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      Images:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {ca.stats.imageTags}
                      </strong>
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      Links:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {ca.stats.anchorTags}
                      </strong>
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-secondary)] px-2 py-0.5">
                      Duplicate IDs:{" "}
                      <strong
                        className={
                          ca.stats.duplicateIds > 0
                            ? "text-[#F59E0B]"
                            : "text-[var(--text-primary)]"
                        }
                      >
                        {ca.stats.duplicateIds}
                      </strong>
                    </span>
                  </div>
                )}

                {/* Body */}
                {!ca ? (
                  <p className="mt-3 text-xs text-[var(--text-secondary)]">
                    Click <strong>Scan Code</strong> above (or run a full crawl)
                    to generate complete HTML, JS, CSS, and broken-asset
                    diagnostics for this page.
                  </p>
                ) : ca.totalIssues === 0 ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981]">
                    <CheckCircle2 className="h-4 w-4" />
                    Clean code: no JavaScript syntax, CSS, broken asset, or
                    HTML structure errors detected.
                  </p>
                ) : (
                  isExpanded && (
                    <div className="mt-4 space-y-3">
                      {matchingIssues.map((iss) =>
                        renderIssueCard(entry.key, iss)
                      )}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
