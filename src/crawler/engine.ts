import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import {
  createCrawlRun,
  finishCrawlRun,
  getDbMode,
  getTargetById,
  getTargetsByIds,
  listTargets,
  saveCrawlResultsBulk,
} from "@/lib/db";
import { sendEmailReport } from "@/lib/email";
import {
  describeHttpStatus,
  describeNetworkError,
} from "@/lib/http-codes";
import { sendTelegramAlert } from "@/lib/telegram";
import type {
  BrokenLinkItem,
  ButtonAudit,
  ButtonIssue,
  CrawlResultRecord,
  CrawlTarget,
  MismatchedButton,
  PageMetaAudit,
  PaymentLinkCheck,
  PerformanceAudit,
  SeoIssue,
  TimerAudit,
} from "@/types/crawler";

const PAYMENT_KEYWORDS =
  /\b(pay|checkout|buy|purchase|subscribe|stripe|razorpay|paypal|billing|order now|complete payment)\b/i;

const PAYMENT_DOMAINS = [
  "checkout.stripe.com",
  "buy.stripe.com",
  "rzp.io",
  "pages.razorpay.com",
  "api.razorpay.com",
  "paypal.com",
  "gumroad.com",
  "cashfree.com",
  "payu.in",
  "phonepe.com",
];

const EXPIRED_PAYMENT_MARKERS = [
  "link has expired",
  "payment link expired",
  "session expired",
  "checkout session has expired",
  "no longer available",
  "invalid payment link",
  "this link is inactive",
];

const ANTI_BOT_MARKERS = [
  "cf-chl",
  "just a moment...",
  "verify you are human",
  "attention required! | cloudflare",
  "g-recaptcha",
  "h-captcha",
];

const BLOCKED_RESOURCE_TYPES = new Set(["image", "media", "font"]);
const BLOCKED_ANALYTICS_HOSTS = [
  "google-analytics.com",
  "googletagmanager.com",
  "connect.facebook.net",
  "hotjar.com",
  "clarity.ms",
];

interface ReachabilityResult {
  statusCode: number | null;
  ok: boolean;
  bodySnippet: string;
  error: string | null;
}

export async function launchCrawlerBrowser(): Promise<Browser> {
  const customPath = process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
  const launchArgs = [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
  ];

  if (customPath) {
    return chromium.launch({
      headless: true,
      executablePath: customPath,
      args: launchArgs,
    });
  }

  try {
    return await chromium.launch({
      headless: true,
      args: launchArgs,
    });
  } catch {
    for (const channel of ["chrome", "msedge"] as const) {
      try {
        return await chromium.launch({
          headless: true,
          channel,
          args: launchArgs,
        });
      } catch {
        // try next browser
      }
    }
    throw new Error(
      "Could not launch Chromium, Chrome, or Edge. Run `npx playwright install chromium`."
    );
  }
}

function parseExpectedStatuses(raw: string): Set<number> {
  const codes = raw
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !Number.isNaN(n));
  return new Set(codes.length > 0 ? codes : [200, 201]);
}

function normalizeLinkForComparison(rawUrl: string, baseUrl: string): string {
  const resolved = new URL(rawUrl, baseUrl);
  if (resolved.pathname.length > 1 && resolved.pathname.endsWith("/")) {
    resolved.pathname = resolved.pathname.slice(0, -1);
  }
  return resolved.toString();
}

function checkUrlReachabilityCached(
  url: string,
  cache: Map<string, Promise<ReachabilityResult>>,
  timeoutMs = 7000
): Promise<ReachabilityResult> {
  const existing = cache.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<ReachabilityResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; WebQACrawler/1.0; +https://github.com)",
        },
      });
      const text = await res.text();
      return {
        statusCode: res.status,
        ok: res.status >= 200 && res.status < 400,
        bodySnippet: text.slice(0, 4000).toLowerCase(),
        error: res.ok ? null : describeHttpStatus(res.status),
      };
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : "Network request failed";
      return {
        statusCode: null,
        ok: false,
        bodySnippet: "",
        error: describeNetworkError(rawMsg),
      };
    } finally {
      clearTimeout(timer);
    }
  })();

  cache.set(url, promise);
  return promise;
}

async function auditButtons(
  page: Page,
  baseUrl: string,
  target: CrawlTarget,
  urlCache: Map<string, Promise<ReachabilityResult>>
): Promise<ButtonAudit> {
  const rawButtons = await page.evaluate((customSelector) => {
    const selector =
      customSelector ||
      'button, input[type="submit"], input[type="button"], [role="button"], a[class*="btn"], a[class*="button"], [data-payment-link]';
    const elements = Array.from(document.querySelectorAll(selector));

    return elements.map((el) => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const visible =
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        rect.width > 0 &&
        rect.height > 0;

      const text = (
        el.textContent ||
        (el as HTMLInputElement).value ||
        el.getAttribute("aria-label") ||
        el.getAttribute("title") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();

      const disabled =
        (el as HTMLButtonElement).disabled === true ||
        el.getAttribute("aria-disabled") === "true";

      const dataUrl =
        el.getAttribute("data-payment-url") ||
        el.getAttribute("data-checkout-url") ||
        el.getAttribute("data-href");

      const directHref = el.getAttribute("href");
      const parentAnchorHref = el.closest("a")?.getAttribute("href") || null;

      const onclick = el.getAttribute("onclick") || "";
      const onclickMatch = onclick.match(/https?:\/\/[^\s'"]+/);

      const href =
        dataUrl ||
        directHref ||
        parentAnchorHref ||
        (onclickMatch ? onclickMatch[0] : null);

      return {
        tag: el.tagName.toLowerCase(),
        text,
        visible,
        disabled,
        href,
      };
    });
  }, target.button_selector);

  const issues: ButtonIssue[] = [];
  let visibleCount = 0;
  let disabledCount = 0;
  let emptyLabelCount = 0;
  let brokenHrefCount = 0;

  const linksToVerify: Array<{ text: string; tag: string; href: string }> = [];
  const buttonsFound: Array<{ name: string; link: string }> = [];

  for (const btn of rawButtons) {
    if (btn.visible) visibleCount++;
    if (btn.disabled) {
      disabledCount++;
      issues.push({
        text: btn.text || "(unnamed)",
        tag: btn.tag,
        href: btn.href,
        reason: "Button is disabled",
      });
    }
    if (btn.visible && !btn.text) {
      emptyLabelCount++;
      issues.push({
        text: "(empty)",
        tag: btn.tag,
        href: btn.href,
        reason: "Visible button has no text or aria-label",
      });
    }

    let resolvedLink = "(no link)";
    if (
      btn.href &&
      !btn.href.startsWith("javascript:") &&
      btn.href !== "#"
    ) {
      try {
        const normalized = normalizeLinkForComparison(btn.href, baseUrl);
        resolvedLink = normalized;
        if (
          btn.visible &&
          (normalized.startsWith("http://") ||
            normalized.startsWith("https://"))
        ) {
          linksToVerify.push({
            text: btn.text || "(link button)",
            tag: btn.tag,
            href: normalized,
          });
        }
      } catch {
        resolvedLink = btn.href;
        brokenHrefCount++;
        issues.push({
          text: btn.text || "(link button)",
          tag: btn.tag,
          href: btn.href,
          reason: "Malformed button href URL",
        });
      }
    }

    if (btn.visible) {
      buttonsFound.push({
        name: btn.text || `(unnamed ${btn.tag})`,
        link: resolvedLink,
      });
    }
  }

  // Verify up to 8 unique button destination URLs IN PARALLEL (with shared cache)
  const uniqueToVerify: Array<{ text: string; tag: string; href: string }> = [];
  const seenUrls = new Set<string>();
  for (const item of linksToVerify) {
    if (seenUrls.has(item.href) || uniqueToVerify.length >= 8) continue;
    seenUrls.add(item.href);
    uniqueToVerify.push(item);
  }

  const linkChecks = await Promise.all(
    uniqueToVerify.map(async (item) => ({
      item,
      check: await checkUrlReachabilityCached(item.href, urlCache, 7000),
    }))
  );

  for (const { item, check } of linkChecks) {
    if (!check.ok) {
      brokenHrefCount++;
      issues.push({
        text: item.text,
        tag: item.tag,
        href: item.href,
        reason:
          check.error || `Button destination returned ${check.statusCode}`,
      });
    }
  }

  // Check whether ALL visible buttons on the page contain the SAME link
  let sameLinkStatus: ButtonAudit["sameLinkStatus"] = "skipped";
  let matchedLink: string | null = null;
  const mismatchedButtons: MismatchedButton[] = [];

  if (target.check_same_button_link === 1) {
    const validLinks = buttonsFound
      .map((b) => b.link)
      .filter((l) => l !== "(no link)");

    if (validLinks.length === 0 && !target.expected_button_link) {
      sameLinkStatus = "no_links";
    } else {
      let referenceLink: string | null = null;
      if (target.expected_button_link?.trim()) {
        try {
          referenceLink = normalizeLinkForComparison(
            target.expected_button_link.trim(),
            baseUrl
          );
        } catch {
          referenceLink = target.expected_button_link.trim();
        }
      } else {
        const counts = new Map<string, number>();
        for (const l of validLinks) {
          counts.set(l, (counts.get(l) ?? 0) + 1);
        }
        let maxCount = 0;
        for (const [link, count] of counts.entries()) {
          if (count > maxCount) {
            maxCount = count;
            referenceLink = link;
          }
        }
      }

      matchedLink = referenceLink;
      for (const btn of buttonsFound) {
        if (btn.link !== referenceLink) {
          mismatchedButtons.push({ name: btn.name, link: btn.link });
        }
      }

      sameLinkStatus =
        mismatchedButtons.length === 0 ? "all_matched" : "mismatched";
    }
  }

  return {
    total: rawButtons.length,
    visible: visibleCount,
    disabled: disabledCount,
    emptyLabel: emptyLabelCount,
    brokenHrefCount,
    sameLinkStatus,
    matchedLink,
    mismatchedButtons,
    buttonsFound,
    issues,
  };
}

async function auditTimer(
  page: Page,
  customSelector: string | null
): Promise<TimerAudit> {
  const readTimer = async () => {
    return page.evaluate((explicitSel) => {
      const candidates = explicitSel
        ? [explicitSel]
        : [
            "[data-timer]",
            "[data-countdown]",
            ".timer",
            ".countdown",
            '[class*="timer"]',
            '[class*="countdown"]',
          ];

      for (const sel of candidates) {
        const el = document.querySelector(sel);
        if (el) {
          const text = (el.textContent || "").replace(/\s+/g, " ").trim();
          if (text) {
            return { selectorUsed: sel, text };
          }
        }
      }

      const all = Array.from(
        document.querySelectorAll("span, div, p, strong, time")
      );
      for (const el of all) {
        if (el.children.length > 2) continue;
        const text = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(text)) {
          return { selectorUsed: el.tagName.toLowerCase(), text };
        }
      }

      return null;
    }, customSelector);
  };

  const first = await readTimer();
  if (!first) {
    return {
      status: "not_found",
      selectorUsed: customSelector,
      initialText: null,
      afterText: null,
      message: customSelector
        ? `Timer element matching "${customSelector}" was not found`
        : "No countdown timer detected on page",
    };
  }

  if (/^(00:)?00:00$|^0+\s*s(ec)?$|expired/i.test(first.text)) {
    return {
      status: "expired",
      selectorUsed: first.selectorUsed,
      initialText: first.text,
      afterText: first.text,
      message: `Timer already expired ("${first.text}")`,
    };
  }

  // Wait 1.1 seconds (sufficient for 1-second interval timers to tick)
  await page.waitForTimeout(1100);
  const second = await readTimer();
  const afterText = second?.text ?? first.text;

  if (/^(00:)?00:00$|^0+\s*s(ec)?$|expired/i.test(afterText)) {
    return {
      status: "expired",
      selectorUsed: first.selectorUsed,
      initialText: first.text,
      afterText,
      message: `Timer reached expiration ("${afterText}")`,
    };
  }

  if (afterText !== first.text) {
    return {
      status: "ticking",
      selectorUsed: first.selectorUsed,
      initialText: first.text,
      afterText,
      message: `Timer is actively ticking (${first.text} → ${afterText})`,
    };
  }

  return {
    status: "frozen",
    selectorUsed: first.selectorUsed,
    initialText: first.text,
    afterText,
    message: `Timer appears frozen at "${first.text}" after 1.1s`,
  };
}

async function auditPaymentLinks(
  page: Page,
  baseUrl: string,
  customSelector: string | null,
  urlCache: Map<string, Promise<ReachabilityResult>>
): Promise<PaymentLinkCheck[]> {
  const candidates = await page.evaluate(
    ({ explicitSel, keywordSource, domains }) => {
      const kwRegex = new RegExp(keywordSource, "i");
      const selector = explicitSel || "a, button";
      const elements = Array.from(document.querySelectorAll(selector));
      const found: Array<{ label: string; rawUrl: string }> = [];

      for (const el of elements) {
        const label = (
          el.textContent ||
          el.getAttribute("aria-label") ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim();

        const href = el.getAttribute("href");
        const parentHref = el.closest("a")?.getAttribute("href") || null;
        const dataUrl =
          el.getAttribute("data-payment-url") ||
          el.getAttribute("data-checkout-url") ||
          el.getAttribute("data-href");
        const onclick = el.getAttribute("onclick") || "";
        const onclickMatch = onclick.match(/https?:\/\/[^\s'"]+/);
        const rawUrl =
          dataUrl ||
          href ||
          parentHref ||
          (onclickMatch ? onclickMatch[0] : "");

        const isPaymentFlag =
          el.hasAttribute("data-payment-link") || Boolean(explicitSel);
        const matchesKeyword = kwRegex.test(label) || kwRegex.test(rawUrl);
        const matchesDomain = domains.some((d) =>
          rawUrl.toLowerCase().includes(d)
        );

        if (isPaymentFlag || matchesKeyword || matchesDomain) {
          if (rawUrl && !rawUrl.startsWith("javascript:") && rawUrl !== "#") {
            found.push({
              label: label || "Payment Button",
              rawUrl,
            });
          } else if (isPaymentFlag) {
            found.push({
              label: label || "Payment Button",
              rawUrl: "",
            });
          }
        }
      }

      return found;
    },
    {
      explicitSel: customSelector,
      keywordSource: PAYMENT_KEYWORDS.source,
      domains: PAYMENT_DOMAINS,
    }
  );

  const missingOrMalformed: PaymentLinkCheck[] = [];
  const toCheck: Array<{ label: string; resolvedUrl: string }> = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    if (!item.rawUrl) {
      missingOrMalformed.push({
        label: item.label,
        url: "(missing URL)",
        statusCode: null,
        ok: false,
        isHttps: false,
        error: "Payment button has no destination URL/href",
      });
      continue;
    }

    let resolvedUrl: string;
    try {
      resolvedUrl = new URL(item.rawUrl, baseUrl).toString();
    } catch {
      missingOrMalformed.push({
        label: item.label,
        url: item.rawUrl,
        statusCode: null,
        ok: false,
        isHttps: false,
        error: "Malformed payment URL",
      });
      continue;
    }

    if (seen.has(resolvedUrl)) continue;
    seen.add(resolvedUrl);
    toCheck.push({ label: item.label, resolvedUrl });
  }

  // Check all unique payment URLs IN PARALLEL (reusing shared cache)
  const checked = await Promise.all(
    toCheck.map(async ({ label, resolvedUrl }) => {
      const parsed = new URL(resolvedUrl);
      const isLocalhost =
        parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      const isHttps = parsed.protocol === "https:" || isLocalhost;

      const check = await checkUrlReachabilityCached(
        resolvedUrl,
        urlCache,
        8000
      );
      const expiredMarker = EXPIRED_PAYMENT_MARKERS.find((m) =>
        check.bodySnippet.includes(m)
      );

      let error: string | null = null;
      if (!isHttps) {
        error = "Insecure HTTP payment link (must use HTTPS)";
      } else if (!check.ok) {
        error =
          check.error ||
          `Payment link failed with HTTP ${check.statusCode ?? "error"}`;
      } else if (expiredMarker) {
        error = `Payment gateway reports "${expiredMarker}"`;
      }

      return {
        label,
        url: resolvedUrl,
        statusCode: check.statusCode,
        ok: error === null,
        isHttps,
        error,
      };
    })
  );

  return [...missingOrMalformed, ...checked];
}

async function crawlSingleTarget(
  context: BrowserContext,
  target: CrawlTarget,
  runId: number,
  urlCache: Map<string, Promise<ReachabilityResult>>
): Promise<Omit<CrawlResultRecord, "id" | "checked_at">> {
  const expectedSet = parseExpectedStatuses(target.expected_statuses);
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const page = await context.newPage();
    const startMs = Date.now();

    const consoleErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number }> = [];
    const requestTimings = new Map<
      string,
      { startedAt: number; resourceType: string }
    >();
    const slowRequests: Array<{
      url: string;
      durationMs: number;
      resourceType: string;
    }> = [];

    await page.addInitScript(() => {
      try {
        (window as unknown as { __webqaLcp?: number; __webqaCls?: number }).__webqaLcp = 0;
        (window as unknown as { __webqaLcp?: number; __webqaCls?: number }).__webqaCls = 0;
        if (typeof PerformanceObserver !== "undefined") {
          new PerformanceObserver((entryList) => {
            const entries = entryList.getEntries();
            const last = entries[entries.length - 1];
            if (last) {
              (window as unknown as { __webqaLcp?: number }).__webqaLcp = Math.round(last.startTime);
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });

          new PerformanceObserver((entryList) => {
            for (const entry of entryList.getEntries() as Array<
              PerformanceEntry & { value?: number; hadRecentInput?: boolean }
            >) {
              if (!entry.hadRecentInput && typeof entry.value === "number") {
                const win = window as unknown as { __webqaCls?: number };
                win.__webqaCls = (win.__webqaCls || 0) + entry.value;
              }
            }
          }).observe({ type: "layout-shift", buffered: true });
        }
      } catch {
        // ignore unsupported browser performance observer
      }
    });

    // Fulfill heavy media/fonts/analytics with empty 200 responses so pages
    // load 3-5x faster without triggering browser ERR_FAILED console errors.
    await page.route("**/*", (route) => {
      const req = route.request();
      const type = req.resourceType();
      if (BLOCKED_RESOURCE_TYPES.has(type)) {
        return route.fulfill({
          status: 200,
          contentType: "application/octet-stream",
          body: "",
        });
      }
      const reqUrl = req.url();
      if (BLOCKED_ANALYTICS_HOSTS.some((h) => reqUrl.includes(h))) {
        return route.fulfill({
          status: 200,
          contentType: "application/javascript",
          body: "",
        });
      }
      return route.continue();
    });

    page.on("request", (req) => {
      requestTimings.set(req.url(), {
        startedAt: Date.now(),
        resourceType: req.resourceType(),
      });
    });
    page.on("requestfinished", (req) => {
      const timing = requestTimings.get(req.url());
      if (timing) {
        const dur = Date.now() - timing.startedAt;
        if (dur > 1500 && slowRequests.length < 10) {
          slowRequests.push({
            url: req.url(),
            durationMs: dur,
            resourceType: timing.resourceType,
          });
        }
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text().slice(0, 240));
      }
    });
    page.on("pageerror", (err) => {
      consoleErrors.push(`Uncaught exception: ${err.message.slice(0, 200)}`);
    });
    page.on("response", (res) => {
      const status = res.status();
      if (status >= 400 && !res.url().endsWith("/favicon.ico")) {
        failedRequests.push({ url: res.url(), status });
      }
    });

    try {
      const response = await page.goto(target.url, {
        waitUntil: "domcontentloaded",
        timeout: 12000,
      });

      // Brief hydration wait only when inspecting DOM elements
      if (
        target.check_buttons === 1 ||
        target.check_timers === 1 ||
        target.check_payment_links === 1
      ) {
        await page.waitForTimeout(150);
      }

      const statusCode = response ? response.status() : null;
      const responseTimeMs = Date.now() - startMs;
      const finalUrl = page.url();
      const expectedOk =
        statusCode !== null ? expectedSet.has(statusCode) : false;
      const pageLoaded = statusCode !== null && statusCode < 400;

      const errorMessages: string[] = [];

      if (statusCode === null) {
        errorMessages.push("Page did not load (no HTTP response received)");
      } else if (!expectedOk) {
        errorMessages.push(
          `Expected HTTP [${target.expected_statuses}] but got ${describeHttpStatus(statusCode)}`
        );
      }

      const bodyLower = (
        await page.evaluate(() => document.body?.innerText || "")
      )
        .slice(0, 4000)
        .toLowerCase();

      const antiBotHit = ANTI_BOT_MARKERS.find((m) => bodyLower.includes(m));
      if (antiBotHit && !expectedOk) {
        errorMessages.push(
          `Blocked by anti-bot/CAPTCHA challenge ("${antiBotHit}")`
        );
      }

      const contentType = response?.headers()["content-type"] || "";
      const isHtmlPage =
        contentType.includes("text/html") || bodyLower.length > 0;

      const parsedFinalUrl = new URL(finalUrl);
      const isHttpsPage =
        parsedFinalUrl.protocol === "https:" ||
        parsedFinalUrl.hostname === "localhost" ||
        parsedFinalUrl.hostname === "127.0.0.1";
      const redirected =
        finalUrl.replace(/\/+$/, "") !== target.url.replace(/\/+$/, "");

      let meta: PageMetaAudit = {
        title: null,
        hasDescription: false,
        hasNoindex: false,
        redirected,
        isHttps: isHttpsPage,
        emptyImageSrcCount: 0,
        requiredTextMatched: null,
        canonicalUrl: null,
        h1Count: 0,
        h1Texts: [],
        missingAltCount: 0,
        robotsContent: null,
        hasOgTags: false,
        hasTwitterTags: false,
        brokenInternalLinks: [],
        brokenExternalLinks: [],
        seoScore: 0,
        seoIssues: [],
      };

      let performance: PerformanceAudit = {
        domContentLoadedMs: null,
        loadEventMs: null,
        fcpMs: null,
        lcpMs: null,
        clsScore: null,
        slowRequests: slowRequests.slice(0, 10),
      };

      if (isHtmlPage) {
        const domSnapshot = await page.evaluate(
          ({ reqText, pageOrigin }) => {
            const title = document.title?.trim() || null;
            const descEl = document.querySelector('meta[name="description"]');
            const hasDescription = Boolean(
              descEl?.getAttribute("content")?.trim()
            );
            const robotsEl = document.querySelector('meta[name="robots"]');
            const robotsContent =
              robotsEl?.getAttribute("content")?.trim() || null;
            const hasNoindex = Boolean(
              robotsContent?.toLowerCase().includes("noindex")
            );
            const canonicalUrl =
              document
                .querySelector('link[rel="canonical"]')
                ?.getAttribute("href")
                ?.trim() || null;

            const h1Elements = Array.from(document.querySelectorAll("h1"));
            const h1Texts = h1Elements
              .map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())
              .filter(Boolean)
              .slice(0, 5);

            const imgs = Array.from(document.querySelectorAll("img"));
            const emptyImageSrcCount = imgs.filter(
              (img) => !img.getAttribute("src")?.trim()
            ).length;
            const missingAltCount = imgs.filter(
              (img) => img.getAttribute("alt") === null || !img.getAttribute("alt")?.trim()
            ).length;

            const hasOgTags = Boolean(
              document.querySelector('meta[property="og:title"]') &&
                document.querySelector('meta[property="og:description"]')
            );
            const hasTwitterTags = Boolean(
              document.querySelector('meta[name="twitter:card"]') ||
                document.querySelector('meta[name="twitter:title"]')
            );

            let requiredTextMatched: boolean | null = null;
            if (reqText) {
              const text = (document.body?.innerText || "").toLowerCase();
              requiredTextMatched = text.includes(reqText.toLowerCase());
            }

            // Collect up to 6 internal and 4 external HTTP(S) anchors to check
            const internalCandidates: Array<{ url: string; text: string }> = [];
            const externalCandidates: Array<{ url: string; text: string }> = [];
            const seenHref = new Set<string>();
            for (const anchor of Array.from(document.querySelectorAll("a[href]"))) {
              const href = anchor.getAttribute("href")?.trim();
              if (
                !href ||
                href.startsWith("#") ||
                href.startsWith("mailto:") ||
                href.startsWith("tel:") ||
                href.startsWith("javascript:")
              ) {
                continue;
              }
              try {
                const resolved = new URL(href, window.location.href);
                if (
                  resolved.protocol !== "http:" &&
                  resolved.protocol !== "https:"
                ) {
                  continue;
                }
                const abs = resolved.toString();
                if (seenHref.has(abs)) continue;
                seenHref.add(abs);
                const text = (anchor.textContent || "")
                  .replace(/\s+/g, " ")
                  .trim()
                  .slice(0, 60);
                if (resolved.origin === pageOrigin) {
                  if (internalCandidates.length < 6) {
                    internalCandidates.push({ url: abs, text: text || abs });
                  }
                } else if (externalCandidates.length < 4) {
                  externalCandidates.push({ url: abs, text: text || abs });
                }
              } catch {
                // skip malformed
              }
            }

            // Capture Web Vitals & Navigation Timing safely
            let domContentLoadedMs: number | null = null;
            let loadEventMs: number | null = null;
            let fcpMs: number | null = null;
            let lcpMs: number | null = null;
            let clsScore: number | null = null;

            try {
              const nav = window.performance.getEntriesByType(
                "navigation"
              )[0] as PerformanceNavigationTiming | undefined;
              if (nav) {
                domContentLoadedMs =
                  nav.domContentLoadedEventEnd > 0
                    ? Math.round(nav.domContentLoadedEventEnd)
                    : null;
                loadEventMs =
                  nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd) : null;
              }
              const fcpEntry = window.performance
                .getEntriesByType("paint")
                .find((p) => p.name === "first-contentful-paint");
              if (fcpEntry) {
                fcpMs = Math.round(fcpEntry.startTime);
              }
              const win = window as unknown as {
                __webqaLcp?: number;
                __webqaCls?: number;
              };
              if (typeof win.__webqaLcp === "number" && win.__webqaLcp > 0) {
                lcpMs = win.__webqaLcp;
              }
              if (typeof win.__webqaCls === "number") {
                clsScore = Number(win.__webqaCls.toFixed(3));
              }
            } catch {
              // ignore unsupported metrics
            }

            return {
              title,
              hasDescription,
              robotsContent,
              hasNoindex,
              canonicalUrl,
              h1Count: h1Elements.length,
              h1Texts,
              emptyImageSrcCount,
              missingAltCount,
              hasOgTags,
              hasTwitterTags,
              requiredTextMatched,
              internalCandidates,
              externalCandidates,
              domContentLoadedMs,
              loadEventMs,
              fcpMs,
              lcpMs,
              clsScore,
            };
          },
          { reqText: target.required_text, pageOrigin: parsedFinalUrl.origin }
        );

        const [internalChecks, externalChecks] = expectedOk
          ? await Promise.all([
              Promise.all(
                domSnapshot.internalCandidates.map(async (item) => ({
                  item,
                  check: await checkUrlReachabilityCached(
                    item.url,
                    urlCache,
                    5000
                  ),
                }))
              ),
              Promise.all(
                domSnapshot.externalCandidates.map(async (item) => ({
                  item,
                  check: await checkUrlReachabilityCached(
                    item.url,
                    urlCache,
                    5000
                  ),
                }))
              ),
            ])
          : [[], []];

        const brokenInternalLinks: BrokenLinkItem[] = internalChecks
          .filter(({ check }) => !check.ok)
          .map(({ item, check }) => ({
            url: item.url,
            text: item.text,
            status: check.statusCode,
            error: check.error,
          }));
        const brokenExternalLinks: BrokenLinkItem[] = externalChecks
          .filter(({ check }) => !check.ok)
          .map(({ item, check }) => ({
            url: item.url,
            text: item.text,
            status: check.statusCode,
            error: check.error,
          }));

        // Build deterministic on-page technical SEO checklist score (0-100)
        const seoIssues: SeoIssue[] = [];
        let seoScore = 100;

        if (!domSnapshot.title) {
          seoScore -= 18;
          seoIssues.push({
            check: "Missing <title>",
            severity: "critical",
            message: "Page has no <title> tag or title is empty.",
            fix: "Add a unique 50–60 character <title> inside <head>.",
          });
        }
        if (!domSnapshot.hasDescription) {
          seoScore -= 14;
          seoIssues.push({
            check: "Missing Meta Description",
            severity: "warning",
            message: "Missing <meta name=\"description\"> tag.",
            fix: "Add a concise 140–160 character meta description summarizing the page.",
          });
        }
        if (domSnapshot.h1Count === 0) {
          seoScore -= 15;
          seoIssues.push({
            check: "Missing H1 Heading",
            severity: "critical",
            message: "No <h1> heading found on the page.",
            fix: "Add one clear primary <h1> heading describing the page topic.",
          });
        } else if (domSnapshot.h1Count > 1) {
          seoScore -= 8;
          seoIssues.push({
            check: "Multiple H1 Headings",
            severity: "warning",
            message: `Found ${domSnapshot.h1Count} <h1> headings on this page.`,
            fix: "Keep a single primary <h1> heading and use <h2>–<h6> for subsections.",
          });
        }
        if (!domSnapshot.canonicalUrl) {
          seoScore -= 10;
          seoIssues.push({
            check: "Missing Canonical URL",
            severity: "warning",
            message: "Missing <link rel=\"canonical\"> tag.",
            fix: "Add a self-referencing canonical URL to prevent duplicate indexing.",
          });
        }
        if (domSnapshot.hasNoindex) {
          seoScore -= 12;
          seoIssues.push({
            check: "Noindex Robots Directive",
            severity: "warning",
            message: `Robots meta directive contains noindex ("${domSnapshot.robotsContent}").`,
            fix: "Remove noindex if this page should be indexed by search engines.",
          });
        }
        if (domSnapshot.missingAltCount > 0) {
          seoScore -= Math.min(12, domSnapshot.missingAltCount * 2);
          seoIssues.push({
            check: "Missing Image Alt Text",
            severity: "info",
            message: `${domSnapshot.missingAltCount} image(s) are missing descriptive alt text.`,
            fix: "Add meaningful alt attributes to all informative <img> tags.",
          });
        }
        if (!domSnapshot.hasOgTags) {
          seoScore -= 6;
          seoIssues.push({
            check: "Incomplete Open Graph Tags",
            severity: "info",
            message: "Missing og:title or og:description metadata.",
            fix: "Add og:title and og:description meta tags for social sharing.",
          });
        }
        if (!domSnapshot.hasTwitterTags) {
          seoScore -= 5;
          seoIssues.push({
            check: "Missing Twitter Card Tags",
            severity: "info",
            message: "No twitter:card or twitter:title metadata detected.",
            fix: "Add <meta name=\"twitter:card\" content=\"summary_large_image\">.",
          });
        }
        if (brokenInternalLinks.length > 0) {
          seoScore -= Math.min(15, brokenInternalLinks.length * 5);
          seoIssues.push({
            check: "Broken Internal Links",
            severity: "critical",
            message: `${brokenInternalLinks.length} internal link(s) failed reachability checks.`,
            fix: "Update or remove broken internal href destinations.",
          });
        }
        if (brokenExternalLinks.length > 0) {
          seoScore -= Math.min(10, brokenExternalLinks.length * 4);
          seoIssues.push({
            check: "Broken External Links",
            severity: "warning",
            message: `${brokenExternalLinks.length} external link(s) returned errors or timeouts.`,
            fix: "Verify or replace failing external links.",
          });
        }

        meta = {
          title: domSnapshot.title,
          hasDescription: domSnapshot.hasDescription,
          hasNoindex: domSnapshot.hasNoindex,
          redirected,
          isHttps: isHttpsPage,
          emptyImageSrcCount: domSnapshot.emptyImageSrcCount,
          requiredTextMatched: domSnapshot.requiredTextMatched,
          canonicalUrl: domSnapshot.canonicalUrl,
          h1Count: domSnapshot.h1Count,
          h1Texts: domSnapshot.h1Texts,
          missingAltCount: domSnapshot.missingAltCount,
          robotsContent: domSnapshot.robotsContent,
          hasOgTags: domSnapshot.hasOgTags,
          hasTwitterTags: domSnapshot.hasTwitterTags,
          brokenInternalLinks,
          brokenExternalLinks,
          seoScore: Math.max(0, Math.min(100, seoScore)),
          seoIssues,
        };

        performance = {
          domContentLoadedMs: domSnapshot.domContentLoadedMs,
          loadEventMs: domSnapshot.loadEventMs,
          fcpMs: domSnapshot.fcpMs,
          lcpMs: domSnapshot.lcpMs,
          clsScore: domSnapshot.clsScore,
          slowRequests: slowRequests.slice(0, 10),
        };

        if (domSnapshot.requiredTextMatched === false && expectedOk) {
          errorMessages.push(
            `Required keyword "${target.required_text}" was not found on the page`
          );
        }
        if (domSnapshot.emptyImageSrcCount > 0 && expectedOk) {
          errorMessages.push(
            `${domSnapshot.emptyImageSrcCount} image tag(s) have empty src attributes`
          );
        }
      }

      const defaultButtons: ButtonAudit = {
        total: 0,
        visible: 0,
        disabled: 0,
        emptyLabel: 0,
        brokenHrefCount: 0,
        sameLinkStatus: "skipped",
        matchedLink: null,
        mismatchedButtons: [],
        buttonsFound: [],
        issues: [],
      };
      const defaultTimer: TimerAudit = {
        status: "skipped",
        selectorUsed: null,
        initialText: null,
        afterText: null,
        message: "Timer check disabled for this target",
      };

      // Run button, timer, and payment-link audits IN PARALLEL
      const [buttons, timer, paymentLinks] = await Promise.all([
        target.check_buttons === 1 && isHtmlPage && expectedOk
          ? auditButtons(page, finalUrl, target, urlCache)
          : Promise.resolve(defaultButtons),
        target.check_timers === 1 && isHtmlPage && expectedOk
          ? auditTimer(page, target.timer_selector)
          : Promise.resolve(defaultTimer),
        target.check_payment_links === 1 && isHtmlPage && expectedOk
          ? auditPaymentLinks(page, finalUrl, target.payment_selector, urlCache)
          : Promise.resolve([] as PaymentLinkCheck[]),
      ]);

      if (buttons.sameLinkStatus === "mismatched") {
        const details = buttons.mismatchedButtons
          .map((m) => `"${m.name}" -> ${m.link}`)
          .join("; ");
        errorMessages.push(
          `Buttons do NOT all contain the same link (${details})`
        );
      }
      if (buttons.brokenHrefCount > 0) {
        errorMessages.push(
          `${buttons.brokenHrefCount} button destination link(s) failed`
        );
      }
      if (buttons.disabled > 0) {
        errorMessages.push(`${buttons.disabled} disabled button(s) detected`);
      }
      if (buttons.emptyLabel > 0) {
        errorMessages.push(
          `${buttons.emptyLabel} visible button(s) have empty labels`
        );
      }

      if (timer.status === "frozen" || timer.status === "expired") {
        errorMessages.push(timer.message);
      } else if (timer.status === "not_found" && target.timer_selector) {
        errorMessages.push(timer.message);
      }

      const brokenPayments = paymentLinks.filter((p) => !p.ok);
      for (const bp of brokenPayments) {
        errorMessages.push(
          `Payment link "${bp.label}" failed: ${bp.error || bp.statusCode}`
        );
      }

      let overallStatus: "pass" | "warning" | "fail" = "pass";
      if (errorMessages.length > 0) {
        overallStatus = "fail";
      } else if (consoleErrors.length > 0 || failedRequests.length > 0) {
        overallStatus = "warning";
      }

      return {
        run_id: runId,
        target_id: target.id,
        target_name: target.name,
        url: target.url,
        page_loaded: pageLoaded,
        status_code: statusCode,
        expected_ok: expectedOk,
        overall_status: overallStatus,
        response_time_ms: responseTimeMs,
        final_url: finalUrl,
        console_errors: consoleErrors.slice(0, 15),
        failed_requests: failedRequests.slice(0, 15),
        buttons,
        timer,
        payment_links: paymentLinks,
        meta,
        performance,
        error_messages: errorMessages,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown crawl error";
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1000 * attempt));
        continue;
      }
      return {
        run_id: runId,
        target_id: target.id,
        target_name: target.name,
        url: target.url,
        page_loaded: false,
        status_code: null,
        expected_ok: false,
        overall_status: "fail",
        response_time_ms: Date.now() - startMs,
        final_url: null,
        console_errors: consoleErrors,
        failed_requests: failedRequests,
        buttons: {
          total: 0,
          visible: 0,
          disabled: 0,
          emptyLabel: 0,
          brokenHrefCount: 0,
          sameLinkStatus: "skipped",
          matchedLink: null,
          mismatchedButtons: [],
          buttonsFound: [],
          issues: [],
        },
        timer: {
          status: "skipped",
          selectorUsed: null,
          initialText: null,
          afterText: null,
          message: "Skipped due to page load failure",
        },
        payment_links: [],
        meta: {
          title: null,
          hasDescription: false,
          hasNoindex: false,
          redirected: false,
          isHttps: target.url.startsWith("https://"),
          emptyImageSrcCount: 0,
          requiredTextMatched: null,
          canonicalUrl: null,
          h1Count: 0,
          h1Texts: [],
          missingAltCount: 0,
          robotsContent: null,
          hasOgTags: false,
          hasTwitterTags: false,
          brokenInternalLinks: [],
          brokenExternalLinks: [],
          seoScore: 0,
          seoIssues: [],
        },
        performance: {
          domContentLoadedMs: null,
          loadEventMs: null,
          fcpMs: null,
          lcpMs: null,
          clsScore: null,
          slowRequests: slowRequests.slice(0, 10),
        },
        error_messages: [`Page failed to load: ${describeNetworkError(msg)}`],
      };
    } finally {
      await page.close();
    }
  }

  throw new Error("Unexpected retry loop exit");
}

export async function runFullCrawl(
  triggerSource = "manual_local",
  targetId?: number,
  targetIds?: number[]
): Promise<{
  runId: number;
  results: CrawlResultRecord[];
  passedCount: number;
  failedCount: number;
  telegramSent: boolean;
  emailSent: boolean;
}> {
  const dbMode = getDbMode();
  let targets: CrawlTarget[];
  if (targetIds && targetIds.length > 0) {
    targets = await getTargetsByIds(targetIds);
  } else if (targetId) {
    const single = await getTargetById(targetId);
    targets = single ? [single] : [];
  } else {
    targets = await listTargets(true);
  }
  console.log(
    `[WebQA] DB mode: ${dbMode} | Enabled targets to crawl: ${targets.length}`
  );
  if (dbMode === "local_json" && process.env.GITHUB_ACTIONS === "true") {
    console.warn(
      "[WebQA] WARNING: GitHub Actions is running in local_json mode because TURSO_DATABASE_URL / TURSO_AUTH_TOKEN secrets are not set in GitHub Repository Secrets!"
    );
  }
  const runId = await createCrawlRun(triggerSource, targets.length);

  let browser: Browser | null = null;
  const orderedResults: Array<Omit<CrawlResultRecord, "id" | "checked_at">> =
    new Array(targets.length);
  let passedCount = 0;
  let failedCount = 0;

  try {
    browser = await launchCrawlerBrowser();
    const sharedContext = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    const urlCache = new Map<string, Promise<ReachabilityResult>>();
    const concurrency = Math.min(6, Math.max(1, targets.length));
    let nextIndex = 0;

    const worker = async () => {
      while (true) {
        const idx = nextIndex++;
        if (idx >= targets.length) break;
        const result = await crawlSingleTarget(
          sharedContext,
          targets[idx],
          runId,
          urlCache
        );
        orderedResults[idx] = result;
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    await sharedContext.close();

    for (const r of orderedResults) {
      if (r.overall_status === "fail") {
        failedCount++;
      } else {
        passedCount++;
      }
    }

    await saveCrawlResultsBulk(orderedResults);
    await finishCrawlRun(runId, "completed", passedCount, failedCount);
  } catch (err) {
    await finishCrawlRun(runId, "failed", passedCount, failedCount);
    throw err;
  } finally {
    if (browser) {
      await browser.close();
    }
  }

  const savedResults: CrawlResultRecord[] = orderedResults.map((r) => ({
    ...r,
    id: 0,
    checked_at: new Date().toISOString(),
  }));

  let telegramSent = false;
  try {
    const tg = await sendTelegramAlert({
      runId,
      triggerSource,
      results: savedResults,
    });
    telegramSent = tg.sent;
  } catch (err) {
    console.error("Telegram notification error:", err);
  }

  let emailSent = false;
  try {
    const mail = await sendEmailReport({
      runId,
      triggerSource,
      results: savedResults,
    });
    emailSent = mail.sent;
    if (mail.sent) {
      console.log(
        `[WebQA] Email report sent via ${mail.provider.toUpperCase()} to ${mail.to}`
      );
    } else if (mail.reason) {
      console.warn(`[WebQA] Email skipped (${mail.provider}): ${mail.reason}`);
    }
  } catch (err) {
    console.error("[WebQA] Email notification failed:", err);
  }

  return {
    runId,
    results: savedResults,
    passedCount,
    failedCount,
    telegramSent,
    emailSent,
  };
}
