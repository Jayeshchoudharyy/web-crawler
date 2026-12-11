"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Gauge,
  KeyRound,
  Loader2,
  Monitor,
  Smartphone,
  Sparkles,
} from "lucide-react";
import type { PageSpeedReport } from "@/app/api/pagespeed/route";
import type { CrawlTarget } from "@/types/crawler";

interface PageInsightsSectionProps {
  targets: CrawlTarget[];
  initialUrl?: string | null;
}

function getScoreTone(score: number | null) {
  if (score === null) {
    return {
      stroke: "#94A3B8",
      text: "text-[var(--text-secondary)]",
      bg: "bg-[var(--bg-surface-secondary)]",
      label: "N/A",
    };
  }
  if (score >= 90) {
    return {
      stroke: "#10B981",
      text: "text-[#10B981]",
      bg: "bg-[#10B981]/10",
      label: "Good",
    };
  }
  if (score >= 50) {
    return {
      stroke: "#F59E0B",
      text: "text-[#F59E0B]",
      bg: "bg-[#F59E0B]/10",
      label: "Needs Improvement",
    };
  }
  return {
    stroke: "#EF4444",
    text: "text-[#EF4444]",
    bg: "bg-[#EF4444]/10",
    label: "Poor",
  };
}

function ScoreGauge({
  label,
  score,
  size = "sm",
}: {
  label: string;
  score: number | null;
  size?: "sm" | "lg";
}) {
  const tone = getScoreTone(score);
  const dim = size === "lg" ? 112 : 68;
  const r = size === "lg" ? 46 : 27;
  const strokeWidth = size === "lg" ? 8 : 5;
  const circumference = 2 * Math.PI * r;
  const pct = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={`relative flex items-center justify-center rounded-full ${tone.bg}`}
        style={{ width: dim, height: dim }}
      >
        <svg
          width={dim}
          height={dim}
          viewBox={`0 0 ${dim} ${dim}`}
          className="-rotate-90"
        >
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-[var(--border-subtle)] opacity-45"
          />
          {score !== null && (
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={r}
              fill="none"
              stroke={tone.stroke}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700"
            />
          )}
        </svg>
        <span
          className={`absolute font-bold tabular-nums ${tone.text} ${
            size === "lg" ? "text-3xl" : "text-base"
          }`}
        >
          {score !== null ? score : "—"}
        </span>
      </div>
      <span
        className={`text-center font-semibold text-[var(--text-primary)] ${
          size === "lg" ? "text-sm" : "text-xs"
        }`}
      >
        {label}
      </span>
    </div>
  );
}

function MetricStatusIcon({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="h-2.5 w-2.5 rounded-full bg-[#94A3B8]" />;
  }
  if (score >= 0.9) {
    return <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />;
  }
  if (score >= 0.5) {
    return <span className="h-2.5 w-2.5 bg-[#F59E0B] inline-block" />;
  }
  return (
    <span
      className="inline-block h-0 w-0 border-x-[5px] border-b-[9px] border-x-transparent border-b-[#EF4444]"
      aria-label="Poor"
    />
  );
}

export function PageInsightsSection({
  targets,
  initialUrl,
}: PageInsightsSectionProps) {
  const defaultUrl = initialUrl || targets[0]?.url || "";
  const [urlInput, setUrlInput] = useState(defaultUrl);
  const [strategy, setStrategy] = useState<"mobile" | "desktop">("mobile");
  const [apiKeyInput, setApiKeyInput] = useState(() => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem("webqa_psi_api_key") || "";
  });
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, PageSpeedReport>>({});
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | "performance" | "accessibility" | "best-practices" | "seo"
  >("all");
  const [showFilmstrip, setShowFilmstrip] = useState(false);

  const runAnalysis = async (
    targetUrl: string,
    targetStrategy: "mobile" | "desktop",
    forceRefresh = false
  ) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setError("Enter or select a webpage URL to inspect.");
      return;
    }

    const cacheKey = `${targetStrategy}:${trimmed}`;
    if (!forceRefresh && cache[cacheKey]) {
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/pagespeed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: trimmed,
          strategy: targetStrategy,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "PageSpeed Insights request failed");
      }
      setCache((prev) => ({
        ...prev,
        [cacheKey]: data as PageSpeedReport,
      }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to analyze webpage"
      );
    } finally {
      setLoading(false);
    }
  };

  const activeKey = `${strategy}:${urlInput.trim()}`;
  const report = cache[activeKey] || null;

  const filteredOpportunities = (report?.opportunities || []).filter((o) =>
    categoryFilter === "all" ? true : o.category === categoryFilter
  );

  return (
    <div className="min-w-0 space-y-6">
      {/* Control Card */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[#7047F5]/[0.06] via-[var(--bg-surface)] to-[#10B981]/[0.04] p-4 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#7047F5]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Google PageSpeed Insights
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Run real Google Lighthouse audits (Performance, Accessibility,
              Best Practices, SEO, Core Web Vitals, device screenshot, and
              diagnostics) for Mobile &amp; Desktop.
            </p>
          </div>

          <div className="inline-flex shrink-0 self-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setStrategy("mobile");
                if (urlInput.trim() && !cache[`mobile:${urlInput.trim()}`]) {
                  void runAnalysis(urlInput, "mobile");
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                strategy === "mobile"
                  ? "bg-[#7047F5] text-white shadow-2xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Mobile
            </button>
            <button
              type="button"
              onClick={() => {
                setStrategy("desktop");
                if (urlInput.trim() && !cache[`desktop:${urlInput.trim()}`]) {
                  void runAnalysis(urlInput, "desktop");
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                strategy === "desktop"
                  ? "bg-[#7047F5] text-white shadow-2xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" /> Desktop
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAnalysis(urlInput, strategy, true);
          }}
          className="mt-4 grid grid-cols-1 gap-2.5 lg:grid-cols-12"
        >
          {targets.length > 0 && (
            <select
              value={
                targets.some((t) => t.url === urlInput) ? urlInput : "__custom"
              }
              onChange={(e) => {
                if (e.target.value !== "__custom") {
                  setUrlInput(e.target.value);
                }
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs text-[var(--text-primary)] lg:col-span-4"
            >
              <option value="__custom">Custom URL below...</option>
              {targets.map((t) => (
                <option key={t.id} value={t.url}>
                  {t.name} ({t.url})
                </option>
              ))}
            </select>
          )}
          <input
            required
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://yoursite.com/"
            className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:border-[#7047F5] focus:outline-none ${
              targets.length > 0 ? "lg:col-span-6" : "lg:col-span-10"
            }`}
          />
          <button
            type="submit"
            disabled={loading || !urlInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#7047F5] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#8B5CF6] disabled:opacity-50 lg:col-span-2 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <Gauge className="h-3.5 w-3.5" />
                Analyze Page
              </>
            )}
          </button>
        </form>

        {urlInput.trim() && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Switching between <strong>Mobile</strong> and{" "}
                <strong>Desktop</strong> keeps cached results per device.
              </span>
              <button
                type="button"
                onClick={() => setShowKeyBox(!showKeyBox)}
                className="inline-flex items-center gap-1 font-semibold text-[#7047F5] hover:underline cursor-pointer"
              >
                <KeyRound className="h-3 w-3" />
                {apiKeyInput
                  ? "Google API Key Saved"
                  : "Optional Google API Key"}
              </button>
            </div>
            <a
              href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(
                urlInput.trim()
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#7047F5] hover:underline"
            >
              Open in Google PageSpeed Web <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        {showKeyBox && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => {
                setApiKeyInput(e.target.value);
                localStorage.setItem("webqa_psi_api_key", e.target.value);
              }}
              placeholder="Paste free Google PageSpeed API Key (optional — for Lighthouse screenshots & CrUX)"
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            />
            {apiKeyInput && (
              <button
                type="button"
                onClick={() => {
                  setApiKeyInput("");
                  localStorage.removeItem("webqa_psi_api_key");
                }}
                className="rounded-lg border border-[#EF4444]/30 px-2.5 py-1.5 text-[11px] font-semibold text-[#EF4444] cursor-pointer"
              >
                Clear Key
              </button>
            )}
          </div>
        )}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="rounded-2xl border border-[#7047F5]/30 bg-[var(--bg-surface)] p-8 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#7047F5]" />
          <p className="mt-3 text-sm font-bold text-[var(--text-primary)]">
            Running Google Lighthouse ({strategy.toUpperCase()}) Audit...
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Testing real rendering, Core Web Vitals, Accessibility, Best
            Practices, and SEO for <code>{urlInput}</code> (typically takes
            10–25 seconds).
          </p>
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div className="rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/5 p-5 text-xs text-[#EF4444]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">PageSpeed Insights Error</p>
              <p className="mt-1">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && !report && (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <Gauge className="mx-auto h-9 w-9 text-[#7047F5] opacity-70" />
          <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
            Ready to inspect any webpage
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Select a monitored URL or paste any link above and click{" "}
            <strong>Analyze Page</strong> to view Google Lighthouse scores,
            Core Web Vitals, device screenshot, and diagnostics.
          </p>
        </div>
      )}

      {/* Report View */}
      {!loading && report && (
        <div className="space-y-6">
          {/* 4 Category Score Rings */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <ScoreGauge label="Performance" score={report.scores.performance} />
              <ScoreGauge
                label="Accessibility"
                score={report.scores.accessibility}
              />
              <ScoreGauge
                label="Best Practices"
                score={report.scores.bestPractices}
              />
              <ScoreGauge label="SEO" score={report.scores.seo} />
            </div>

            {/* Hero Performance Ring + Real Device Screenshot */}
            <div className="mt-6 grid grid-cols-1 items-center gap-6 border-t border-[var(--border-subtle)] pt-6 lg:grid-cols-2">
              <div className="flex flex-col items-center text-center">
                <ScoreGauge
                  label="Performance"
                  score={report.scores.performance}
                  size="lg"
                />
                <p className="mt-2 max-w-sm text-[11px] text-[var(--text-secondary)]">
                  Values are measured by Google Lighthouse ({report.strategy}{" "}
                  emulation) for{" "}
                  <a
                    href={report.finalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-[#7047F5] hover:underline"
                  >
                    {report.finalUrl}
                  </a>
                  .
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0 w-0 border-x-[4px] border-b-[8px] border-x-transparent border-b-[#EF4444]" />
                    0–49
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 bg-[#F59E0B] inline-block" />
                    50–89
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                    90–100
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-center">
                {report.screenshot ? (
                  <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-black/5 p-2 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={report.screenshot}
                      alt={`Rendered ${report.strategy} preview of ${report.finalUrl}`}
                      className={`rounded-lg object-contain ${
                        report.strategy === "mobile"
                          ? "max-h-64 w-auto"
                          : "max-h-60 w-full max-w-md"
                      }`}
                    />
                  </div>
                ) : report.pageSpecs ? (
                  <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-4 text-xs">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="font-bold text-[var(--text-primary)]">
                        Live Page Diagnostics Snapshot
                      </span>
                      <span className="rounded-full bg-[#7047F5]/15 px-2 py-0.5 text-[10px] font-semibold text-[#7047F5]">
                        Built-In Engine
                      </span>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2">
                        <span className="text-[var(--text-secondary)]">
                          HTTP Status
                        </span>
                        <p className="font-mono font-bold text-[#10B981]">
                          {report.pageSpecs.httpStatus}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2">
                        <span className="text-[var(--text-secondary)]">
                          HTML Size
                        </span>
                        <p className="font-mono font-bold text-[var(--text-primary)]">
                          {report.pageSpecs.htmlSizeKb} KB
                        </p>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2">
                        <span className="text-[var(--text-secondary)]">
                          DOM Nodes
                        </span>
                        <p className="font-mono font-bold text-[var(--text-primary)]">
                          {report.pageSpecs.domNodes.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2">
                        <span className="text-[var(--text-secondary)]">
                          Assets (JS/CSS/Img)
                        </span>
                        <p className="font-mono font-bold text-[var(--text-primary)]">
                          {report.pageSpecs.scriptsCount} /{" "}
                          {report.pageSpecs.stylesheetsCount} /{" "}
                          {report.pageSpecs.imagesCount}
                        </p>
                      </div>
                    </div>
                    {report.sourceNote && (
                      <p className="mt-2.5 text-[11px] text-[var(--text-secondary)]">
                        {report.sourceNote}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-8 py-12 text-xs text-[var(--text-secondary)]">
                    No screenshot returned
                  </div>
                )}

                {report.thumbnails.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowFilmstrip(!showFilmstrip)}
                    className="mt-2.5 text-[11px] font-semibold text-[#7047F5] hover:underline cursor-pointer"
                  >
                    {showFilmstrip
                      ? "Hide load filmstrip"
                      : `View load filmstrip (${report.thumbnails.length} frames)`}
                  </button>
                )}
              </div>
            </div>

            {showFilmstrip && report.thumbnails.length > 0 && (
              <div className="mt-4 grid grid-cols-4 gap-2 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-8">
                {report.thumbnails.map((thumb, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-1.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumb.data}
                      alt={`Frame at ${thumb.timing}ms`}
                      className="h-20 w-auto rounded object-contain"
                    />
                    <span className="mt-1 font-mono text-[10px] text-[var(--text-secondary)]">
                      {(thumb.timing / 1000).toFixed(1)}s
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Core Web Vitals & Lab Metrics */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Core Web Vitals &amp; Lab Metrics
            </h3>
            <div className="mt-3 grid grid-cols-1 divide-y divide-[var(--border-subtle)] sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
              {report.metrics.map((m) => {
                const scorePct =
                  m.score !== null ? Math.round(m.score * 100) : null;
                const tone = getScoreTone(scorePct);
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between border-b border-[var(--border-subtle)] py-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <MetricStatusIcon score={m.score} />
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {m.title}
                      </span>
                    </div>
                    <span
                      className={`text-lg font-bold tabular-nums ${tone.text}`}
                    >
                      {m.displayValue}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Real-User CrUX Field Data (when Google has origin/URL data) */}
          {report.fieldData.metrics.length > 0 && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Real-User Experience (Chrome UX Report — Last 28 Days)
                </h3>
                {report.fieldData.overallCategory && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      report.fieldData.overallCategory === "FAST"
                        ? "bg-[#10B981]/15 text-[#10B981]"
                        : report.fieldData.overallCategory === "AVERAGE"
                          ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                          : "bg-[#EF4444]/15 text-[#EF4444]"
                    }`}
                  >
                    Overall: {report.fieldData.overallCategory}
                  </span>
                )}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {report.fieldData.metrics.map((fm) => (
                  <div
                    key={fm.label}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-3 text-xs"
                  >
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {fm.label}
                    </p>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-base font-bold tabular-nums text-[var(--text-primary)]">
                        {fm.percentile}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          fm.category === "FAST"
                            ? "text-[#10B981]"
                            : fm.category === "AVERAGE"
                              ? "text-[#F59E0B]"
                              : "text-[#EF4444]"
                        }`}
                      >
                        {fm.category}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Diagnostics & Opportunities */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Diagnostics &amp; Optimization Opportunities (
                  {filteredOpportunities.length})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {report.passedAuditsCount} Lighthouse audits passed
                  cleanly.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    "all",
                    "performance",
                    "accessibility",
                    "best-practices",
                    "seo",
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-lg px-2.5 py-1 font-semibold capitalize transition cursor-pointer ${
                      categoryFilter === cat
                        ? "bg-[#7047F5] text-white"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {filteredOpportunities.length === 0 ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/5 p-4 text-xs text-[#10B981]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                No issues detected in this category!
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {filteredOpportunities.map((item) => {
                  const isRed = (item.score ?? 1) < 0.5;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border border-l-4 p-3.5 text-xs ${
                        isRed
                          ? "border-[#EF4444]/30 border-l-[#EF4444] bg-[#EF4444]/5"
                          : "border-[#F59E0B]/30 border-l-[#F59E0B] bg-[#F59E0B]/5"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[var(--text-primary)]">
                            {item.title}
                          </span>
                          <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                            {item.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {item.displayValue && (
                            <span
                              className={`font-semibold ${
                                isRed ? "text-[#EF4444]" : "text-[#F59E0B]"
                              }`}
                            >
                              {item.displayValue}
                            </span>
                          )}
                          {item.savingsMs && item.savingsMs > 0 && (
                            <span className="rounded-full bg-[#7047F5]/15 px-2 py-0.5 text-[10px] font-semibold text-[#7047F5]">
                              Est. savings: {(item.savingsMs / 1000).toFixed(2)}s
                            </span>
                          )}
                        </div>
                      </div>
                      {item.description && (
                        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {item.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
