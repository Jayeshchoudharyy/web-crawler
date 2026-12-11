import * as cheerio from "cheerio";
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

export interface PageSpeedPageSpecs {
  httpStatus: number;
  ttfbMs: number;
  htmlSizeKb: number;
  compression: string | null;
  cacheControl: string | null;
  domNodes: number;
  scriptsCount: number;
  stylesheetsCount: number;
  imagesCount: number;
  title: string | null;
}

export interface PageSpeedReport {
  requestedUrl: string;
  finalUrl: string;
  strategy: "mobile" | "desktop";
  source: "google_lighthouse" | "self_audit";
  sourceNote?: string;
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
  pageSpecs?: PageSpeedPageSpecs;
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

async function runSelfHostedPageInsights(
  targetUrl: string,
  strategy: "mobile" | "desktop",
  fallbackReason?: string
): Promise<PageSpeedReport> {
  const ua =
    strategy === "mobile"
      ? "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 WebQAPageInsights/1.0"
      : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 WebQAPageInsights/1.0";

  const startMs = Date.now();
  const res = await fetch(targetUrl, {
    method: "GET",
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
    headers: {
      "User-Agent": ua,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Encoding": "gzip, deflate, br",
    },
  });
  const ttfbMs = Date.now() - startMs;

  const finalUrl = res.url || targetUrl;
  const parsedFinal = new URL(finalUrl);
  const html = await res.text();
  const htmlBytes = Buffer.byteLength(html, "utf8");
  const htmlSizeKb = Number((htmlBytes / 1024).toFixed(1));
  const parseDoneMs = Date.now() - startMs;

  const compression = res.headers.get("content-encoding");
  const cacheControl = res.headers.get("cache-control");
  const hsts = res.headers.get("strict-transport-security");
  const xContentType = res.headers.get("x-content-type-options");
  const csp = res.headers.get("content-security-policy");
  const xFrame = res.headers.get("x-frame-options");

  const $ = cheerio.load(html);
  const domNodes = $("*").length;

  // --- Performance Signals ---
  const headScripts = $("head script[src]").toArray();
  const blockingScripts = headScripts.filter(
    (s) => $(s).attr("async") === undefined && $(s).attr("defer") === undefined && ($(s).attr("type") || "").toLowerCase() !== "module"
  );
  const allScripts = $("script[src]").toArray();
  const stylesheets = $('link[rel="stylesheet"][href]').toArray();
  const images = $("img").toArray();
  const unsizedImages = images.filter(
    (img) => !$(img).attr("width")?.trim() || !$(img).attr("height")?.trim()
  );
  const nonLazyImages = images.filter(
    (img, idx) =>
      idx >= 2 && ($(img).attr("loading") || "").toLowerCase() !== "lazy"
  );
  const legacyFormatImages = images.filter((img) => {
    const src = ($(img).attr("src") || "").toLowerCase();
    return /\.(png|jpe?g|bmp)(\?|$)/i.test(src);
  });

  const perfPenalty =
    (res.status >= 400 ? 45 : 0) +
    (ttfbMs > 1800 ? 25 : ttfbMs > 800 ? 12 : ttfbMs > 400 ? 5 : 0) +
    Math.min(20, blockingScripts.length * 4) +
    Math.min(12, Math.max(0, stylesheets.length - 2) * 3) +
    (htmlSizeKb > 300 ? 12 : htmlSizeKb > 150 ? 6 : 0) +
    (domNodes > 2000 ? 12 : domNodes > 1200 ? 6 : 0) +
    Math.min(10, unsizedImages.length * 2) +
    (!compression && htmlSizeKb > 15 ? 8 : 0);

  const performanceScore = Math.max(15, Math.min(100, 100 - perfPenalty));

  // Estimated Web Vitals derived from live server timing, blocking assets, and layout attributes
  const estFcpMs =
    ttfbMs + blockingScripts.length * 140 + stylesheets.length * 90 + 180;
  const estLcpMs =
    estFcpMs + (images.length > 0 ? 450 : 120) + (htmlSizeKb > 120 ? 350 : 80);
  const estTbtMs = Math.max(
    0,
    Math.max(0, allScripts.length - 4) * 35 + (domNodes > 1400 ? 120 : 0)
  );
  const estCls = Number(
    Math.min(0.45, unsizedImages.length * 0.03).toFixed(2)
  );
  const estSiMs = Math.round((estFcpMs + estLcpMs) / 2);

  const scoreRatio = (goodMax: number, poorMin: number, val: number) =>
    val <= goodMax ? 0.95 : val <= poorMin ? 0.65 : 0.25;

  const metrics: PageSpeedMetric[] = [
    {
      id: "first-contentful-paint",
      title: "Estimated First Contentful Paint (FCP)",
      displayValue: `${(estFcpMs / 1000).toFixed(1)} s`,
      score: scoreRatio(1800, 3000, estFcpMs),
      numericValue: estFcpMs,
    },
    {
      id: "largest-contentful-paint",
      title: "Estimated Largest Contentful Paint (LCP)",
      displayValue: `${(estLcpMs / 1000).toFixed(1)} s`,
      score: scoreRatio(2500, 4000, estLcpMs),
      numericValue: estLcpMs,
    },
    {
      id: "total-blocking-time",
      title: "Script Blocking Risk (Est. TBT)",
      displayValue: `${estTbtMs} ms`,
      score: scoreRatio(200, 600, estTbtMs),
      numericValue: estTbtMs,
    },
    {
      id: "cumulative-layout-shift",
      title: "Layout Shift Risk (Est. CLS)",
      displayValue: `${estCls}`,
      score: scoreRatio(0.1, 0.25, estCls),
      numericValue: estCls,
    },
    {
      id: "speed-index",
      title: "Estimated Speed Index",
      displayValue: `${(estSiMs / 1000).toFixed(1)} s`,
      score: scoreRatio(3400, 5800, estSiMs),
      numericValue: estSiMs,
    },
    {
      id: "server-response-time",
      title: "Live Server Response (TTFB)",
      displayValue: `${ttfbMs} ms`,
      score: scoreRatio(600, 1500, ttfbMs),
      numericValue: ttfbMs,
    },
  ];

  // --- Accessibility Signals ---
  const htmlLang = $("html").attr("lang")?.trim();
  const viewportMeta = $('meta[name="viewport"]').attr("content") || "";
  const disablesZoom = /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(\D|$)/i.test(
    viewportMeta
  );
  const missingAltImgs = images.filter((img) => $(img).attr("alt") === undefined);
  const emptyLinksOrBtns = $("a, button").toArray().filter((el) => {
    const $el = $(el);
    const txt = $el.text().replace(/\s+/g, " ").trim();
    const aria = $el.attr("aria-label")?.trim() || $el.attr("title")?.trim();
    const imgAlt = $el.find("img").attr("alt")?.trim();
    return !txt && !aria && !imgAlt;
  });

  const a11yPenalty =
    (!htmlLang ? 12 : 0) +
    (!viewportMeta ? 10 : disablesZoom ? 15 : 0) +
    Math.min(20, missingAltImgs.length * 4) +
    Math.min(18, emptyLinksOrBtns.length * 3);
  const accessibilityScore = Math.max(20, Math.min(100, 100 - a11yPenalty));

  // --- Best Practices Signals ---
  const isHttps =
    parsedFinal.protocol === "https:" ||
    parsedFinal.hostname === "localhost" ||
    parsedFinal.hostname === "127.0.0.1";
  const mixedContent = isHttps
    ? $("img[src^='http://'], script[src^='http://'], link[href^='http://']")
        .length
    : 0;
  const unsafeBlankLinks = $('a[target="_blank"]')
    .toArray()
    .filter((el) => {
      const rel = ($(el).attr("rel") || "").toLowerCase();
      return !rel.includes("noopener") && !rel.includes("noreferrer");
    });
  const hasDoctype = /^\s*<!doctype\s+html/i.test(html);

  const bpPenalty =
    (!isHttps ? 25 : 0) +
    Math.min(20, mixedContent * 10) +
    (!hasDoctype ? 10 : 0) +
    (!hsts && isHttps ? 5 : 0) +
    (!xContentType ? 4 : 0) +
    (!csp && !xFrame ? 5 : 0) +
    Math.min(10, unsafeBlankLinks.length * 2);
  const bestPracticesScore = Math.max(20, Math.min(100, 100 - bpPenalty));

  // --- SEO Signals ---
  const title = $("title").first().text().trim() || null;
  const metaDesc =
    $('meta[name="description"]').attr("content")?.trim() || null;
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || null;
  const h1Count = $("h1").length;
  const robots = $('meta[name="robots"]').attr("content")?.trim() || null;
  const hasNoindex = Boolean(robots?.toLowerCase().includes("noindex"));
  const hasOg = Boolean(
    $('meta[property="og:title"]').attr("content") &&
      $('meta[property="og:description"]').attr("content")
  );

  const seoPenalty =
    (!title ? 20 : title.length < 15 || title.length > 70 ? 6 : 0) +
    (!metaDesc ? 18 : metaDesc.length < 50 ? 6 : 0) +
    (h1Count === 0 ? 15 : h1Count > 1 ? 7 : 0) +
    (!canonical ? 10 : 0) +
    (hasNoindex ? 15 : 0) +
    (!hasOg ? 6 : 0) +
    (!viewportMeta ? 8 : 0);
  const seoScore = Math.max(20, Math.min(100, 100 - seoPenalty));

  // --- Opportunities & Diagnostics ---
  const opportunities: PageSpeedOpportunity[] = [];
  let passedAuditsCount = 0;

  const pushCheck = (
    passed: boolean,
    opp: PageSpeedOpportunity
  ) => {
    if (passed) passedAuditsCount++;
    else opportunities.push(opp);
  };

  pushCheck(ttfbMs <= 600, {
    id: "server-response-time",
    title: "Reduce initial server response time (TTFB)",
    description:
      "Slow server TTFB delays every downstream resource. Consider page caching, CDN edge caching, or optimizing backend queries.",
    displayValue: `${ttfbMs} ms`,
    score: ttfbMs <= 1200 ? 0.6 : 0.2,
    savingsMs: Math.max(0, ttfbMs - 400),
    category: "performance",
  });

  pushCheck(blockingScripts.length === 0, {
    id: "render-blocking-scripts",
    title: "Eliminate render-blocking scripts in <head>",
    description:
      "Add defer or async attributes to non-critical <script> tags in <head> so first paint is not delayed.",
    displayValue: `${blockingScripts.length} blocking script(s)`,
    score: blockingScripts.length <= 2 ? 0.6 : 0.25,
    savingsMs: blockingScripts.length * 140,
    category: "performance",
  });

  pushCheck(unsizedImages.length === 0, {
    id: "unsized-images",
    title: "Image elements do not have explicit width and height",
    description:
      "Set explicit width and height attributes on <img> elements to reduce Cumulative Layout Shift (CLS).",
    displayValue: `${unsizedImages.length} image(s)`,
    score: unsizedImages.length <= 3 ? 0.65 : 0.3,
    savingsMs: null,
    category: "performance",
  });

  pushCheck(nonLazyImages.length === 0, {
    id: "offscreen-images",
    title: "Defer offscreen images with loading=\"lazy\"",
    description:
      "Adding loading=\"lazy\" to below-the-fold images reduces initial page bytes and speeds up First Contentful Paint.",
    displayValue: `${nonLazyImages.length} image(s)`,
    score: 0.7,
    savingsMs: nonLazyImages.length * 80,
    category: "performance",
  });

  pushCheck(legacyFormatImages.length === 0, {
    id: "modern-image-formats",
    title: "Serve images in next-gen formats (WebP / AVIF)",
    description:
      "Converting PNG/JPG images to WebP or AVIF typically saves 25%–50% payload size.",
    displayValue: `${legacyFormatImages.length} PNG/JPG image(s)`,
    score: 0.75,
    savingsMs: legacyFormatImages.length * 60,
    category: "performance",
  });

  pushCheck(Boolean(compression) || htmlSizeKb <= 15, {
    id: "uses-text-compression",
    title: "Enable text compression (Brotli / Gzip)",
    description:
      "No content-encoding header was returned. Enable Gzip or Brotli compression on your host/CDN.",
    displayValue: `${htmlSizeKb} KB raw HTML`,
    score: 0.5,
    savingsMs: Math.round(htmlSizeKb * 5),
    category: "performance",
  });

  pushCheck(domNodes <= 1500, {
    id: "dom-size",
    title: "Avoid an excessive DOM size",
    description:
      "Large DOM trees increase memory usage and style recalculation costs.",
    displayValue: `${domNodes.toLocaleString()} elements`,
    score: domNodes <= 2200 ? 0.65 : 0.3,
    savingsMs: null,
    category: "performance",
  });

  pushCheck(Boolean(htmlLang), {
    id: "html-has-lang",
    title: "<html> element does not have a [lang] attribute",
    description:
      "Specify a valid lang attribute (e.g. <html lang=\"en\">) so screen readers use the correct pronunciation.",
    displayValue: "Missing lang",
    score: 0.3,
    savingsMs: null,
    category: "accessibility",
  });

  pushCheck(missingAltImgs.length === 0, {
    id: "image-alt",
    title: "Image elements do not have [alt] attributes",
    description:
      "Provide informative alt text on images for screen readers and accessibility compliance.",
    displayValue: `${missingAltImgs.length} image(s)`,
    score: 0.35,
    savingsMs: null,
    category: "accessibility",
  });

  pushCheck(emptyLinksOrBtns.length === 0, {
    id: "link-button-name",
    title: "Links or buttons do not have discernible names",
    description:
      "Icon-only links or buttons should include visible text or an aria-label attribute.",
    displayValue: `${emptyLinksOrBtns.length} element(s)`,
    score: 0.45,
    savingsMs: null,
    category: "accessibility",
  });

  pushCheck(!disablesZoom && Boolean(viewportMeta), {
    id: "meta-viewport",
    title: !viewportMeta
      ? "Missing <meta name=\"viewport\"> tag"
      : "Disabling zoom prevents accessibility scaling",
    description:
      "Include <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> without user-scalable=no.",
    displayValue: viewportMeta ? "Zoom restricted" : "Missing",
    score: 0.35,
    savingsMs: null,
    category: "accessibility",
  });

  pushCheck(isHttps && mixedContent === 0, {
    id: "is-on-https",
    title: !isHttps ? "Page is not served over HTTPS" : "Mixed HTTP assets detected",
    description: "Serve the page and all embedded scripts, styles, and images over HTTPS.",
    displayValue: !isHttps ? "Insecure HTTP" : `${mixedContent} HTTP asset(s)`,
    score: 0.2,
    savingsMs: null,
    category: "best-practices",
  });

  pushCheck(unsafeBlankLinks.length === 0, {
    id: "external-anchors-use-rel-noopener",
    title: "Links to cross-origin destinations are unsafe",
    description:
      "Add rel=\"noopener noreferrer\" to external <a target=\"_blank\"> links.",
    displayValue: `${unsafeBlankLinks.length} link(s)`,
    score: 0.65,
    savingsMs: null,
    category: "best-practices",
  });

  pushCheck(Boolean(hsts && xContentType), {
    id: "security-headers",
    title: "Missing recommended HTTP security headers",
    description:
      "Add Strict-Transport-Security (HSTS) and X-Content-Type-Options: nosniff headers.",
    displayValue: [!hsts ? "No HSTS" : null, !xContentType ? "No nosniff" : null]
      .filter(Boolean)
      .join(", "),
    score: 0.75,
    savingsMs: null,
    category: "best-practices",
  });

  pushCheck(Boolean(title), {
    id: "document-title",
    title: "Document does not have a <title> element",
    description: "Add a descriptive 50–60 character <title> inside <head>.",
    displayValue: "Missing",
    score: 0.2,
    savingsMs: null,
    category: "seo",
  });

  pushCheck(Boolean(metaDesc), {
    id: "meta-description",
    title: "Document does not have a meta description",
    description: "Add a concise 140–160 character <meta name=\"description\"> tag.",
    displayValue: "Missing",
    score: 0.3,
    savingsMs: null,
    category: "seo",
  });

  pushCheck(h1Count === 1, {
    id: "h1-heading",
    title:
      h1Count === 0
        ? "Missing primary <h1> heading"
        : "Multiple <h1> headings detected",
    description: "Use a single clear <h1> heading per page for clean semantic structure.",
    displayValue: `${h1Count} <h1> found`,
    score: 0.5,
    savingsMs: null,
    category: "seo",
  });

  pushCheck(Boolean(canonical), {
    id: "canonical",
    title: "Document does not have a valid rel=canonical",
    description: "Add a <link rel=\"canonical\"> tag to prevent duplicate indexing.",
    displayValue: "Missing",
    score: 0.6,
    savingsMs: null,
    category: "seo",
  });

  pushCheck(!hasNoindex, {
    id: "is-crawlable",
    title: "Page is blocked from indexing (noindex)",
    description: `Robots meta directive includes "${robots}". Remove noindex if this page should appear in search engines.`,
    displayValue: "noindex active",
    score: 0.35,
    savingsMs: null,
    category: "seo",
  });

  opportunities.sort((a, b) => {
    const savDiff = (b.savingsMs ?? 0) - (a.savingsMs ?? 0);
    if (savDiff !== 0) return savDiff;
    return (a.score ?? 1) - (b.score ?? 1);
  });

  return {
    requestedUrl: targetUrl,
    finalUrl,
    strategy,
    source: "self_audit",
    sourceNote: fallbackReason
      ? `${fallbackReason} Showing instant Built-In Deep Page Insights instead (parse: ${parseDoneMs}ms).`
      : `Built-In Deep Page Insights completed in ${parseDoneMs}ms.`,
    fetchTime: new Date().toISOString(),
    scores: {
      performance: performanceScore,
      accessibility: accessibilityScore,
      bestPractices: bestPracticesScore,
      seo: seoScore,
    },
    metrics,
    screenshot: null,
    thumbnails: [],
    fieldData: { overallCategory: null, metrics: [] },
    opportunities,
    passedAuditsCount,
    pageSpecs: {
      httpStatus: res.status,
      ttfbMs,
      htmlSizeKb,
      compression,
      cacheControl,
      domNodes,
      scriptsCount: allScripts.length,
      stylesheetsCount: stylesheets.length,
      imagesCount: images.length,
      title,
    },
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      url?: string;
      strategy?: "mobile" | "desktop";
      apiKey?: string;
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

    const apiKey = body.apiKey?.trim() || process.env.PAGESPEED_API_KEY?.trim();
    if (apiKey) {
      endpoint.searchParams.set("key", apiKey);
    }

    let googleErrorReason: string | undefined;

    try {
      const res = await fetch(endpoint.toString(), {
        method: "GET",
        signal: AbortSignal.timeout(45000),
        headers: { Accept: "application/json" },
      });

      const data = await res.json().catch(() => null);
      const lhr = data?.lighthouseResult;

      if (res.ok && lhr) {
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

        const metrics: PageSpeedMetric[] = metricOrder.map(
          ([id, fallbackTitle]) => {
            const a = audits[id];
            return {
              id,
              title: a?.title || fallbackTitle,
              displayValue: a?.displayValue || "—",
              score: typeof a?.score === "number" ? a.score : null,
              numericValue:
                typeof a?.numericValue === "number" ? a.numericValue : null,
            };
          }
        );

        const screenshot = audits["final-screenshot"]?.details?.data || null;
        const rawThumbs =
          audits["screenshot-thumbnails"]?.details?.items || [];
        const thumbnails = rawThumbs
          .filter(
            (t) => typeof t.timing === "number" && typeof t.data === "string"
          )
          .slice(0, 8)
          .map((t) => ({
            timing: t.timing as number,
            data: t.data as string,
          }));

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
          source: "google_lighthouse",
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
      }

      googleErrorReason =
        res.status === 429
          ? "Google PageSpeed anonymous daily quota (429) reached."
          : data?.error?.message ||
            `Google PageSpeed returned HTTP ${res.status}.`;
    } catch (googleErr) {
      googleErrorReason =
        googleErr instanceof Error
          ? `Google PageSpeed unavailable (${googleErr.message}).`
          : "Google PageSpeed unavailable.";
    }

    // Seamless Built-In Self-Hosted Deep Page Insights fallback (zero quota limits)
    const selfReport = await runSelfHostedPageInsights(
      parsedUrl.toString(),
      strategy,
      googleErrorReason
    );
    return NextResponse.json(selfReport, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to analyze webpage",
      },
      { status: 500 }
    );
  }
}
