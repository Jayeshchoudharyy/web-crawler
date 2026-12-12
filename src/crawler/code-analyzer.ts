import vm from "node:vm";
import type * as cheerio from "cheerio";
import type {
  BrokenLinkItem,
  ButtonIssue,
  CodeAnalysisAudit,
  CodeAnalysisIssue,
  CodeAnalysisStats,
} from "@/types/crawler";

export interface CodeAnalyzerInput {
  $: cheerio.CheerioAPI;
  html: string;
  pageUrl: string;
  isHttps: boolean;
  failedAssets?: Array<{
    url: string;
    status: number | null;
    resourceType?: string;
    error?: string | null;
  }>;
  brokenLinks?: BrokenLinkItem[];
  buttonIssues?: ButtonIssue[];
}

function clipCode(raw: string, maxLen = 280): string {
  const clean = raw.replace(/\r\n/g, "\n").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}

function buildLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLine(lineStarts: number[], offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return hi + 1;
}

function findLineForNeedle(
  html: string,
  lineStarts: number[],
  needles: string[],
  minOffset = 0
): { line: number | null; nextOffset: number } {
  for (const needle of needles) {
    if (!needle) continue;
    const idx = html.indexOf(needle, minOffset);
    if (idx !== -1) {
      return {
        line: offsetToLine(lineStarts, idx),
        nextOffset: idx + needle.length,
      };
    }
    const fallbackIdx = html.indexOf(needle);
    if (fallbackIdx !== -1) {
      return {
        line: offsetToLine(lineStarts, fallbackIdx),
        nextOffset: fallbackIdx + needle.length,
      };
    }
  }
  return { line: null, nextOffset: minOffset };
}

function serializeOuterTag(
  $: cheerio.CheerioAPI,
  el: ReturnType<cheerio.CheerioAPI>[number]
): string {
  const rendered = $.html(el);
  return clipCode(rendered || "");
}

function findSnippetNearLine(text: string, errorLineZeroBased: number): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = Math.max(0, errorLineZeroBased - 1);
  const end = Math.min(lines.length, errorLineZeroBased + 2);
  return clipCode(
    lines
      .slice(start, end)
      .map((l, idx) => `${start + idx + 1}: ${l}`)
      .join("\n"),
    300
  );
}

/**
 * Inspects rendered/raw HTML, inline JavaScript syntax (compile-only via `node:vm`),
 * JSON-LD payloads, inline `<style>` CSS syntax, failed external assets, broken links,
 * empty image sources, and mixed-content bugs.
 * Reports ONLY real code bugs and broken resources (no cosmetic/informational tips).
 */
export function analyzePageCode({
  $,
  html,
  pageUrl,
  isHttps,
  failedAssets = [],
  brokenLinks = [],
  buttonIssues = [],
}: CodeAnalyzerInput): CodeAnalysisAudit {
  const issues: CodeAnalysisIssue[] = [];
  const lineStarts = buildLineStarts(html);
  let issueSeq = 1;

  const pushIssue = (issue: Omit<CodeAnalysisIssue, "id">) => {
    issues.push({ id: `code-${issueSeq++}`, ...issue });
  };

  // 1. Inline JavaScript syntax errors & JSON/JSON-LD parse bugs & mixed-content <script>
  const scriptEls = $("script").toArray();
  let scriptCursor = 0;
  for (const el of scriptEls) {
    const $el = $(el);
    const src = $el.attr("src")?.trim() || "";
    const type = ($el.attr("type") || "").toLowerCase().trim();
    const body = $el.html() || "";

    if (src) {
      const loc = findLineForNeedle(html, lineStarts, [src], scriptCursor);
      scriptCursor = loc.nextOffset;

      if (isHttps && src.toLowerCase().startsWith("http://")) {
        const snippet = serializeOuterTag($, el);
        pushIssue({
          category: "security",
          severity: "critical",
          title: "Mixed Content Bug: Blocked HTTP <script> on HTTPS Page",
          line: loc.line,
          brokenCode: snippet,
          reason:
            "Browsers block active HTTP scripts on HTTPS pages, breaking interactive page scripts.",
          solution: "Update the script src from http:// to https://.",
          fixedCode: snippet.replace(/http:\/\//gi, "https://"),
        });
      }
      continue;
    }

    if (!body.trim()) continue;

    const firstBodyLine = body.trim().split("\n")[0]?.slice(0, 60) || "";
    const scriptLoc = findLineForNeedle(
      html,
      lineStarts,
      [firstBodyLine, "<script"],
      scriptCursor
    );
    scriptCursor = scriptLoc.nextOffset;

    if (type === "application/ld+json" || type === "application/json") {
      try {
        JSON.parse(body);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
        pushIssue({
          category: "javascript",
          severity: "critical",
          title: `JSON Syntax Bug in <script type="${type}">`,
          line: scriptLoc.line,
          brokenCode: clipCode(body, 260),
          reason: `Structured JSON failed parsing (${msg}) and will crash or be discarded by parsers.`,
          solution:
            "Remove trailing commas, wrap keys in double quotes, and escape inner quotes.",
          fixedCode:
            '{\n  "@context": "https://schema.org",\n  "@type": "WebPage",\n  "name": "Page Title"\n}',
        });
      }
      continue;
    }

    const isClassicJs =
      type === "" ||
      type === "text/javascript" ||
      type === "application/javascript";
    if (isClassicJs) {
      try {
        // Compile-only syntax check using V8; never executes page script.
        new vm.Script(body, { filename: "inline-script.js" });
      } catch (err) {
        const syntaxErr = err instanceof Error ? err.message : "Syntax error";
        const stackMatch =
          err instanceof Error && err.stack
            ? err.stack.match(/inline-script\.js:(\d+)/)
            : null;
        const innerLine = stackMatch ? Math.max(1, Number(stackMatch[1])) : 1;
        const absLine =
          scriptLoc.line !== null ? scriptLoc.line + innerLine - 1 : null;
        pushIssue({
          category: "javascript",
          severity: "critical",
          title: `JavaScript SyntaxError: ${syntaxErr}`,
          line: absLine,
          brokenCode: findSnippetNearLine(body, innerLine - 1),
          reason: `The JS parser threw a SyntaxError (${syntaxErr}), causing this script block to fail completely.`,
          solution:
            "Fix unclosed brackets/parentheses, unexpected tokens, or missing quotes on the highlighted line.",
          fixedCode: null,
        });
      }
    }
  }

  // 2. Broken CSS braces in inline <style> blocks
  const styleEls = $("style").toArray();
  let styleCursor = 0;
  for (const el of styleEls) {
    const css = $(el).html() || "";
    if (!css.trim()) continue;
    const styleLoc = findLineForNeedle(
      html,
      lineStarts,
      [css.trim().split("\n")[0]?.slice(0, 50) || "", "<style"],
      styleCursor
    );
    styleCursor = styleLoc.nextOffset;

    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
    let balance = 0;
    for (let i = 0; i < cleanCss.length; i++) {
      if (cleanCss[i] === "{") balance++;
      else if (cleanCss[i] === "}") balance--;
      if (balance < 0) break;
    }
    if (balance !== 0) {
      pushIssue({
        category: "css",
        severity: "critical",
        title: "Broken CSS: Unbalanced Braces in <style>",
        line: styleLoc.line,
        brokenCode: clipCode(css, 240),
        reason:
          balance > 0
            ? `${balance} opening '{' brace(s) are never closed with '}', breaking subsequent CSS rules.`
            : "Found an extra closing '}' brace that terminates stylesheet rules prematurely.",
        solution: "Ensure every opening '{' has a matching closing '}' in the <style> tag.",
        fixedCode: balance > 0 ? `${clipCode(css, 200)}\n}` : clipCode(css, 200),
      });
    }
  }

  // 3. Broken external scripts, stylesheets & assets (4xx/5xx/unreachable)
  const reportedAssetUrls = new Set<string>();
  for (const asset of failedAssets) {
    if (reportedAssetUrls.has(asset.url)) continue;
    reportedAssetUrls.add(asset.url);
    const shortNeedle = asset.url.replace(/^https?:\/\/[^/]+/, "") || asset.url;
    const loc = findLineForNeedle(html, lineStarts, [asset.url, shortNeedle]);
    const matchingEl = $(
      `script[src="${asset.url}"], link[href="${asset.url}"], img[src="${asset.url}"]`
    ).first();
    const brokenSnippet =
      matchingEl.length > 0
        ? serializeOuterTag($, matchingEl.get(0)!)
        : `<resource url="${asset.url}" />`;
    const statusLabel = asset.status
      ? `HTTP ${asset.status}`
      : asset.error || "unreachable";

    pushIssue({
      category: "assets",
      severity: "critical",
      title: `Broken ${asset.resourceType || "External"} Asset (${statusLabel})`,
      line: loc.line,
      brokenCode: brokenSnippet,
      reason: `Referenced asset "${asset.url}" failed to load (${statusLabel}).`,
      solution:
        "Restore the missing asset on the server/CDN or update the tag's src/href to the valid file URL.",
      fixedCode: `<!-- Fix broken ${statusLabel} URL -->\n${brokenSnippet}`,
    });
  }

  // 4. Broken <img> tags (empty/missing src or mixed content HTTP image)
  const imgEls = $("img").toArray();
  let imgCursor = 0;
  let emptyImgShown = 0;
  for (const el of imgEls) {
    const $el = $(el);
    const src = ($el.attr("src") || "").trim();
    const dataSrc = (
      $el.attr("data-src") ||
      $el.attr("data-lazy-src") ||
      ""
    ).trim();
    const snippet = serializeOuterTag($, el);
    const loc = findLineForNeedle(
      html,
      lineStarts,
      [src || dataSrc || snippet.slice(0, 40)],
      imgCursor
    );
    imgCursor = loc.nextOffset;

    if (!src && !dataSrc && !$el.attr("srcset")) {
      if (emptyImgShown < 6) {
        emptyImgShown++;
        pushIssue({
          category: "assets",
          severity: "critical",
          title: "Broken <img> Tag (Empty/Missing src)",
          line: loc.line,
          brokenCode: snippet,
          reason:
            "This <img> tag has no valid image source (src/data-src/srcset), resulting in a broken image.",
          solution: "Provide a valid image URL in src or remove the unused <img> tag.",
          fixedCode: snippet.includes("src=")
            ? snippet.replace(/src=["']\s*["']/i, 'src="/images/image.webp"')
            : snippet.replace(/<img\b/i, '<img src="/images/image.webp"'),
        });
      }
    } else if (isHttps && src.toLowerCase().startsWith("http://")) {
      pushIssue({
        category: "security",
        severity: "warning",
        title: "Mixed Content Bug: HTTP <img> on HTTPS Page",
        line: loc.line,
        brokenCode: snippet,
        reason:
          "Loading an image over http:// on an HTTPS page triggers browser mixed-content errors.",
        solution: "Change http:// to https:// in the image URL.",
        fixedCode: snippet.replace(/http:\/\//gi, "https://"),
      });
    }
  }

  // 5. Broken links & failed button destinations
  for (const bl of brokenLinks.slice(0, 8)) {
    const loc = findLineForNeedle(html, lineStarts, [bl.url]);
    const matchingAnchor = $(`a[href*="${bl.url.replace(/"/g, "")}"]`).first();
    const snippet =
      matchingAnchor.length > 0
        ? serializeOuterTag($, matchingAnchor.get(0)!)
        : `<a href="${bl.url}">${bl.text || "Link"}</a>`;
    pushIssue({
      category: "links",
      severity: "critical",
      title: `Broken Link Bug (${bl.status ? `HTTP ${bl.status}` : bl.error || "unreachable"})`,
      line: loc.line,
      brokenCode: snippet,
      reason: `Link "${bl.url}" returned ${bl.status ?? bl.error ?? "an error"} when checked.`,
      solution: "Fix or replace the broken URL in href, or remove the dead link.",
      fixedCode: `<!-- Update dead href (${bl.status ?? "error"}) to a live URL -->\n${snippet}`,
    });
  }

  for (const bi of buttonIssues.slice(0, 6)) {
    if (!bi.href) continue;
    const loc = findLineForNeedle(html, lineStarts, [bi.href]);
    pushIssue({
      category: "links",
      severity: "critical",
      title: `Broken Button Destination (${bi.reason})`,
      line: loc.line,
      brokenCode: `<${bi.tag} href="${bi.href}">${bi.text}</${bi.tag}>`,
      reason: `Button "${bi.text}" points to "${bi.href}" which failed: ${bi.reason}.`,
      solution: "Replace this malformed or unreachable href with a working destination URL.",
      fixedCode: `<${bi.tag} href="https://your-valid-destination.com">${bi.text}</${bi.tag}>`,
    });
  }

  // 6. Mixed-content stylesheets
  const stylesheetLinks = $('link[rel="stylesheet"]').toArray();
  for (const el of stylesheetLinks) {
    const href = ($(el).attr("href") || "").trim();
    if (isHttps && href.toLowerCase().startsWith("http://")) {
      const snippet = serializeOuterTag($, el);
      const loc = findLineForNeedle(html, lineStarts, [href]);
      pushIssue({
        category: "css",
        severity: "critical",
        title: "Mixed Content Bug: Blocked HTTP Stylesheet on HTTPS Page",
        line: loc.line,
        brokenCode: snippet,
        reason:
          "Modern browsers block HTTP stylesheets on HTTPS pages, breaking page styling.",
        solution: "Change the stylesheet href protocol from http:// to https://.",
        fixedCode: snippet.replace(/http:\/\//gi, "https://"),
      });
    }
  }

  const severityRank: Record<CodeAnalysisIssue["severity"], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  issues.sort((a, b) => {
    const r = severityRank[a.severity] - severityRank[b.severity];
    if (r !== 0) return r;
    return (a.line ?? 999999) - (b.line ?? 999999);
  });

  const criticalCount = issues.filter((i) => i.severity === "critical").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  const rawScore = 100 - criticalCount * 15 - warningCount * 8;
  const score = Math.max(0, Math.min(100, rawScore));

  const stats: CodeAnalysisStats = {
    htmlLines: lineStarts.length,
    htmlBytes: Buffer.byteLength(html, "utf8"),
    scriptTags: scriptEls.length,
    styleTags: styleEls.length,
    stylesheetLinks: stylesheetLinks.length,
    imageTags: imgEls.length,
    anchorTags: $("a").length,
    formTags: $("form").length,
    duplicateIds: 0,
  };

  void pageUrl;

  return {
    score,
    status: issues.length > 0 ? "issues_found" : "clean",
    totalIssues: issues.length,
    criticalCount,
    warningCount,
    infoCount: 0,
    stats,
    issues: issues.slice(0, 40),
  };
}
