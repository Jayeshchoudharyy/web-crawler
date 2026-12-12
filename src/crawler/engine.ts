import * as cheerio from "cheerio";
import {
  createCrawlRun,
  finishCrawlRun,
  getDbMode,
  getPerfThresholdMs,
  getRequestTimeoutMs,
  getTargetById,
  getTargetsByIds,
  listTargets,
  saveCrawlResultsBulk,
} from "@/lib/db";
import { sendEmailReport } from "@/lib/email";
import { describeHttpStatus, describeNetworkError } from "@/lib/http-codes";
import { sendTelegramAlert } from "@/lib/telegram";
import { analyzePageCode } from "./code-analyzer";
import type {
  BrokenLinkItem,
  ButtonAudit,
  ButtonIssue,
  CodeAnalysisAudit,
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

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 WebQASelfCrawler/2.0";

interface ReachabilityResult {
  statusCode: number | null;
  ok: boolean;
  bodySnippet: string;
  durationMs: number;
  error: string | null;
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

function buildCombinedSignal(
  timeoutMs: number,
  jobSignal?: AbortSignal
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return jobSignal
    ? AbortSignal.any([jobSignal, timeoutSignal])
    : timeoutSignal;
}

async function readBodyWithByteLimit(
  response: Response,
  maxBytes: number
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (received >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, received).toString("utf8");
}

const DEFAULT_MAX_RETRIES = 3;
const PRIMARY_RETRY_BASE_MS = 750;
const PRIMARY_RETRY_MAX_MS = 6000;
const LINK_RETRY_BASE_MS = 400;
const LINK_RETRY_MAX_MS = 2500;

const RETRYABLE_HTTP_STATUSES = new Set([
  408, // Request Timeout
  425, // Too Early
  429, // Too Many Requests
  500, // Internal Server Error
  502, // Bad Gateway
  503, // Service Unavailable
  504, // Gateway Timeout
  520, // Cloudflare Unknown Error
  521, // Cloudflare Web Server Down
  522, // Cloudflare Connection Timed Out
  523, // Cloudflare Origin Unreachable
  524, // Cloudflare Timeout Occurred
  525, // Cloudflare SSL Handshake Failed
  526, // Cloudflare Invalid SSL Certificate
]);

function isRetryableHttpStatus(statusCode: number): boolean {
  return RETRYABLE_HTTP_STATUSES.has(statusCode);
}

function parseRetryAfterMs(
  headerVal: string | null,
  maxCapMs: number
): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(maxCapMs, Math.max(250, Math.round(seconds * 1000)));
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const deltaMs = parsedDate - Date.now();
    if (deltaMs > 0) {
      return Math.min(maxCapMs, Math.max(250, Math.round(deltaMs)));
    }
  }

  return null;
}

/**
 * Computes Exponential Backoff with Full Jitter (`random(0, min(cap, base * 2^retryIndex))`),
 * honoring `Retry-After` headers while respecting remaining serverless execution budget.
 * Returns `null` if insufficient job time remains for another request attempt.
 */
function computeFullJitterBackoffMs(
  retryIndex: number,
  baseMs: number,
  maxCapMs: number,
  retryAfterHeader: string | null,
  remainingJobMs?: number
): number | null {
  const expCeiling = Math.min(maxCapMs, baseMs * Math.pow(2, retryIndex));
  const fullJitter = Math.max(250, Math.round(Math.random() * expCeiling));
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader, maxCapMs);
  let delayMs =
    retryAfterMs !== null ? Math.max(fullJitter, retryAfterMs) : fullJitter;

  if (remainingJobMs !== undefined) {
    // Keep at least 1.5s headroom so the retry attempt can actually run before deadline.
    const availableForSleep = remainingJobMs - 1500;
    if (availableForSleep < 250) return null;
    delayMs = Math.min(delayMs, availableForSleep);
  }

  return delayMs;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

function formatTimeoutOrNetworkError(
  err: unknown,
  timeoutMs: number
): string {
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return `Request timed out after ${timeoutMs}ms`;
    }
    return describeNetworkError(err.message);
  }
  return "Network request failed";
}

function checkUrlReachabilityCached(
  url: string,
  cache: Map<string, Promise<ReachabilityResult>>,
  timeoutMs = 3500,
  needBody = false,
  jobSignal?: AbortSignal,
  jobDeadlineAtMs?: number
): Promise<ReachabilityResult> {
  const cacheKey = `${needBody ? "B" : "H"}:${url}`;
  const existing = cache.get(cacheKey) || (!needBody ? cache.get(`B:${url}`) : undefined);
  if (existing) return existing;

  const promise = (async (): Promise<ReachabilityResult> => {
    const maxAttempts = 1 + DEFAULT_MAX_RETRIES;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const startMs = Date.now();
      try {
        // Fast HEAD probe first when only status/availability is needed
        if (!needBody) {
          try {
            const headRes = await fetch(url, {
              method: "HEAD",
              redirect: "follow",
              signal: buildCombinedSignal(timeoutMs, jobSignal),
              headers: { "User-Agent": USER_AGENT },
            });
            await headRes.body?.cancel().catch(() => {});
            if (headRes.status >= 200 && headRes.status < 400) {
              return {
                statusCode: headRes.status,
                ok: true,
                bodySnippet: "",
                durationMs: Date.now() - startMs,
                error: null,
              };
            }
          } catch {
            // Fall through to GET probe if HEAD is blocked/rejected by server
          }
        }

        const res = await fetch(url, {
          method: "GET",
          redirect: "follow",
          signal: buildCombinedSignal(timeoutMs, jobSignal),
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          },
        });

        if (!res.ok) {
          await res.body?.cancel().catch(() => {});
          if (
            isRetryableHttpStatus(res.status) &&
            attempt < maxAttempts &&
            !jobSignal?.aborted
          ) {
            const retryDelayMs = computeFullJitterBackoffMs(
              attempt - 1,
              LINK_RETRY_BASE_MS,
              LINK_RETRY_MAX_MS,
              res.headers.get("retry-after"),
              jobDeadlineAtMs !== undefined ? jobDeadlineAtMs - Date.now() : undefined
            );
            if (retryDelayMs !== null && (await sleepWithSignal(retryDelayMs, jobSignal))) {
              continue;
            }
          }
          const retryNote =
            attempt > 1
              ? ` (after ${attempt - 1} ${attempt - 1 === 1 ? "retry" : "retries"})`
              : "";
          return {
            statusCode: res.status,
            ok: false,
            bodySnippet: "",
            durationMs: Date.now() - startMs,
            error: `${describeHttpStatus(res.status)}${retryNote}`,
          };
        }

        if (!needBody) {
          await res.body?.cancel().catch(() => {});
          return {
            statusCode: res.status,
            ok: true,
            bodySnippet: "",
            durationMs: Date.now() - startMs,
            error: null,
          };
        }

        const text = await readBodyWithByteLimit(res, 64 * 1024);
        return {
          statusCode: res.status,
          ok: true,
          bodySnippet: text.slice(0, 16000).toLowerCase(),
          durationMs: Date.now() - startMs,
          error: null,
        };
      } catch (err) {
        if (attempt < maxAttempts && !jobSignal?.aborted) {
          const retryDelayMs = computeFullJitterBackoffMs(
            attempt - 1,
            LINK_RETRY_BASE_MS,
            LINK_RETRY_MAX_MS,
            null,
            jobDeadlineAtMs !== undefined ? jobDeadlineAtMs - Date.now() : undefined
          );
          if (retryDelayMs !== null && (await sleepWithSignal(retryDelayMs, jobSignal))) {
            continue;
          }
        }
        const retryNote =
          attempt > 1
            ? ` (after ${attempt - 1} ${attempt - 1 === 1 ? "retry" : "retries"})`
            : "";
        return {
          statusCode: null,
          ok: false,
          bodySnippet: "",
          durationMs: Date.now() - startMs,
          error: `${formatTimeoutOrNetworkError(err, timeoutMs)}${retryNote}`,
        };
      }
    }

    return {
      statusCode: null,
      ok: false,
      bodySnippet: "",
      durationMs: 0,
      error: "Unexpected retry loop exit",
    };
  })();

  cache.set(cacheKey, promise);
  return promise;
}

type CheerioNode = ReturnType<cheerio.CheerioAPI>[number];

function isElementHidden($: cheerio.CheerioAPI, el: CheerioNode): boolean {
  const $el = $(el);
  if ($el.attr("hidden") !== undefined) return true;
  if ($el.is("input") && ($el.attr("type") || "").toLowerCase() === "hidden") {
    return true;
  }
  const style = ($el.attr("style") || "").toLowerCase();
  if (/display\s*:\s*none|visibility\s*:\s*hidden/.test(style)) {
    return true;
  }
  const parentHidden = $el
    .parents()
    .slice(0, 3)
    .toArray()
    .some((p) => {
      const pStyle = ($(p).attr("style") || "").toLowerCase();
      return /display\s*:\s*none|visibility\s*:\s*hidden/.test(pStyle);
    });
  return parentHidden;
}

function extractOnclickUrl(onclickAttr?: string): string | null {
  if (!onclickAttr) return null;
  const match = onclickAttr.match(/https?:\/\/[^\s'"]+/);
  return match ? match[0] : null;
}

const NON_PAYMENT_SOCIAL_DOMAINS = [
  "whatsapp.com",
  "wa.me",
  "youtube.com",
  "youtu.be",
  "instagram.com",
  "facebook.com",
  "fb.com",
  "t.me",
  "telegram.me",
  "linkedin.com",
  "twitter.com",
  "x.com",
];

function isWhatsappLink(url: string): boolean {
  const lower = url.toLowerCase().trim();
  return (
    lower.startsWith("whatsapp://") ||
    lower.includes("chat.whatsapp.com") ||
    lower.includes("wa.me/") ||
    lower.includes("wa.me?") ||
    lower.includes("api.whatsapp.com") ||
    lower.includes("whatsapp.com/send") ||
    lower.includes("whatsapp.com/channel")
  );
}

function isPaymentLinkButton(url: string, label: string): boolean {
  const lowerUrl = url.toLowerCase();
  if (NON_PAYMENT_SOCIAL_DOMAINS.some((d) => lowerUrl.includes(d))) {
    return false;
  }
  return (
    PAYMENT_DOMAINS.some((d) => lowerUrl.includes(d)) ||
    PAYMENT_KEYWORDS.test(label) ||
    PAYMENT_KEYWORDS.test(url)
  );
}

async function auditButtons(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  target: CrawlTarget,
  urlCache: Map<string, Promise<ReachabilityResult>>
): Promise<ButtonAudit> {
  const selector =
    target.button_selector ||
    'button, input[type="submit"], input[type="button"], [role="button"], a[class*="btn"], a[class*="button"], a[class*="cta"], a[class*="elementor-button"], [data-payment-link], a[href*="rzp.io"], a[href*="razorpay"], a[href*="stripe"], a[href*="paypal"], a[href*="checkout"], a[href*="pay"], a[href*="wa.me"], a[href*="whatsapp.com"], a[href^="whatsapp://"]';

  const seenDomEls = new Set<CheerioNode>();
  const rawButtons = $(selector)
    .toArray()
    .filter((el) => {
      if (seenDomEls.has(el)) return false;
      seenDomEls.add(el);
      const cls = ($(el).attr("class") || "").toLowerCase();
      if (
        cls.includes("swiper-button") ||
        cls.includes("carousel") ||
        cls.includes("slick-arrow") ||
        cls.includes("close-btn")
      ) {
        return false;
      }
      return true;
    })
    .map((el) => {
      const $el = $(el);
      const visible = !isElementHidden($, el);
      const tag = String($el.prop("tagName") || "div").toLowerCase();
      const text = (
        $el.text() ||
        $el.attr("value") ||
        $el.attr("aria-label") ||
        $el.attr("title") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();

      const disabled =
        $el.attr("disabled") !== undefined ||
        $el.attr("aria-disabled") === "true";

      const dataUrl =
        $el.attr("data-payment-url") ||
        $el.attr("data-checkout-url") ||
        $el.attr("data-href");
      const directHref = $el.attr("href");
      const parentAnchorHref = $el.closest("a").attr("href");
      const onclickUrl = extractOnclickUrl($el.attr("onclick"));

      const href =
        dataUrl || directHref || parentAnchorHref || onclickUrl || null;

      return { tag, text, visible, disabled, href };
    });

  const issues: ButtonIssue[] = [];
  let visibleCount = 0;
  let disabledCount = 0;
  let emptyLabelCount = 0;
  let brokenHrefCount = 0;

  const linksToVerify: Array<{ text: string; tag: string; href: string }> = [];
  const linkedButtons: Array<{ name: string; link: string }> = [];
  const isThankYouPage = target.category === "thank_you";

  for (const btn of rawButtons) {
    if (btn.visible) visibleCount++;
    if (btn.disabled) disabledCount++;
    if (btn.visible && !btn.text) emptyLabelCount++;

    if (
      !btn.href ||
      btn.href.startsWith("javascript:") ||
      btn.href === "#" ||
      btn.href.startsWith("#") ||
      btn.href.startsWith("mailto:") ||
      btn.href.startsWith("tel:")
    ) {
      continue;
    }

    if (btn.href.toLowerCase().startsWith("whatsapp://")) {
      if (btn.visible) {
        linkedButtons.push({
          name: btn.text || `(link ${btn.tag})`,
          link: btn.href,
        });
      }
      continue;
    }

    try {
      const normalized = normalizeLinkForComparison(btn.href, baseUrl);
      if (
        btn.visible &&
        (normalized.startsWith("http://") || normalized.startsWith("https://"))
      ) {
        const displayName = btn.text || `(link ${btn.tag})`;
        if (!isThankYouPage && isPaymentLinkButton(normalized, displayName)) {
          linksToVerify.push({
            text: displayName,
            tag: btn.tag,
            href: normalized,
          });
        }
        linkedButtons.push({
          name: displayName,
          link: normalized,
        });
      }
    } catch {
      brokenHrefCount++;
      issues.push({
        text: btn.text || "(link button)",
        tag: btn.tag,
        href: btn.href,
        reason: "Malformed button href URL",
      });
    }
  }

  // Verify up to 8 unique button destination URLs in parallel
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
      check: await checkUrlReachabilityCached(item.href, urlCache, 5000),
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

  // Split out payment-link buttons; non-payment buttons do not trigger link errors
  const paymentButtonsFound = isThankYouPage
    ? []
    : linkedButtons.filter((b) => isPaymentLinkButton(b.link, b.name));

  const findReferenceLink = (
    group: Array<{ name: string; link: string }>,
    override?: string | null
  ): string | null => {
    if (override?.trim()) {
      try {
        return normalizeLinkForComparison(override.trim(), baseUrl);
      } catch {
        return override.trim();
      }
    }
    const counts = new Map<string, number>();
    for (const item of group) {
      counts.set(item.link, (counts.get(item.link) ?? 0) + 1);
    }
    let best: string | null = null;
    let bestCount = 0;
    for (const [link, count] of counts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        best = link;
      }
    }
    return best;
  };

  // Thank-You page validation:
  // - If at least ONE WhatsApp button/link is present, return "WhatsApp link present" with NO error.
  // - If NO WhatsApp link exists on the page, return "none" cleanly with NO error.
  let whatsappCheckStatus: ButtonAudit["whatsappCheckStatus"] = "skipped";
  let whatsappMatchedLink: string | null = null;
  let whatsappLinksFound: Array<{ name: string; link: string }> = [];
  const whatsappMismatchedButtons: MismatchedButton[] = [];
  let whatsappButtonsCount = 0;

  if (isThankYouPage) {
    const whatsappButtons = linkedButtons.filter((b) => isWhatsappLink(b.link));
    if (whatsappButtons.length === 0) {
      whatsappCheckStatus = "none";
    } else {
      whatsappLinksFound = whatsappButtons;
      whatsappButtonsCount = whatsappButtons.length;
      whatsappMatchedLink = whatsappButtons[0].link;
      whatsappCheckStatus = "all_whatsapp";
    }
  }

  // Landing/Payment page validation:
  // Check ONLY when at least one payment link is present on the page;
  // then verify all linked buttons across the whole page contain that same payment link.
  let paymentSameLinkStatus: "all_matched" | "mismatched" | "none" = "none";
  let paymentMatchedLink: string | null = null;
  const paymentMismatchedButtons: MismatchedButton[] = [];

  if (
    !isThankYouPage &&
    target.check_same_button_link === 1 &&
    paymentButtonsFound.length > 0
  ) {
    const expectedOverride =
      target.expected_button_link &&
      isPaymentLinkButton(target.expected_button_link, "")
        ? target.expected_button_link
        : null;
    paymentMatchedLink = findReferenceLink(
      paymentButtonsFound,
      expectedOverride
    );
    for (const btn of linkedButtons) {
      if (btn.link !== paymentMatchedLink) {
        paymentMismatchedButtons.push({ name: btn.name, link: btn.link });
      }
    }
    paymentSameLinkStatus =
      paymentMismatchedButtons.length === 0 ? "all_matched" : "mismatched";
  }

  // Non-payment buttons are intentionally ignored (payment-link-only validation)
  const sameLinkStatus: ButtonAudit["sameLinkStatus"] = "skipped";
  const matchedLink: string | null = null;
  const mismatchedButtons: MismatchedButton[] = [];

  return {
    total: rawButtons.length,
    visible: visibleCount,
    disabled: disabledCount,
    emptyLabel: emptyLabelCount,
    brokenHrefCount,
    sameLinkStatus,
    matchedLink,
    mismatchedButtons,
    paymentSameLinkStatus,
    paymentMatchedLink,
    paymentMismatchedButtons,
    paymentButtonsFound,
    whatsappCheckStatus,
    whatsappMatchedLink,
    whatsappLinksFound,
    whatsappMismatchedButtons,
    whatsappButtonsCount,
    buttonsFound: linkedButtons,
    issues,
  };
}

function auditTimer(
  $: cheerio.CheerioAPI,
  htmlLower: string,
  customSelector: string | null
): TimerAudit {
  const candidates = customSelector
    ? [customSelector]
    : [
        "[data-timer]",
        "[data-countdown]",
        ".elementor-countdown-wrapper",
        ".timer",
        ".countdown",
        '[class*="timer"]',
        '[class*="countdown"]',
        "[data-date]",
      ];

  let foundSel: string | null = null;
  let foundEl: ReturnType<cheerio.CheerioAPI> | null = null;
  let foundText = "";

  for (const sel of candidates) {
    const el = $(sel).first();
    if (el.length > 0) {
      const txt = el.text().replace(/\s+/g, " ").trim();
      const hasDateAttr = Boolean(
        el.attr("data-date") ||
          el.attr("data-expire") ||
          el.attr("data-end") ||
          el.attr("data-deadline")
      );
      if (txt || hasDateAttr) {
        foundSel = sel;
        foundEl = el;
        foundText = txt;
        break;
      }
    }
  }

  // Fallback: literal HH:MM or HH:MM:SS elements
  if (!foundEl) {
    const all = $("span, div, p, strong, time").toArray();
    for (const el of all) {
      const $el = $(el);
      if ($el.children().length > 2) continue;
      const txt = $el.text().replace(/\s+/g, " ").trim();
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(txt)) {
        foundSel = String($el.prop("tagName") || "span").toLowerCase();
        foundEl = $el;
        foundText = txt;
        break;
      }
    }
  }

  if (!foundEl || !foundSel) {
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

  if (/^(00:)?00:00$|^0+\s*s(ec)?$|expired/i.test(foundText)) {
    return {
      status: "expired",
      selectorUsed: foundSel,
      initialText: foundText,
      afterText: foundText,
      message: `Timer already expired ("${foundText}")`,
    };
  }

  // Inspect explicit timestamp attributes (data-date / data-expire / data-end)
  const rawDeadline =
    foundEl.attr("data-date") ||
    foundEl.attr("data-expire") ||
    foundEl.attr("data-end") ||
    foundEl.attr("data-deadline");

  if (rawDeadline) {
    const numeric = Number(rawDeadline);
    const ms = !Number.isNaN(numeric)
      ? numeric < 10_000_000_000
        ? numeric * 1000
        : numeric
      : Date.parse(rawDeadline);
    if (!Number.isNaN(ms)) {
      if (ms <= Date.now()) {
        return {
          status: "expired",
          selectorUsed: foundSel,
          initialText: foundText || rawDeadline,
          afterText: foundText || rawDeadline,
          message: `Countdown deadline expired (${new Date(ms).toISOString()})`,
        };
      }
      return {
        status: "ticking",
        selectorUsed: foundSel,
        initialText: foundText || rawDeadline,
        afterText: new Date(ms).toISOString(),
        message: `Countdown active until ${new Date(ms).toLocaleString()}`,
      };
    }
  }

  const hasTimerScript =
    htmlLower.includes("setinterval") ||
    htmlLower.includes("countdown") ||
    htmlLower.includes("evergreen") ||
    htmlLower.includes("data-evergreen");

  if (hasTimerScript || foundEl.hasClass("elementor-countdown-wrapper")) {
    return {
      status: "ticking",
      selectorUsed: foundSel,
      initialText: foundText || "(dynamic widget)",
      afterText: "Active script",
      message: `Countdown widget active (${foundText || foundSel})`,
    };
  }

  return {
    status: "frozen",
    selectorUsed: foundSel,
    initialText: foundText,
    afterText: foundText,
    message: `Static timer text "${foundText}" detected without dynamic script/deadline`,
  };
}

async function auditPaymentLinks(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  customSelector: string | null,
  urlCache: Map<string, Promise<ReachabilityResult>>
): Promise<PaymentLinkCheck[]> {
  const selector = customSelector || "a, button";
  const candidates: Array<{ label: string; rawUrl: string }> = [];

  $(selector).each((_, el) => {
    const $el = $(el);
    const label = (
      $el.text() ||
      $el.attr("aria-label") ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim();

    const href = $el.attr("href");
    const parentHref = $el.closest("a").attr("href");
    const dataUrl =
      $el.attr("data-payment-url") ||
      $el.attr("data-checkout-url") ||
      $el.attr("data-href");
    const onclickUrl = extractOnclickUrl($el.attr("onclick"));
    const rawUrl = dataUrl || href || parentHref || onclickUrl || "";

    const isSocialNonPayment = NON_PAYMENT_SOCIAL_DOMAINS.some((d) =>
      rawUrl.toLowerCase().includes(d)
    );
    if (isSocialNonPayment) return;

    const isPaymentFlag =
      $el.attr("data-payment-link") !== undefined || Boolean(customSelector);
    const matchesKeyword =
      PAYMENT_KEYWORDS.test(label) || PAYMENT_KEYWORDS.test(rawUrl);
    const matchesDomain = PAYMENT_DOMAINS.some((d) =>
      rawUrl.toLowerCase().includes(d)
    );

    if (isPaymentFlag || matchesKeyword || matchesDomain) {
      if (rawUrl && !rawUrl.startsWith("javascript:") && rawUrl !== "#") {
        candidates.push({ label: label || "Payment Button", rawUrl });
      } else if (isPaymentFlag) {
        candidates.push({ label: label || "Payment Button", rawUrl: "" });
      }
    }
  });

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

  const checked = await Promise.all(
    toCheck.map(async ({ label, resolvedUrl }) => {
      const parsed = new URL(resolvedUrl);
      const isLocalhost =
        parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      const isHttps = parsed.protocol === "https:" || isLocalhost;

      const check = await checkUrlReachabilityCached(
        resolvedUrl,
        urlCache,
        5000,
        true
      );
      const expiredMarker = EXPIRED_PAYMENT_MARKERS.find((m) =>
        check.bodySnippet.includes(m)
      );

      let error: string | null = null;
      const isHardHttpFailure =
        check.statusCode !== null &&
        (check.statusCode === 404 ||
          check.statusCode === 410 ||
          check.statusCode >= 500);
      if (!isHttps) {
        error = "Insecure HTTP payment link (must use HTTPS)";
      } else if (expiredMarker) {
        error = `Payment gateway reports "${expiredMarker}"`;
      } else if (isHardHttpFailure) {
        error = `Payment link failed with HTTP ${check.statusCode}`;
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
  target: CrawlTarget,
  runId: number,
  urlCache: Map<string, Promise<ReachabilityResult>>,
  perfThresholdMs: number,
  requestTimeoutMs: number,
  jobSignal: AbortSignal,
  jobDeadlineAtMs = Date.now() + 48000
): Promise<Omit<CrawlResultRecord, "id" | "checked_at">> {
  const expectedSet = parseExpectedStatuses(target.expected_statuses);
  const maxAttempts = 1 + DEFAULT_MAX_RETRIES;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startMs = Date.now();

    try {
      const response = await fetch(target.url, {
        method: "GET",
        redirect: "follow",
        signal: buildCombinedSignal(requestTimeoutMs, jobSignal),
        headers: {
          "User-Agent": USER_AGENT,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      const ttfbMs = Date.now() - startMs;

      const statusCode = response.status;
      const finalUrl = response.url || target.url;
      const expectedOk = expectedSet.has(statusCode);

      if (
        !expectedOk &&
        isRetryableHttpStatus(statusCode) &&
        attempt < maxAttempts &&
        !jobSignal.aborted
      ) {
        await response.body?.cancel().catch(() => {});
        const retryDelayMs = computeFullJitterBackoffMs(
          attempt - 1,
          PRIMARY_RETRY_BASE_MS,
          PRIMARY_RETRY_MAX_MS,
          response.headers.get("retry-after"),
          jobDeadlineAtMs - Date.now()
        );
        if (retryDelayMs !== null && (await sleepWithSignal(retryDelayMs, jobSignal))) {
          continue;
        }
      }

      const pageLoaded = statusCode < 400;
      const contentType = response.headers.get("content-type") || "";
      const maybeHtml =
        contentType.includes("text/html") ||
        contentType === "" ||
        contentType.includes("application/xhtml");

      const html = maybeHtml
        ? await readBodyWithByteLimit(response, 512 * 1024)
        : (await response.body?.cancel().catch(() => {}), "");
      const isHtmlPage =
        maybeHtml &&
        (contentType.includes("text/html") || /<html|<body|<div|<head|<script/i.test(html));
      const parseStart = Date.now();
      const htmlLower = html.toLowerCase();

      const errorMessages: string[] = [];
      if (!expectedOk) {
        const retrySuffix =
          attempt > 1
            ? ` (failed after ${attempt - 1} ${attempt - 1 === 1 ? "retry" : "retries"})`
            : "";
        errorMessages.push(
          `Expected HTTP [${target.expected_statuses}] but got ${describeHttpStatus(statusCode)}${retrySuffix}`
        );
      }

      if (expectedOk && ttfbMs > perfThresholdMs) {
        errorMessages.push(
          `High page loading time: ${ttfbMs}ms (limit: ${perfThresholdMs}ms)`
        );
      }

      const antiBotHit = ANTI_BOT_MARKERS.find((m) => htmlLower.includes(m));
      if (antiBotHit && !expectedOk) {
        errorMessages.push(
          `Blocked by anti-bot/CAPTCHA challenge ("${antiBotHit}")`
        );
      }

      const parsedFinalUrl = new URL(finalUrl);
      const isHttpsPage =
        parsedFinalUrl.protocol === "https:" ||
        parsedFinalUrl.hostname === "localhost" ||
        parsedFinalUrl.hostname === "127.0.0.1";
      const redirected =
        finalUrl.replace(/\/+$/, "") !== target.url.replace(/\/+$/, "");

      const $ = cheerio.load(html);
      const dclMs = Date.now() - startMs;

      const consoleErrors: string[] = [];
      const failedRequests: Array<{ url: string; status: number }> = [];
      const slowRequests: Array<{
        url: string;
        durationMs: number;
        resourceType: string;
      }> = [];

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

      let buttons = defaultButtons;
      let timer = defaultTimer;
      let paymentLinks: PaymentLinkCheck[] = [];

      if (isHtmlPage) {
        const title = $("title").first().text().trim() || null;
        const hasDescription = Boolean(
          $('meta[name="description"]').attr("content")?.trim()
        );
        const robotsContent =
          $('meta[name="robots"]').attr("content")?.trim() || null;
        const hasNoindex = Boolean(
          robotsContent?.toLowerCase().includes("noindex")
        );
        const canonicalUrl =
          $('link[rel="canonical"]').attr("href")?.trim() || null;

        const h1Els = $("h1").toArray();
        const h1Texts = h1Els
          .map((el) => $(el).text().replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .slice(0, 5);

        const imgs = $("img").toArray();
        const emptyImageSrcCount = imgs.filter(
          (img) => !$(img).attr("src")?.trim()
        ).length;
        const missingAltCount = imgs.filter(
          (img) => !$(img).attr("alt")?.trim()
        ).length;

        const hasOgTags = Boolean(
          $('meta[property="og:title"]').attr("content") &&
            $('meta[property="og:description"]').attr("content")
        );
        const hasTwitterTags = Boolean(
          $('meta[name="twitter:card"]').attr("content") ||
            $('meta[name="twitter:title"]').attr("content")
        );

        let requiredTextMatched: boolean | null = null;
        if (target.required_text) {
          const bodyText = $("body").text().toLowerCase();
          requiredTextMatched = bodyText.includes(
            target.required_text.toLowerCase()
          );
          if (!requiredTextMatched && expectedOk) {
            errorMessages.push(
              `Required keyword "${target.required_text}" was not found on the page`
            );
          }
        }

        // Gather sample internal/external anchors & static asset links
        const internalCandidates: Array<{ url: string; text: string }> = [];
        const externalCandidates: Array<{ url: string; text: string }> = [];
        const seenAnchors = new Set<string>();

        $("a[href]").each((_, el) => {
          const href = $(el).attr("href")?.trim();
          if (
            !href ||
            href.startsWith("#") ||
            href.startsWith("mailto:") ||
            href.startsWith("tel:") ||
            href.startsWith("javascript:")
          ) {
            return;
          }
          try {
            const resolved = new URL(href, finalUrl);
            if (
              resolved.protocol !== "http:" &&
              resolved.protocol !== "https:"
            ) {
              return;
            }
            const abs = resolved.toString();
            if (seenAnchors.has(abs)) return;
            seenAnchors.add(abs);
            const txt = $(el).text().replace(/\s+/g, " ").trim().slice(0, 60);
            if (resolved.origin === parsedFinalUrl.origin) {
              if (internalCandidates.length < 5) {
                internalCandidates.push({ url: abs, text: txt || abs });
              }
            } else if (externalCandidates.length < 3) {
              externalCandidates.push({ url: abs, text: txt || abs });
            }
          } catch {
            // ignore malformed
          }
        });

        const assetCandidates: Array<{ url: string; type: string }> = [];
        $('link[rel="stylesheet"][href], script[src]').each((_, el) => {
          if (assetCandidates.length >= 4) return;
          const raw = $(el).attr("href") || $(el).attr("src");
          if (!raw) return;
          try {
            const abs = new URL(raw, finalUrl).toString();
            if (abs.startsWith("http")) {
              assetCandidates.push({
                url: abs,
                type: el.tagName === "script" ? "script" : "stylesheet",
              });
            }
          } catch {
            // ignore
          }
        });

        const [
          buttonsRes,
          paymentsRes,
          internalChecks,
          externalChecks,
          assetChecks,
        ] = expectedOk
          ? await Promise.all([
              target.check_buttons === 1 || target.category === "thank_you"
                ? auditButtons($, finalUrl, target, urlCache)
                : Promise.resolve(defaultButtons),
              target.check_payment_links === 1 && target.category !== "thank_you"
                ? auditPaymentLinks($, finalUrl, target.payment_selector, urlCache)
                : Promise.resolve([] as PaymentLinkCheck[]),
              Promise.all(
                internalCandidates.map(async (item) => ({
                  item,
                  check: await checkUrlReachabilityCached(
                    item.url,
                    urlCache,
                    4500
                  ),
                }))
              ),
              Promise.all(
                externalCandidates.map(async (item) => ({
                  item,
                  check: await checkUrlReachabilityCached(
                    item.url,
                    urlCache,
                    4500
                  ),
                }))
              ),
              Promise.all(
                assetCandidates.map(async (asset) => ({
                  asset,
                  check: await checkUrlReachabilityCached(
                    asset.url,
                    urlCache,
                    4500
                  ),
                }))
              ),
            ])
          : [defaultButtons, [], [], [], []];

        buttons = buttonsRes;
        paymentLinks = paymentsRes;
        timer =
          target.check_timers === 1 && expectedOk
            ? auditTimer($, htmlLower, target.timer_selector)
            : defaultTimer;

        for (const { asset, check } of assetChecks) {
          if (check.statusCode && check.statusCode >= 400) {
            failedRequests.push({ url: asset.url, status: check.statusCode });
          }
          if (check.durationMs > 1500) {
            slowRequests.push({
              url: asset.url,
              durationMs: check.durationMs,
              resourceType: asset.type,
            });
          }
        }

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

        const seoIssues: SeoIssue[] = [];
        let seoScore = 100;

        if (!title) {
          seoScore -= 18;
          seoIssues.push({
            check: "Missing <title>",
            severity: "critical",
            message: "Page has no <title> tag or title is empty.",
            fix: "Add a unique 50–60 character <title> inside <head>.",
          });
        }
        if (!hasDescription) {
          seoScore -= 14;
          seoIssues.push({
            check: "Missing Meta Description",
            severity: "warning",
            message: 'Missing <meta name="description"> tag.',
            fix: "Add a concise 140–160 character meta description.",
          });
        }
        if (h1Els.length === 0) {
          seoScore -= 15;
          seoIssues.push({
            check: "Missing H1 Heading",
            severity: "critical",
            message: "No <h1> heading found on the page.",
            fix: "Add one clear primary <h1> heading describing the page.",
          });
        } else if (h1Els.length > 1) {
          seoScore -= 8;
          seoIssues.push({
            check: "Multiple H1 Headings",
            severity: "warning",
            message: `Found ${h1Els.length} <h1> headings on this page.`,
            fix: "Keep a single primary <h1> heading and use <h2>–<h6> for subsections.",
          });
        }
        if (!canonicalUrl) {
          seoScore -= 10;
          seoIssues.push({
            check: "Missing Canonical URL",
            severity: "warning",
            message: 'Missing <link rel="canonical"> tag.',
            fix: "Add a self-referencing canonical link tag.",
          });
        }
        if (hasNoindex) {
          seoScore -= 12;
          seoIssues.push({
            check: "Noindex Robots Directive",
            severity: "warning",
            message: `Robots meta directive contains noindex ("${robotsContent}").`,
            fix: "Remove noindex if this page should be indexed.",
          });
        }
        if (missingAltCount > 0) {
          seoScore -= Math.min(12, missingAltCount * 2);
          seoIssues.push({
            check: "Missing Image Alt Text",
            severity: "info",
            message: `${missingAltCount} image(s) are missing alt text.`,
            fix: "Add descriptive alt attributes to informative <img> elements.",
          });
        }
        if (!hasOgTags) {
          seoScore -= 6;
          seoIssues.push({
            check: "Incomplete Open Graph Tags",
            severity: "info",
            message: "Missing og:title or og:description metadata.",
            fix: "Add og:title and og:description meta tags.",
          });
        }
        if (!hasTwitterTags) {
          seoScore -= 5;
          seoIssues.push({
            check: "Missing Twitter Card Tags",
            severity: "info",
            message: "No twitter:card or twitter:title metadata detected.",
            fix: 'Add <meta name="twitter:card" content="summary_large_image">.',
          });
        }
        if (brokenInternalLinks.length > 0) {
          seoScore -= Math.min(15, brokenInternalLinks.length * 5);
          seoIssues.push({
            check: "Broken Internal Links",
            severity: "critical",
            message: `${brokenInternalLinks.length} internal link(s) failed reachability checks.`,
            fix: "Update or remove broken internal href URLs.",
          });
        }
        if (brokenExternalLinks.length > 0) {
          seoScore -= Math.min(10, brokenExternalLinks.length * 4);
          seoIssues.push({
            check: "Broken External Links",
            severity: "warning",
            message: `${brokenExternalLinks.length} external link(s) returned errors.`,
            fix: "Verify or replace failing external links.",
          });
        }

        const failedAssetsForCode = assetChecks
          .filter(({ check }) => !check.ok)
          .map(({ asset, check }) => ({
            url: asset.url,
            status: check.statusCode,
            resourceType: asset.type,
            error: check.error,
          }));

        const codeAnalysis: CodeAnalysisAudit = analyzePageCode({
          $,
          html,
          pageUrl: finalUrl,
          isHttps: isHttpsPage,
          failedAssets: failedAssetsForCode,
          brokenLinks: [...brokenInternalLinks, ...brokenExternalLinks],
          buttonIssues: buttons.issues,
        });

        meta = {
          title,
          hasDescription,
          hasNoindex,
          redirected,
          isHttps: isHttpsPage,
          emptyImageSrcCount,
          requiredTextMatched,
          canonicalUrl,
          h1Count: h1Els.length,
          h1Texts,
          missingAltCount,
          robotsContent,
          hasOgTags,
          hasTwitterTags,
          brokenInternalLinks,
          brokenExternalLinks,
          seoScore: Math.max(0, Math.min(100, seoScore)),
          seoIssues,
          codeAnalysis,
        };

        if (buttons.whatsappCheckStatus === "missing_whatsapp") {
          errorMessages.push("No WhatsApp link found on Thank-You page");
        }

        if (buttons.paymentSameLinkStatus === "mismatched") {
          const details = (buttons.paymentMismatchedButtons || [])
            .map((m) => `"${m.name}" -> ${m.link}`)
            .join("; ");
          errorMessages.push(
            `Payment links do NOT all match (${buttons.paymentMatchedLink} expected; false button(s): ${details})`
          );
        }

        const brokenPayments = paymentLinks.filter((p) => !p.ok);
        for (const bp of brokenPayments) {
          errorMessages.push(
            `Payment link "${bp.label}" failed: ${bp.error || bp.statusCode}`
          );
        }
      } else {
        // Even if the response wasn't HTML, still populate codeAnalysis cleanly
        meta.codeAnalysis = {
          score: pageLoaded ? 100 : 0,
          status: pageLoaded ? "clean" : "issues_found",
          totalIssues: pageLoaded ? 0 : 1,
          criticalCount: pageLoaded ? 0 : 1,
          warningCount: 0,
          infoCount: 0,
          stats: {
            htmlLines: 0,
            htmlBytes: Buffer.byteLength(html, "utf8"),
            scriptTags: 0,
            styleTags: 0,
            stylesheetLinks: 0,
            imageTags: 0,
            anchorTags: 0,
            formTags: 0,
            duplicateIds: 0,
          },
          issues: pageLoaded
            ? []
            : [
                {
                  id: "code-http-err",
                  category: "html",
                  severity: "critical",
                  title: `Page Returned ${describeHttpStatus(statusCode)} (No Inspectable HTML)`,
                  line: null,
                  brokenCode: `GET ${target.url} -> HTTP ${statusCode} (${contentType || "unknown content-type"})`,
                  reason: `Server responded with ${describeHttpStatus(statusCode)} instead of valid HTML content.`,
                  solution:
                    "Check web server routing, permalink rules, or server logs for this URL.",
                  fixedCode: null,
                },
              ],
        };
      }

      const loadEventMs = Date.now() - parseStart + ttfbMs;
      const performance: PerformanceAudit = {
        domContentLoadedMs: dclMs,
        loadEventMs,
        fcpMs: null,
        lcpMs: null,
        clsScore: null,
        slowRequests: slowRequests.slice(0, 10),
      };

      const overallStatus: "pass" | "warning" | "fail" =
        errorMessages.length > 0 ? "fail" : "pass";

      return {
        run_id: runId,
        target_id: target.id,
        target_name: target.name,
        url: target.url,
        page_loaded: pageLoaded,
        status_code: statusCode,
        expected_ok: expectedOk,
        overall_status: overallStatus,
        response_time_ms: ttfbMs,
        final_url: finalUrl,
        console_errors: consoleErrors,
        failed_requests: failedRequests.slice(0, 15),
        buttons,
        timer,
        payment_links: paymentLinks,
        meta,
        performance,
        error_messages: errorMessages,
      };
    } catch (err) {
      if (attempt < maxAttempts && !jobSignal.aborted) {
        const retryDelayMs = computeFullJitterBackoffMs(
          attempt - 1,
          PRIMARY_RETRY_BASE_MS,
          PRIMARY_RETRY_MAX_MS,
          null,
          jobDeadlineAtMs - Date.now()
        );
        if (retryDelayMs !== null && (await sleepWithSignal(retryDelayMs, jobSignal))) {
          continue;
        }
      }
      const errText = formatTimeoutOrNetworkError(err, requestTimeoutMs);
      const retrySuffix =
        attempt > 1
          ? ` (after ${attempt - 1} ${attempt - 1 === 1 ? "retry" : "retries"})`
          : "";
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
        console_errors: [],
        failed_requests: [],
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
          codeAnalysis: {
            score: 0,
            status: "issues_found",
            totalIssues: 1,
            criticalCount: 1,
            warningCount: 0,
            infoCount: 0,
            stats: {
              htmlLines: 0,
              htmlBytes: 0,
              scriptTags: 0,
              styleTags: 0,
              stylesheetLinks: 0,
              imageTags: 0,
              anchorTags: 0,
              formTags: 0,
              duplicateIds: 0,
            },
            issues: [
              {
                id: "code-fetch-failed",
                category: "html",
                severity: "critical",
                title: `Page Failed to Load (${errText}${retrySuffix})`,
                line: null,
                brokenCode: `GET ${target.url} -> ${errText}${retrySuffix}`,
                reason:
                  "HTML source code could not be downloaded because the request failed or timed out across all retries.",
                solution:
                  "Verify DNS, SSL certificate, server uptime, and firewall rules allowing crawler traffic.",
                fixedCode: null,
              },
            ],
          },
        },
        performance: {
          domContentLoadedMs: null,
          loadEventMs: null,
          fcpMs: null,
          lcpMs: null,
          clsScore: null,
          slowRequests: [],
        },
        error_messages: [`Page failed to load: ${errText}${retrySuffix}`],
      };
    }
  }

  throw new Error("Unexpected retry loop exit");
}

export async function runFullCrawl(
  triggerSource = "self_crawler",
  targetId?: number,
  targetIds?: number[]
): Promise<{
  runId: number;
  results: CrawlResultRecord[];
  passedCount: number;
  failedCount: number;
  telegramSent: boolean;
  emailSent: boolean;
  emailReason?: string;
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
    `[WebQA Self-Crawler] DB mode: ${dbMode} | Targets: ${targets.length} | Trigger: ${triggerSource}`
  );
  const [perfThresholdMs, requestTimeoutMs] = await Promise.all([
    getPerfThresholdMs(),
    getRequestTimeoutMs(),
  ]);
  const runId = await createCrawlRun(triggerSource, targets.length);
  const jobDeadlineMs = 48000;
  const jobDeadlineAtMs = Date.now() + jobDeadlineMs;
  const jobDeadlineSignal = AbortSignal.timeout(jobDeadlineMs);

  const orderedResults: Array<Omit<CrawlResultRecord, "id" | "checked_at">> =
    new Array(targets.length);
  let passedCount = 0;
  let failedCount = 0;

  try {
    const urlCache = new Map<string, Promise<ReachabilityResult>>();
    const concurrency = Math.min(10, Math.max(1, targets.length));
    let nextIndex = 0;

    const worker = async () => {
      while (true) {
        const idx = nextIndex++;
        if (idx >= targets.length) break;
        orderedResults[idx] = await crawlSingleTarget(
          targets[idx],
          runId,
          urlCache,
          perfThresholdMs,
          requestTimeoutMs,
          jobDeadlineSignal,
          jobDeadlineAtMs
        );
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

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
    console.error("[WebQA Self-Crawler] Telegram error:", err);
  }

  let emailSent = false;
  let emailReason: string | undefined;
  try {
    const mail = await sendEmailReport({
      runId,
      triggerSource,
      results: savedResults,
    });
    emailSent = mail.sent;
    emailReason = mail.reason;
    if (mail.sent) {
      console.log(
        `[WebQA Self-Crawler] Email sent via ${mail.provider.toUpperCase()} to ${mail.to}`
      );
    } else if (mail.reason) {
      console.warn(
        `[WebQA Self-Crawler] Email skipped (${mail.provider}): ${mail.reason}`
      );
    }
  } catch (err) {
    emailReason = err instanceof Error ? err.message : "Email send error";
    console.error("[WebQA Self-Crawler] Email failed:", err);
  }

  return {
    runId,
    results: savedResults,
    passedCount,
    failedCount,
    telegramSent,
    emailSent,
    emailReason,
  };
}

export interface LiveCodeAnalysisResponse {
  url: string;
  finalUrl: string;
  statusCode: number;
  responseTimeMs: number;
  title: string | null;
  codeAnalysis: CodeAnalysisAudit;
}

/**
 * Fetches a single URL on demand using the crawler's retry-with-backoff fetch logic
 * and performs complete HTML/JS/CSS/Asset/Link code analysis.
 */
export async function analyzeUrlCodeLive(
  rawUrl: string
): Promise<LiveCodeAnalysisResponse> {
  const normalizedUrl = new URL(rawUrl).toString();
  const timeoutMs = await getRequestTimeoutMs();
  const jobSignal = AbortSignal.timeout(25000);
  const maxAttempts = 1 + DEFAULT_MAX_RETRIES;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startMs = Date.now();
    try {
      const res = await fetch(normalizedUrl, {
        method: "GET",
        redirect: "follow",
        signal: buildCombinedSignal(timeoutMs, jobSignal),
        headers: {
          "User-Agent": USER_AGENT,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      const responseTimeMs = Date.now() - startMs;

      if (
        !res.ok &&
        isRetryableHttpStatus(res.status) &&
        attempt < maxAttempts &&
        !jobSignal.aborted
      ) {
        await res.body?.cancel().catch(() => {});
        const delay = computeFullJitterBackoffMs(
          attempt - 1,
          PRIMARY_RETRY_BASE_MS,
          PRIMARY_RETRY_MAX_MS,
          res.headers.get("retry-after")
        );
        if (delay !== null && (await sleepWithSignal(delay, jobSignal))) {
          continue;
        }
      }

      const finalUrl = res.url || normalizedUrl;
      const html = await readBodyWithByteLimit(res, 512 * 1024);
      const $ = cheerio.load(html);
      const parsedFinal = new URL(finalUrl);
      const isHttps =
        parsedFinal.protocol === "https:" ||
        parsedFinal.hostname === "localhost" ||
        parsedFinal.hostname === "127.0.0.1";

      const urlCache = new Map<string, Promise<ReachabilityResult>>();
      const assetCandidates: Array<{ url: string; type: string }> = [];
      $('link[rel="stylesheet"][href], script[src], img[src]').each((_, el) => {
        if (assetCandidates.length >= 10) return;
        const raw = $(el).attr("href") || $(el).attr("src");
        if (!raw) return;
        try {
          const abs = new URL(raw, finalUrl).toString();
          if (abs.startsWith("http")) {
            assetCandidates.push({
              url: abs,
              type:
                el.tagName === "script"
                  ? "script"
                  : el.tagName === "img"
                    ? "image"
                    : "stylesheet",
            });
          }
        } catch {
          // ignore
        }
      });

      const linkCandidates: Array<{ url: string; text: string }> = [];
      $("a[href]").each((_, el) => {
        if (linkCandidates.length >= 8) return;
        const raw = $(el).attr("href");
        if (!raw || raw.startsWith("#") || raw.startsWith("javascript:") || raw.startsWith("mailto:") || raw.startsWith("tel:")) {
          return;
        }
        try {
          const abs = new URL(raw, finalUrl).toString();
          if (abs.startsWith("http")) {
            linkCandidates.push({
              url: abs,
              text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 60) || abs,
            });
          }
        } catch {
          // ignore
        }
      });

      const [assetChecks, linkChecks] = await Promise.all([
        Promise.all(
          assetCandidates.map(async (asset) => ({
            asset,
            check: await checkUrlReachabilityCached(asset.url, urlCache, 4000, false, jobSignal),
          }))
        ),
        Promise.all(
          linkCandidates.map(async (item) => ({
            item,
            check: await checkUrlReachabilityCached(item.url, urlCache, 4000, false, jobSignal),
          }))
        ),
      ]);

      const failedAssets = assetChecks
        .filter(({ check }) => !check.ok)
        .map(({ asset, check }) => ({
          url: asset.url,
          status: check.statusCode,
          resourceType: asset.type,
          error: check.error,
        }));

      const brokenLinks: BrokenLinkItem[] = linkChecks
        .filter(({ check }) => !check.ok)
        .map(({ item, check }) => ({
          url: item.url,
          text: item.text,
          status: check.statusCode,
          error: check.error,
        }));

      const codeAnalysis = analyzePageCode({
        $,
        html,
        pageUrl: finalUrl,
        isHttps,
        failedAssets,
        brokenLinks,
      });

      const title = $("title").first().text().trim() || null;

      return {
        url: normalizedUrl,
        finalUrl,
        statusCode: res.status,
        responseTimeMs,
        title,
        codeAnalysis,
      };
    } catch (err) {
      if (attempt < maxAttempts && !jobSignal.aborted) {
        const delay = computeFullJitterBackoffMs(
          attempt - 1,
          PRIMARY_RETRY_BASE_MS,
          PRIMARY_RETRY_MAX_MS,
          null
        );
        if (delay !== null && (await sleepWithSignal(delay, jobSignal))) {
          continue;
        }
      }
      throw new Error(formatTimeoutOrNetworkError(err, timeoutMs));
    }
  }

  throw new Error("Unable to fetch page for code analysis.");
}
