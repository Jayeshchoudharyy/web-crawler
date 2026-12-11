import { NextResponse } from "next/server";

export const maxDuration = 60;

export interface PageSpeedMetric {
  id: string;
  title: string;
  displayValue: string;
  score: number | null;
  numericValue: number | null;
}

export interface PageSpeedOpportunity {
  id: string;
  title: string;
  description: string;
  displayValue: string | null;
  score: number | null;
  savingsMs: number | null;
  category: "performance" | "accessibility" | "best-practices" | "seo";
}

export interface PageSpeedFieldMetric {
  label: string;
  percentile: string;
  category: string;
}

export interface PageSpeedReport {
  requestedUrl: string;
  finalUrl: string;
  strategy: "mobile" | "desktop";
  fetchTime: string;
  scores: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
  };
  metrics: PageSpeedMetric[];
  screenshot: string | null;
  thumbnails: Array<{ timing: number; data: string }>;
  fieldData: {
    overallCategory: string | null;
    metrics: PageSpeedFieldMetric[];
  };
  opportunities: PageSpeedOpportunity[];
  passedAuditsCount: number;
}

interface RawAudit {
  id?: string;
  title?: string;
  description?: string;
  displayValue?: string;
  score?: number | null;
  scoreDisplayMode?: string;
  numericValue?: number;
  details?: {
    data?: string;
    overallSavingsMs?: number;
    items?: Array<{ timing?: number; data?: string }>;
  };
}

interface RawCategory {
  score?: number | null;
  auditRefs?: Array<{ id?: string; weight?: number }>;
}

function toPctScore(score?: number | null): number | null {
  if (typeof score !== "number" || Number.isNaN(score)) return null;
  return Math.round(score * 100);
}

function cleanDescription(desc?: string): string {
  if (!desc) return "";
  return desc.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      url?: string;
      strategy?: "mobile" | "desktop";
    };

    const rawUrl = body.url?.trim() || "";
    const strategy: "mobile" | "desktop" =
      body.strategy === "desktop" ? "desktop" : "mobile";

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
    } catch {
      return NextResponse.json(
        { error: "Please enter a valid http:// or https:// URL." },
        { status: 400 }
      );
    }

    const endpoint = new URL(
      "https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed"
    );
    endpoint.searchParams.set("url", parsedUrl.toString());
    endpoint.searchParams.set("strategy", strategy);
    endpoint.searchParams.append("category", "performance");
    endpoint.searchParams.append("category", "accessibility");
    endpoint.searchParams.append("category", "best-practices");
    endpoint.searchParams.append("category", "seo");

    const apiKey = process.env.PAGESPEED_API_KEY?.trim();
    if (apiKey) {
      endpoint.searchParams.set("key", apiKey);
    }

    const res = await fetch(endpoint.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(55000),
      headers: { Accept: "application/json" },
    });

    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const apiMsg =
        data?.error?.message ||
        `Google PageSpeed Insights returned HTTP ${res.status}`;
      const isQuota = res.status === 429;
      return NextResponse.json(
        {
          error: isQuota
            ? "Google PageSpeed anonymous quota limit reached (HTTP 429). Add a free PAGESPEED_API_KEY in environment variables or retry shortly."
            : apiMsg,
          quotaExceeded: isQuota,
        },
        { status: res.status }
      );
    }

    const lhr = data?.lighthouseResult;
    if (!lhr) {
      return NextResponse.json(
        { error: "Incomplete response received from Google PageSpeed Insights." },
        { status: 502 }
      );
    }

    const categories = (lhr.categories || {}) as Record<string, RawCategory>;
    const audits = (lhr.audits || {}) as Record<string, RawAudit>;

    const scores = {
      performance: toPctScore(categories.performance?.score),
      accessibility: toPctScore(categories.accessibility?.score),
      bestPractices: toPctScore(categories["best-practices"]?.score),
      seo: toPctScore(categories.seo?.score),
    };

    const metricOrder: Array<[string, string]> = [
      ["first-contentful-paint", "First Contentful Paint (FCP)"],
      ["largest-contentful-paint", "Largest Contentful Paint (LCP)"],
      ["total-blocking-time", "Total Blocking Time (TBT)"],
      ["cumulative-layout-shift", "Cumulative Layout Shift (CLS)"],
      ["speed-index", "Speed Index"],
      ["server-response-time", "Time to First Byte (TTFB)"],
    ];

    const metrics: PageSpeedMetric[] = metricOrder.map(([id, fallbackTitle]) => {
      const a = audits[id];
      return {
        id,
        title: a?.title || fallbackTitle,
        displayValue: a?.displayValue || "—",
        score: typeof a?.score === "number" ? a.score : null,
        numericValue:
          typeof a?.numericValue === "number" ? a.numericValue : null,
      };
    });

    const screenshot = audits["final-screenshot"]?.details?.data || null;
    const rawThumbs = audits["screenshot-thumbnails"]?.details?.items || [];
    const thumbnails = rawThumbs
      .filter((t) => typeof t.timing === "number" && typeof t.data === "string")
      .slice(0, 8)
      .map((t) => ({ timing: t.timing as number, data: t.data as string }));

    const auditCategoryMap = new Map<
      string,
      PageSpeedOpportunity["category"]
    >();
    const catKeys: Array<PageSpeedOpportunity["category"]> = [
      "performance",
      "accessibility",
      "best-practices",
      "seo",
    ];
    for (const catKey of catKeys) {
      for (const ref of categories[catKey]?.auditRefs || []) {
        if (ref.id && !auditCategoryMap.has(ref.id)) {
          auditCategoryMap.set(ref.id, catKey);
        }
      }
    }

    const metricIds = new Set(metricOrder.map(([id]) => id));
    const opportunities: PageSpeedOpportunity[] = [];
    let passedAuditsCount = 0;

    for (const [id, audit] of Object.entries(audits)) {
      if (
        metricIds.has(id) ||
        id === "final-screenshot" ||
        id === "screenshot-thumbnails"
      ) {
        continue;
      }
      if (
        audit.scoreDisplayMode === "notApplicable" ||
        audit.scoreDisplayMode === "informative" ||
        audit.scoreDisplayMode === "manual"
      ) {
        continue;
      }
      if (typeof audit.score === "number") {
        if (audit.score >= 0.9) {
          passedAuditsCount++;
          continue;
        }
        opportunities.push({
          id,
          title: audit.title || id,
          description: cleanDescription(audit.description),
          displayValue: audit.displayValue || null,
          score: audit.score,
          savingsMs:
            typeof audit.details?.overallSavingsMs === "number"
              ? Math.round(audit.details.overallSavingsMs)
              : null,
          category: auditCategoryMap.get(id) || "performance",
        });
      }
    }

    opportunities.sort((a, b) => {
      const savDiff = (b.savingsMs ?? 0) - (a.savingsMs ?? 0);
      if (savDiff !== 0) return savDiff;
      return (a.score ?? 1) - (b.score ?? 1);
    });

    const crux = data?.loadingExperience;
    const cruxMetrics = crux?.metrics || {};
    const fieldDefs: Array<[string, string, (val: number) => string]> = [
      [
        "LARGEST_CONTENTFUL_PAINT_MS",
        "Largest Contentful Paint (LCP)",
        (v) => `${(v / 1000).toFixed(1)} s`,
      ],
      [
        "INTERACTION_TO_NEXT_PAINT",
        "Interaction to Next Paint (INP)",
        (v) => `${v} ms`,
      ],
      [
        "CUMULATIVE_LAYOUT_SHIFT_SCORE",
        "Cumulative Layout Shift (CLS)",
        (v) => (v / 100).toFixed(2),
      ],
      [
        "FIRST_CONTENTFUL_PAINT_MS",
        "First Contentful Paint (FCP)",
        (v) => `${(v / 1000).toFixed(1)} s`,
      ],
      [
        "EXPERIMENTAL_TIME_TO_FIRST_BYTE",
        "Time to First Byte (TTFB)",
        (v) => `${(v / 1000).toFixed(1)} s`,
      ],
    ];

    const fieldMetrics: PageSpeedFieldMetric[] = [];
    for (const [key, label, fmt] of fieldDefs) {
      const m = cruxMetrics[key];
      if (m && typeof m.percentile === "number") {
        fieldMetrics.push({
          label,
          percentile: fmt(m.percentile),
          category: m.category || "NONE",
        });
      }
    }

    const report: PageSpeedReport = {
      requestedUrl: lhr.requestedUrl || parsedUrl.toString(),
      finalUrl: lhr.finalUrl || parsedUrl.toString(),
      strategy,
      fetchTime: lhr.fetchTime || new Date().toISOString(),
      scores,
      metrics,
      screenshot,
      thumbnails,
      fieldData: {
        overallCategory: crux?.overall_category || null,
        metrics: fieldMetrics,
      },
      opportunities: opportunities.slice(0, 30),
      passedAuditsCount,
    };

    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.message.includes("aborted"));
    return NextResponse.json(
      {
        error: isTimeout
          ? "Google PageSpeed Insights timed out (55s). Try running again."
          : err instanceof Error
            ? err.message
            : "Failed to run PageSpeed Insights",
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
