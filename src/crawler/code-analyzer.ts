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
  failedAssets?: Array<{ url: string; status: number | null; resourceType?: string; error?: string | null }>;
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
 * Inspects rendered/raw HTML, inline scripts (`node:vm` compile-only syntax check),
 * JSON-LD payloads, inline `<style>` blocks, failed external assets, broken links,
 * duplicate IDs, mixed content, and HTML best practices.
 * Returns actionable broken-code snippets, exact line numbers, and concrete fixes.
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

  // 1. Document DOCTYPE & <html lang>
  const trimmedStart = html.trimStart();
  if (!/^<!doctype\s+html/i.test(trimmedStart)) {
    pushIssue({
      category: "html",
      severity: "warning",
      title: "Missing <!DOCTYPE html> Declaration",
      line: 1,
      brokenCode: clipCode(trimmedStart.split("\n").slice(0, 2).join("\n") || "<html>"),
      reason:
        "Without a valid HTML5 DOCTYPE declaration at the top of the page, browsers may fall back to Quirks Mode, breaking CSS box-model layouts and sizing.",
      solution: "Add <!DOCTYPE html> as the very first line of your HTML document.",
      fixedCode: "<!DOCTYPE html>\n<html lang=\"en\">",
    });
  }

  const htmlEl = $("html").first();
  const htmlLang = htmlEl.attr("lang")?.trim() || "";
  if (htmlEl.length > 0 && !htmlLang) {
    const loc = findLineForNeedle(html, lineStarts, ["<html"]);
    const openMatch = html.match(/<html[^>]*>/i);
    pushIssue({
      category: "accessibility",
      severity: "warning",
      title: "Missing lang Attribute on <html>",
      line: loc.line,
      brokenCode: clipCode(openMatch?.[0] || "<html>"),
      reason:
        "Screen readers, translation tools, and search crawlers rely on the root lang attribute to pronounce and parse text accurately.",
      solution: "Add lang=\"en\" (or the page's primary language code) to the <html> tag.",
      fixedCode: "<html lang=\"en\">",
    });
  }

  // 2. Viewport meta tag check
  const viewportMeta = $('meta[name="viewport"]');
  if (viewportMeta.length === 0) {
    const headLoc = findLineForNeedle(html, lineStarts, ["<head>", "<head "]);
    pushIssue({
      category: "html",
      severity: "warning",
      title: "Missing Responsive Viewport Meta Tag",
      line: headLoc.line,
      brokenCode: "<head> ... (missing <meta name=\"viewport\">) ... </head>",
      reason:
        "Pages without a viewport meta tag render zoomed-out desktop widths on smartphones and fail responsive layout checks.",
      solution: "Insert the standard responsive viewport meta tag inside <head>.",
      fixedCode:
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
    });
  }

  // 3. Inline JavaScript syntax validation (compile-only via node:vm — never executes code)
  //    plus JSON-LD validation and unsafe pattern checks (document.write / eval)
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
          title: "Mixed Content: Insecure HTTP <script> on HTTPS Page",
          line: loc.line,
          brokenCode: snippet,
          reason:
            "Modern browsers block active HTTP scripts loaded on HTTPS pages, breaking page interactivity and analytics.",
          solution: "Serve the script over HTTPS by updating http:// to https://.",
          fixedCode: snippet.replace(/http:\/\//gi, "https://"),
        });
      }

      const inHead = $el.closest("head").length > 0;
      const isAsyncOrDefer =
        $el.attr("defer") !== undefined ||
        $el.attr("async") !== undefined ||
        type === "module";
      if (inHead && !isAsyncOrDefer && issues.filter((i) => i.title.includes("Render-Blocking")).length < 3) {
        const snippet = serializeOuterTag($, el);
        pushIssue({
          category: "javascript",
          severity: "info",
          title: "Render-Blocking <script> in <head>",
          line: loc.line,
          brokenCode: snippet,
          reason:
            "Synchronous external scripts in <head> pause HTML parsing until downloaded and executed, delaying First Contentful Paint.",
          solution:
            "Add the defer attribute (or async for independent scripts) so HTML parsing continues uninterrupted.",
          fixedCode: snippet.replace(/<script\b/i, "<script defer"),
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
          title: `Invalid JSON in <script type="${type}">`,
          line: scriptLoc.line,
          brokenCode: clipCode(body, 260),
          reason: `Structured JSON failed parsing (${msg}). Browsers and search engines will discard this block.`,
          solution:
            "Remove trailing commas, quote all keys in double quotes, and escape inner double quotes.",
          fixedCode:
            '// Fix syntax before closing </script> (example valid JSON-LD):\n{\n  "@context": "https://schema.org",\n  "@type": "WebPage",\n  "name": "Page Title"\n}',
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
        // Compile-only check: parses syntax with V8 without executing any code.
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
          title: `Inline JavaScript SyntaxError: ${syntaxErr}`,
          line: absLine,
          brokenCode: findSnippetNearLine(body, innerLine - 1),
          reason: `The browser JS engine threw a SyntaxError (${syntaxErr}) while parsing this inline script, preventing the entire script block from executing.`,
          solution:
            "Inspect the flagged line for unclosed brackets/parentheses, stray tokens, or missing quotes/semicolons and re-save valid JavaScript.",
          fixedCode: null,
        });
      }

      if (/\bdocument\.write\s*\(/.test(body)) {
        const dwLine = body.slice(0, body.search(/\bdocument\.write\s*\(/)).split("\n").length;
        pushIssue({
          category: "javascript",
          severity: "warning",
          title: "Deprecated document.write() Call in Script",
          line: scriptLoc.line !== null ? scriptLoc.line + dwLine - 1 : null,
          brokenCode: findSnippetNearLine(body, dwLine - 1),
          reason:
            "document.write() blocks page rendering and fails completely inside deferred or dynamically injected scripts.",
          solution:
            "Replace document.write() with safe DOM manipulation using document.createElement() and appendChild().",
          fixedCode:
            "const el = document.createElement('div');\nel.textContent = '...';\ndocument.body.appendChild(el);",
        });
      }
    }
  }

  // 4. Inline <style> CSS brace balance check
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
        title: "Unbalanced CSS Braces in Inline <style> Block",
        line: styleLoc.line,
        brokenCode: clipCode(css, 240),
        reason:
          balance > 0
            ? `${balance} opening '{' brace(s) are never closed with '}', causing subsequent CSS rules to break.`
            : "Found an extra closing '}' brace that terminates rules prematurely.",
        solution: "Match every opening '{' with a closing '}' inside the <style> block.",
        fixedCode: balance > 0 ? `${clipCode(css, 200)}\n}` : clipCode(css, 200),
      });
    }
  }

  // 5. Failed external assets (<script>, <link>, <img> from crawl checks)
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
    const statusLabel = asset.status ? `HTTP ${asset.status}` : asset.error || "unreachable";

    pushIssue({
      category: "assets",
      severity: "critical",
      title: `Broken ${asset.resourceType || "External"} Resource (${statusLabel})`,
      line: loc.line,
      brokenCode: brokenSnippet,
      reason: `Referenced asset "${asset.url}" failed to load (${statusLabel}), which can break layout styling, images, or JavaScript behavior.`,
      solution:
        "Verify the asset path/CDN URL exists, update the src/href to the live file URL, or remove the stale tag.",
      fixedCode: `<!-- Verify & replace broken asset URL (${statusLabel}) with a valid URL -->\n${brokenSnippet}`,
    });
  }

  // 6. Broken / Missing <img> tags (empty src, missing alt, mixed content)
  const imgEls = $("img").toArray();
  let imgCursor = 0;
  let emptyImgShown = 0;
  let missingAltShown = 0;
  for (const el of imgEls) {
    const $el = $(el);
    const src = ($el.attr("src") || "").trim();
    const dataSrc = ($el.attr("data-src") || $el.attr("data-lazy-src") || "").trim();
    const alt = $el.attr("alt");
    const snippet = serializeOuterTag($, el);
    const loc = findLineForNeedle(
      html,
      lineStarts,
      [src || dataSrc || snippet.slice(0, 40)],
      imgCursor
    );
    imgCursor = loc.nextOffset;

    if (!src && !dataSrc && !$el.attr("srcset")) {
      if (emptyImgShown < 5) {
        emptyImgShown++;
        pushIssue({
          category: "assets",
          severity: "critical",
          title: "Broken <img> Tag with Empty/Missing src",
          line: loc.line,
          brokenCode: snippet,
          reason:
            "An <img> element without a valid src triggers browser fallback errors, wasted requests, and broken image icons.",
          solution:
            "Set a valid image path in the src attribute (or remove the unused <img> tag).",
          fixedCode: snippet.includes("src=")
            ? snippet.replace(/src=["']\s*["']/i, 'src="/images/placeholder.webp"')
            : snippet.replace(/<img\b/i, '<img src="/images/placeholder.webp"'),
        });
      }
    } else if (isHttps && src.toLowerCase().startsWith("http://")) {
      pushIssue({
        category: "security",
        severity: "warning",
        title: "Mixed Content: HTTP Image URL on HTTPS Page",
        line: loc.line,
        brokenCode: snippet,
        reason:
          "Loading an image over unencrypted http:// on an https:// page triggers mixed-content warnings and may be blocked by browsers.",
        solution: "Change the image URL protocol from http:// to https://.",
        fixedCode: snippet.replace(/http:\/\//gi, "https://"),
      });
    }

    if (alt === undefined && missingAltShown < 5) {
      missingAltShown++;
      pushIssue({
        category: "accessibility",
        severity: "info",
        title: "<img> Element Missing alt Attribute",
        line: loc.line,
        brokenCode: snippet,
        reason:
          "Images without an alt attribute hurt screen-reader accessibility and image SEO indexing.",
        solution:
          'Add a concise alt="Description" attribute (or alt="" for purely decorative icons).',
        fixedCode: snippet.replace(/<img\b/i, '<img alt="Descriptive image text"'),
      });
    }
  }

  // 7. Duplicate HTML id attributes
  const idMap = new Map<string, number>();
  $("[id]").each((_, el) => {
    const idVal = $(el).attr("id")?.trim();
    if (!idVal) return;
    idMap.set(idVal, (idMap.get(idVal) ?? 0) + 1);
  });
  let duplicateIdCount = 0;
  for (const [idVal, count] of idMap.entries()) {
    if (count > 1) {
      duplicateIdCount++;
      if (duplicateIdCount <= 5) {
        const needle = `id="${idVal}"`;
        const firstLoc = findLineForNeedle(html, lineStarts, [needle, `id='${idVal}'`]);
        const secondEl = $(`[id="${idVal}"]`).eq(1).get(0);
        pushIssue({
          category: "html",
          severity: "warning",
          title: `Duplicate HTML ID: "${idVal}" (${count} occurrences)`,
          line: firstLoc.line,
          brokenCode: secondEl ? serializeOuterTag($, secondEl) : `<div id="${idVal}">`,
          reason:
            "HTML IDs must be unique per page. Duplicate IDs break document.getElementById(), label bindings, and CSS/anchor navigation.",
          solution:
            "Use unique IDs per element or switch repeated styling hooks from id=\"...\" to class=\"...\".",
          fixedCode: secondEl
            ? serializeOuterTag($, secondEl).replace(
                new RegExp(`id=["']${idVal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`),
                `id="${idVal}-2"`
              )
            : `<div id="${idVal}-2">`,
        });
      }
    }
  }

  // 8. Unsafe target="_blank" links & broken <a> / button hrefs
  const anchorEls = $("a").toArray();
  let emptyHrefShown = 0;
  let unsafeBlankShown = 0;
  for (const el of anchorEls) {
    const $el = $(el);
    const href = ($el.attr("href") || "").trim();
    const target = ($el.attr("target") || "").toLowerCase();
    const rel = ($el.attr("rel") || "").toLowerCase();
    const snippet = serializeOuterTag($, el);

    if (
      emptyHrefShown < 4 &&
      (href === "" || href === "#" || href.toLowerCase().startsWith("javascript:"))
    ) {
      if ($el.attr("role") !== "button" && !$el.attr("onclick") && !$el.attr("data-toggle") && !$el.attr("data-bs-toggle")) {
        emptyHrefShown++;
        const loc = findLineForNeedle(html, lineStarts, [snippet.slice(0, 60)]);
        pushIssue({
          category: "links",
          severity: "warning",
          title: `Non-Functional Anchor Link (href="${href || "empty"}")`,
          line: loc.line,
          brokenCode: snippet,
          reason:
            "Anchor elements with empty, '#', or javascript: hrefs act as dead links when clicked unless backed by a button/dialog handler.",
          solution:
            "Provide a valid destination URL in href, or convert pure UI actions to a <button type=\"button\"> element.",
          fixedCode: href
            ? snippet.replace(/href=["'][^"']*["']/i, 'href="https://example.com"')
            : snippet.replace(/<a\b/i, '<a href="https://example.com"'),
        });
      }
    }

    if (
      unsafeBlankShown < 4 &&
      target === "_blank" &&
      !rel.includes("noopener") &&
      !rel.includes("noreferrer")
    ) {
      unsafeBlankShown++;
      const loc = findLineForNeedle(html, lineStarts, [href || snippet.slice(0, 50)]);
      pushIssue({
        category: "security",
        severity: "info",
        title: 'External Link with target="_blank" Missing rel="noopener"',
        line: loc.line,
        brokenCode: snippet,
        reason:
          'Links opening a new tab without rel="noopener noreferrer" expose window.opener security risks in older browsers and add process overhead.',
        solution: 'Add rel="noopener noreferrer" to every <a target="_blank"> link.',
        fixedCode: rel
          ? snippet.replace(/rel=["']([^"']*)["']/i, 'rel="$1 noopener noreferrer"')
          : snippet.replace(/target=["']_blank["']/i, 'target="_blank" rel="noopener noreferrer"'),
      });
    }
  }

  for (const bl of brokenLinks.slice(0, 6)) {
    const loc = findLineForNeedle(html, lineStarts, [bl.url]);
    const matchingAnchor = $(`a[href*="${bl.url.replace(/"/g, "")}"]`).first();
    const snippet =
      matchingAnchor.length > 0
        ? serializeOuterTag($, matchingAnchor.get(0)!)
        : `<a href="${bl.url}">${bl.text || "Link"}</a>`;
    pushIssue({
      category: "links",
      severity: "critical",
      title: `Broken Link (${bl.status ? `HTTP ${bl.status}` : bl.error || "unreachable"})`,
      line: loc.line,
      brokenCode: snippet,
      reason: `Link "${bl.url}" returned ${bl.status ?? bl.error ?? "an error"} when crawled.`,
      solution: "Update the href attribute to a valid working URL or remove the dead link.",
      fixedCode: `<!-- Replace dead URL (${bl.status ?? "error"}) with working destination -->\n${snippet}`,
    });
  }

  for (const bi of buttonIssues.slice(0, 5)) {
    if (!bi.href) continue;
    const loc = findLineForNeedle(html, lineStarts, [bi.href]);
    pushIssue({
      category: "links",
      severity: "critical",
      title: `Broken Button Destination (${bi.reason})`,
      line: loc.line,
      brokenCode: `<${bi.tag} href="${bi.href}">${bi.text}</${bi.tag}>`,
      reason: `Interactive button "${bi.text}" points to "${bi.href}" which failed validation: ${bi.reason}.`,
      solution: "Fix the malformed or failing URL on this button so visitors reach the intended destination.",
      fixedCode: `<${bi.tag} href="https://your-valid-destination.com">${bi.text}</${bi.tag}>`,
    });
  }

  // 9. Deprecated HTML tags (<center>, <font>, <marquee>, <blink>)
  const deprecatedEls = $("center, font, marquee, blink").toArray();
  for (const el of deprecatedEls.slice(0, 4)) {
    const tag = String($(el).prop("tagName") || "tag").toLowerCase();
    const snippet = serializeOuterTag($, el);
    const loc = findLineForNeedle(html, lineStarts, [`<${tag}`]);
    pushIssue({
      category: "html",
      severity: "info",
      title: `Deprecated HTML Tag <${tag}>`,
      line: loc.line,
      brokenCode: snippet,
      reason: `<${tag}> is obsolete in HTML5 and may behave inconsistently across modern browsers.`,
      solution: `Replace <${tag}> with semantic HTML styled via CSS classes.`,
      fixedCode:
        tag === "center"
          ? '<div style="text-align: center;">...</div>'
          : '<span class="styled-text">...</span>',
    });
  }

  // 10. Stylesheet links mixed content
  const stylesheetLinks = $('link[rel="stylesheet"]').toArray();
  for (const el of stylesheetLinks) {
    const href = ($(el).attr("href") || "").trim();
    if (isHttps && href.toLowerCase().startsWith("http://")) {
      const snippet = serializeOuterTag($, el);
      const loc = findLineForNeedle(html, lineStarts, [href]);
      pushIssue({
        category: "css",
        severity: "critical",
        title: "Mixed Content: HTTP Stylesheet on HTTPS Page",
        line: loc.line,
        brokenCode: snippet,
        reason:
          "Modern browsers block HTTP stylesheets on HTTPS sites, leaving the page unstyled.",
        solution: "Change stylesheet href from http:// to https://.",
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
  const infoCount = issues.filter((i) => i.severity === "info").length;

  const rawScore =
    100 - criticalCount * 15 - warningCount * 6 - infoCount * 2;
  const score = Math.max(0, Math.min(100, rawScore));

  const stats: CodeAnalysisStats = {
    htmlLines: lineStarts.length,
    htmlBytes: Buffer.byteLength(html, "utf8"),
    scriptTags: scriptEls.length,
    styleTags: styleEls.length,
    stylesheetLinks: stylesheetLinks.length,
    imageTags: imgEls.length,
    anchorTags: anchorEls.length,
    formTags: $("form").length,
    duplicateIds: duplicateIdCount,
  };

  void pageUrl;

  return {
    score,
    status: issues.length > 0 ? "issues_found" : "clean",
    totalIssues: issues.length,
    criticalCount,
    warningCount,
    infoCount,
    stats,
    issues: issues.slice(0, 40),
  };
}
