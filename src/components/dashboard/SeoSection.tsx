"use client";

import { AlertTriangle, CheckCircle2, Info, SearchCheck } from "lucide-react";
import type { CrawlResultRecord } from "@/types/crawler";

interface SeoSectionProps {
  results: CrawlResultRecord[];
}

export function SeoSection({ results }: SeoSectionProps) {
  const avgSeoScore =
    results.length > 0
      ? Math.round(
          results.reduce((s, r) => s + (r.meta.seoScore ?? 0), 0) /
            results.length
        )
      : null;

  const totalSeoIssues = results.reduce(
    (s, r) => s + (r.meta.seoIssues?.length ?? 0),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Technical SEO Monitoring
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Checks page title, meta description, H1 hierarchy, canonical tag,
            image alt attributes, robots meta, Open Graph, Twitter Card tags,
            and broken internal/external links.
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#8B5CF6]">
            <Info className="h-3.5 w-3.5" />
            Note: SEO Check Score is an internal technical checklist (0–100) and
            is not a Google search ranking score.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-4 py-2 text-center">
            <p className="text-[11px] text-[var(--text-secondary)]">
              Avg Checklist Score
            </p>
            <p className="text-xl font-bold text-[#7047F5]">
              {avgSeoScore !== null ? `${avgSeoScore}/100` : "Not Tested"}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-4 py-2 text-center">
            <p className="text-[11px] text-[var(--text-secondary)]">
              Checks Flagged
            </p>
            <p className="text-xl font-bold text-[#F59E0B]">
              {results.length > 0 ? totalSeoIssues : "—"}
            </p>
          </div>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <SearchCheck className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            No SEO audit data yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Run a crawl to inspect metadata, headings, canonicals, and broken
            links across all URLs.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {results.map((r, idx) => {
            const issues = r.meta.seoIssues || [];
            return (
              <div
                key={`${r.target_id}-${idx}`}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs"
              >
                <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {r.target_name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {r.url}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`rounded-full px-3 py-1 font-semibold ${
                        r.meta.seoScore >= 85
                          ? "bg-[#10B981]/15 text-[#10B981]"
                          : r.meta.seoScore >= 65
                            ? "bg-[#F59E0B]/15 text-[#F59E0B]"
                            : "bg-[#EF4444]/15 text-[#EF4444]"
                      }`}
                    >
                      Checklist Score: {r.meta.seoScore}/100
                    </span>
                  </div>
                </div>

                {/* Metadata quick matrix */}
                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                  <div className="rounded-lg bg-[var(--bg-surface-secondary)] p-2">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      Title
                    </span>
                    <p className="truncate font-medium text-[var(--text-primary)]">
                      {r.meta.title || "Missing"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-secondary)] p-2">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      Meta Description
                    </span>
                    <p className="font-medium text-[var(--text-primary)]">
                      {r.meta.hasDescription ? "Present" : "Missing"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-secondary)] p-2">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      H1 Tags
                    </span>
                    <p className="font-medium text-[var(--text-primary)]">
                      {r.meta.h1Count} detected
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-secondary)] p-2">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      Canonical URL
                    </span>
                    <p className="truncate font-medium text-[var(--text-primary)]">
                      {r.meta.canonicalUrl ? "Present" : "Missing"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-secondary)] p-2">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      Missing Image Alt
                    </span>
                    <p className="font-medium text-[var(--text-primary)]">
                      {r.meta.missingAltCount} image(s)
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-secondary)] p-2">
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      Social (OG / Twitter)
                    </span>
                    <p className="font-medium text-[var(--text-primary)]">
                      {r.meta.hasOgTags ? "OG ✓" : "OG ✗"} •{" "}
                      {r.meta.hasTwitterTags ? "TW ✓" : "TW ✗"}
                    </p>
                  </div>
                </div>

                {issues.length === 0 ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    All automated on-page SEO checks passed.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {issues.map((issue, iIdx) => (
                      <div
                        key={iIdx}
                        className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              issue.severity === "critical"
                                ? "text-[#EF4444]"
                                : issue.severity === "warning"
                                  ? "text-[#F59E0B]"
                                  : "text-[#3B82F6]"
                            }`}
                          />
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">
                              [{issue.severity.toUpperCase()}] {issue.check}
                            </p>
                            <p className="text-[var(--text-secondary)]">
                              {issue.message}
                            </p>
                          </div>
                        </div>
                        <p className="shrink-0 text-[11px] font-medium text-[#8B5CF6] sm:max-w-xs sm:text-right">
                          Fix: {issue.fix}
                        </p>
                      </div>
                    ))}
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
