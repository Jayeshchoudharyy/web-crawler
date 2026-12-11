"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileUp,
  MessageCircle,
  Plus,
} from "lucide-react";
import type { CrawlTarget, TargetCategory } from "@/types/crawler";

function parseBulkLinkLines(raw: string) {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const valid: Array<{ name: string; url: string }> = [];
  const invalid: string[] = [];

  for (const line of lines) {
    let label = "";
    let candidate = line;
    if (line.includes("|")) {
      const parts = line.split("|");
      label = parts[0]?.trim() || "";
      candidate = parts.slice(1).join("|").trim();
    }
    try {
      const u = new URL(candidate);
      if (u.protocol === "http:" || u.protocol === "https:") {
        valid.push({
          name:
            label ||
            `${u.hostname}${u.pathname === "/" ? "" : u.pathname.slice(0, 40)}`,
          url: u.toString(),
        });
      } else {
        invalid.push(line);
      }
    } catch {
      invalid.push(line);
    }
  }
  return { totalLines: lines.length, valid, invalid };
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(blobUrl);
}

interface SectionUrlCardProps {
  sectionType: "landing" | "thank_you";
  sectionTargets: CrawlTarget[];
  onRefresh: () => Promise<void>;
  onBanner: (banner: { type: "success" | "error"; text: string } | null) => void;
}

export function SectionUrlCard({
  sectionType,
  sectionTargets,
  onRefresh,
  onBanner,
}: SectionUrlCardProps) {
  const isThankYou = sectionType === "thank_you";
  const [mode, setMode] = useState<"bulk" | "single">("bulk");
  const [bulkLinks, setBulkLinks] = useState("");
  const [singleName, setSingleName] = useState("");
  const [singleUrl, setSingleUrl] = useState("");
  const [expectedStatuses, setExpectedStatuses] = useState("200,201");
  const [requiredText, setRequiredText] = useState("");
  const [expectedButtonLink, setExpectedButtonLink] = useState("");
  const [buttonSelector, setButtonSelector] = useState("");
  const [timerSelector, setTimerSelector] = useState("");
  const [paymentSelector, setPaymentSelector] = useState("");
  const [saveFileName, setSaveFileName] = useState("");
  const [savingTarget, setSavingTarget] = useState(false);
  const [savingList, setSavingList] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const parsedPreview = useMemo(() => parseBulkLinkLines(bulkLinks), [bulkLinks]);

  const accentBorder = isThankYou
    ? "border-[#10B981]/30"
    : "border-[#7047F5]/30";
  const accentBtnBg = isThankYou
    ? "bg-[#10B981] hover:bg-[#059669]"
    : "bg-[#7047F5] hover:bg-[#8B5CF6]";
  const accentToggleBg = isThankYou ? "bg-[#10B981]" : "bg-[#7047F5]";
  const accentFocus = isThankYou
    ? "focus:border-[#10B981]"
    : "focus:border-[#7047F5]";
  const accentText = isThankYou ? "text-[#10B981]" : "text-[#7047F5]";
  const sectionLabel = isThankYou ? "Thank-You" : "Landing Page";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTarget(true);
    onBanner(null);

    try {
      const payload = {
        category: (isThankYou ? "thank_you" : "landing") satisfies TargetCategory,
        expected_statuses: expectedStatuses,
        check_buttons: true,
        check_same_button_link: true,
        check_timers: false,
        check_payment_links: !isThankYou,
        expected_button_link: expectedButtonLink,
        button_selector: buttonSelector,
        timer_selector: timerSelector,
        payment_selector: paymentSelector,
        required_text: requiredText,
      };

      if (mode === "bulk") {
        if (parsedPreview.valid.length === 0) {
          throw new Error(
            `Please enter at least one valid ${sectionLabel} http:// or https:// URL.`
          );
        }
        const res = await fetch("/api/targets/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawLinks: bulkLinks, ...payload }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save links");
        setBulkLinks("");
        onBanner({
          type: "success",
          text: `Saved ${data.insertedCount} ${sectionLabel} URL(s)!${
            data.skippedInvalid?.length
              ? ` (Skipped ${data.skippedInvalid.length} invalid line(s))`
              : ""
          }`,
        });
      } else {
        const res = await fetch("/api/targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: singleName,
            url: singleUrl,
            ...payload,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save URL");
        setSingleName("");
        setSingleUrl("");
        onBanner({
          type: "success",
          text: `Saved ${sectionLabel} URL!`,
        });
      }
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save links",
      });
    } finally {
      setSavingTarget(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const cleaned = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.toLowerCase().startsWith("name,url"))
      .map((line) => {
        if (line.includes(",") && !line.includes("|")) {
          const [c1, c2] = line.split(",").map((s) => s.trim());
          if (c2?.startsWith("http")) return `${c1} | ${c2}`;
          if (c1?.startsWith("http")) return c1;
        }
        return line;
      });
    setBulkLinks(cleaned.join("\n"));
    setMode("bulk");
    setSaveFileName(file.name.replace(/\.(txt|csv|json)$/i, ""));
    onBanner({
      type: "success",
      text: `Loaded ${cleaned.length} line(s) from ${file.name} into ${sectionLabel}. Click Save to add them.`,
    });
    e.target.value = "";
  };

  const handleSaveArchive = async () => {
    if (sectionTargets.length === 0) return;
    setSavingList(true);
    try {
      const listName =
        saveFileName.trim() ||
        `${sectionLabel} Backup (${new Date().toLocaleDateString()})`;
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: listName,
          description: `${sectionTargets.length} ${sectionLabel} URL(s)`,
          links: sectionTargets.map((t) => ({
            name: t.name,
            url: t.url,
            category: t.category,
            expected_statuses: t.expected_statuses,
            check_buttons: t.check_buttons === 1,
            check_same_button_link: t.check_same_button_link === 1,
            check_timers: t.check_timers === 1,
            check_payment_links: t.check_payment_links === 1,
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to save list");
      setSaveFileName("");
      onBanner({ type: "success", text: `Saved "${listName}" to cloud archive.` });
      await onRefresh();
    } catch (err) {
      onBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed saving list",
      });
    } finally {
      setSavingList(false);
    }
  };

  const exportPrefix = isThankYou ? "thankyou-urls" : "landing-urls";

  return (
    <form
      onSubmit={handleSubmit}
      className={`flex min-w-0 flex-col justify-between space-y-4 rounded-2xl border ${accentBorder} bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-5`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {isThankYou && (
                <MessageCircle className="h-4 w-4 shrink-0 text-[#10B981]" />
              )}
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {isThankYou ? "2. Thank-You Pages" : "1. Landing Pages"}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {isThankYou
                ? "Checks loading, speed, and if a WhatsApp link exists, verifies all page buttons match it and open properly (no error if absent)."
                : "Checks page loading, speed, and if a payment link exists, verifies all page buttons match it."}
            </p>
          </div>
          <div className="inline-flex shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode("bulk")}
              className={`rounded-md px-2.5 py-1 cursor-pointer ${
                mode === "bulk"
                  ? `${accentToggleBg} text-white`
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Multiple
            </button>
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`rounded-md px-2.5 py-1 cursor-pointer ${
                mode === "single"
                  ? `${accentToggleBg} text-white`
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Single
            </button>
          </div>
        </div>

        {mode === "bulk" ? (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label className="font-medium text-[var(--text-primary)]">
                {isThankYou
                  ? "Paste Thank-You URLs (one per line)"
                  : "Paste Landing Page URLs (one per line)"}
              </label>
              <span className="font-medium text-[#10B981]">
                {parsedPreview.valid.length} valid
                {parsedPreview.invalid.length > 0 &&
                  ` • ${parsedPreview.invalid.length} invalid`}
              </span>
            </div>
            <textarea
              required
              rows={5}
              value={bulkLinks}
              onChange={(e) => setBulkLinks(e.target.value)}
              placeholder={
                isThankYou
                  ? `https://yoursite.com/thank-you/\nhttps://yoursite.com/thank-you-fb/`
                  : `https://yoursite.com/workshop/\nhttps://yoursite.com/offer/`
              }
              className={`w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] ${accentFocus} focus:outline-none`}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                {isThankYou ? "Thank-You Page Name" : "Landing Page Name"}
              </label>
              <input
                required
                type="text"
                value={singleName}
                onChange={(e) => setSingleName(e.target.value)}
                placeholder={
                  isThankYou
                    ? "Workshop Thank You Page"
                    : "Workshop Landing Page"
                }
                className={`w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] ${accentFocus} focus:outline-none`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                {isThankYou ? "Thank-You Page URL" : "Landing Page URL"}
              </label>
              <input
                required
                type="url"
                value={singleUrl}
                onChange={(e) => setSingleUrl(e.target.value)}
                placeholder={
                  isThankYou
                    ? "https://yoursite.com/thank-you/"
                    : "https://yoursite.com/workshop/"
                }
                className={`w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] ${accentFocus} focus:outline-none`}
              />
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <button
          type="submit"
          disabled={savingTarget}
          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl ${accentBtnBg} px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 cursor-pointer`}
        >
          {isThankYou ? (
            <MessageCircle className="h-3.5 w-3.5" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          {savingTarget
            ? "Saving..."
            : isThankYou
              ? "Save Thank-You Page(s)"
              : "Save Landing Page(s)"}
        </button>

        {/* Collapsible CSV Import, Backup & Custom Rules */}
        <div className="border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex w-full items-center justify-between text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <span>CSV Import, Backup &amp; Custom Rules</span>
            {showAdvanced ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] p-3 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-2 hover:border-[#7047F5]/60">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <FileUp className={`h-3.5 w-3.5 ${accentText}`} />
                  Import .CSV / .TXT / .JSON
                </span>
                <span className={`text-[11px] ${accentText}`}>Browse</span>
                <input
                  type="file"
                  accept=".csv,.txt,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={expectedStatuses}
                  onChange={(e) => setExpectedStatuses(e.target.value)}
                  placeholder="HTTP (200,201)"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={requiredText}
                  onChange={(e) => setRequiredText(e.target.value)}
                  placeholder="Keyword (optional)"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />
              </div>
              <input
                type="text"
                value={expectedButtonLink}
                onChange={(e) => setExpectedButtonLink(e.target.value)}
                placeholder={
                  isThankYou
                    ? "Expected WhatsApp link (blank = any WhatsApp)"
                    : "Expected button link (blank = auto)"
                }
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={buttonSelector}
                onChange={(e) => setButtonSelector(e.target.value)}
                placeholder="Button CSS selector (optional)"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={timerSelector}
                onChange={(e) => setTimerSelector(e.target.value)}
                placeholder="Timer CSS selector (optional)"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={paymentSelector}
                onChange={(e) => setPaymentSelector(e.target.value)}
                placeholder={
                  isThankYou
                    ? "Link CSS selector (optional)"
                    : "Payment CSS selector (optional)"
                }
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
              />

              <div className="flex gap-2 border-t border-[var(--border-subtle)] pt-2">
                <input
                  type="text"
                  value={saveFileName}
                  onChange={(e) => setSaveFileName(e.target.value)}
                  placeholder="Backup file name"
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  disabled={savingList || sectionTargets.length === 0}
                  onClick={handleSaveArchive}
                  className={`rounded-lg ${accentBtnBg} px-3 py-1.5 font-semibold text-white disabled:opacity-50 cursor-pointer`}
                >
                  {savingList ? "..." : "Save"}
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `${exportPrefix}.csv`,
                      [
                        "name,url,category",
                        ...sectionTargets.map(
                          (t) => `"${t.name}","${t.url}","${t.category}"`
                        ),
                      ].join("\n"),
                      "text/csv"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  <Download className="h-3 w-3" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `${exportPrefix}.json`,
                      JSON.stringify(sectionTargets, null, 2),
                      "application/json"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  <Download className="h-3 w-3" /> Export JSON
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
