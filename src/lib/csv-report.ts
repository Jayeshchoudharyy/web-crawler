import type { CrawlResultRecord } from "@/types/crawler";

export function buildCsvReport(results: CrawlResultRecord[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const headers = [
    "Page Name",
    "URL",
    "Page Type",
    "Overall Status",
    "Page Loaded",
    "HTTP Status",
    "Response (ms)",
    "Landing Payment Check",
    "Expected Payment Link",
    "Thank-You WhatsApp Check",
    "False / Mismatched Buttons",
    "Critical Errors",
  ];

  const rows = results.map((r) => {
    const isThankYou =
      r.buttons.whatsappCheckStatus &&
      r.buttons.whatsappCheckStatus !== "skipped";
    const mismatched = isThankYou
      ? (r.buttons.whatsappMismatchedButtons || [])
          .map((m) => `${m.name} -> ${m.link}`)
          .join(" | ")
      : (r.buttons.paymentMismatchedButtons || [])
          .map((m) => `${m.name} -> ${m.link}`)
          .join(" | ");

    return [
      r.target_name,
      r.url,
      isThankYou ? "Thank-You Page" : "Landing Page",
      r.overall_status.toUpperCase(),
      r.page_loaded ? "Yes" : "No",
      r.status_code ?? "ERR",
      r.response_time_ms,
      isThankYou ? "Skipped" : r.buttons.paymentSameLinkStatus ?? "none",
      isThankYou ? "" : r.buttons.paymentMatchedLink ?? "",
      isThankYou
        ? r.buttons.whatsappCheckStatus === "all_whatsapp"
          ? "WhatsApp link present"
          : r.buttons.whatsappCheckStatus === "none"
            ? "No WhatsApp link (OK)"
            : "WhatsApp check error"
        : "Skipped",
      mismatched,
      r.error_messages.join(" | "),
    ];
  });

  return [headers, ...rows].map((row) => row.map(esc).join(",")).join("\n");
}
