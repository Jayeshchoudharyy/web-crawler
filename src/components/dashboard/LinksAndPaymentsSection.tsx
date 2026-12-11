"use client";

import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Link2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { CrawlResultRecord } from "@/types/crawler";

interface LinksMonitoringSectionProps {
  results: CrawlResultRecord[];
}

export function LinkMonitoringSection({
  results,
}: LinksMonitoringSectionProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">
          Link &amp; Button Consistency Monitoring
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Audits visible CTA buttons (same destination matching, unexpected
          redirects, disabled states) plus broken internal and external links
          across monitored pages.
        </p>
      </div>

      {results.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <Link2 className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            No link check results yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Run a crawl to inspect button destination matching and broken links.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {results.map((r, idx) => {
            const brokenLinks = [
              ...(r.meta.brokenInternalLinks || []).map((l) => ({
                ...l,
                scope: "Internal",
              })),
              ...(r.meta.brokenExternalLinks || []).map((l) => ({
                ...l,
                scope: "External",
              })),
            ];

            return (
              <div
                key={`${r.target_id}-${idx}`}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xs"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {r.target_name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {r.url}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                      r.buttons.whatsappCheckStatus === "missing_whatsapp" ||
                      r.buttons.whatsappCheckStatus === "no_buttons" ||
                      r.buttons.whatsappCheckStatus === "none" ||
                      r.buttons.paymentSameLinkStatus === "mismatched" ||
                      r.buttons.sameLinkStatus === "mismatched"
                        ? "bg-[#EF4444]/15 text-[#EF4444]"
                        : r.buttons.whatsappCheckStatus === "all_whatsapp" ||
                            r.buttons.paymentSameLinkStatus === "all_matched" ||
                            r.buttons.sameLinkStatus === "all_matched"
                          ? "bg-[#10B981]/15 text-[#10B981]"
                          : "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {r.buttons.whatsappCheckStatus === "missing_whatsapp" ||
                    r.buttons.whatsappCheckStatus === "no_buttons" ||
                    r.buttons.whatsappCheckStatus === "none" ||
                    r.buttons.paymentSameLinkStatus === "mismatched" ||
                    r.buttons.sameLinkStatus === "mismatched" ? (
                      <XCircle className="h-3.5 w-3.5" />
                    ) : r.buttons.whatsappCheckStatus === "all_whatsapp" ||
                      r.buttons.paymentSameLinkStatus === "all_matched" ||
                      r.buttons.sameLinkStatus === "all_matched" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : null}
                    {r.buttons.whatsappCheckStatus === "missing_whatsapp" ||
                    r.buttons.whatsappCheckStatus === "no_buttons" ||
                    r.buttons.whatsappCheckStatus === "none"
                      ? "No WhatsApp link found"
                      : r.buttons.whatsappCheckStatus === "all_whatsapp"
                        ? `WhatsApp link present (${r.buttons.whatsappButtonsCount ?? 1})`
                        : r.buttons.paymentSameLinkStatus === "mismatched"
                          ? `Payment Mismatch (${r.buttons.paymentMismatchedButtons?.length ?? 0})`
                          : r.buttons.sameLinkStatus === "mismatched"
                            ? `Button Link Mismatch (${r.buttons.mismatchedButtons.length})`
                            : r.buttons.paymentSameLinkStatus === "all_matched"
                              ? `Payment Links Match (${r.buttons.paymentButtonsFound?.length ?? 0})`
                              : r.buttons.sameLinkStatus === "all_matched"
                                ? "All Other Buttons Match"
                                : "No Payment Buttons"}
                  </span>
                </div>

                {r.buttons.whatsappCheckStatus === "all_whatsapp" &&
                  (r.buttons.whatsappMatchedLink ||
                    (r.buttons.whatsappLinksFound?.length ?? 0) > 0) && (
                    <p className="mt-2 break-all rounded-lg bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-[11px] text-[#10B981]">
                      WhatsApp link present:{" "}
                      {r.buttons.whatsappMatchedLink ||
                        r.buttons.whatsappLinksFound?.[0]?.link}
                    </p>
                  )}

                {(r.buttons.whatsappMismatchedButtons?.length ?? 0) > 0 && (
                  <div className="mt-3 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/5 p-3 text-xs">
                    <p className="font-semibold text-[#EF4444]">
                      Thank-You Buttons Missing WhatsApp Link
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {(r.buttons.whatsappMismatchedButtons || []).map(
                        (mb, mIdx) => (
                          <li
                            key={mIdx}
                            className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-primary)]"
                          >
                            <strong>{mb.name}</strong>
                            <code className="text-[11px] text-[#EF4444]">
                              {mb.link}
                            </code>
                          </li>
                        )
                      )}
                    </ul>
                  </div>
                )}

                {r.buttons.paymentMatchedLink && (
                  <p className="mt-2 break-all rounded-lg bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-[11px] text-[#10B981]">
                    Matched Payment Link: {r.buttons.paymentMatchedLink}
                  </p>
                )}

                {r.buttons.matchedLink && (
                  <p className="mt-2 break-all rounded-lg bg-[var(--bg-surface-secondary)] px-3 py-2 font-mono text-[11px] text-[var(--text-primary)]">
                    Matched Other Button Link: {r.buttons.matchedLink}
                  </p>
                )}

                {(r.buttons.paymentMismatchedButtons?.length ?? 0) > 0 && (
                  <div className="mt-3 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/5 p-3 text-xs">
                    <p className="font-semibold text-[#EF4444]">
                      Mismatched Payment Button Links
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {(r.buttons.paymentMismatchedButtons || []).map(
                        (mb, mIdx) => (
                          <li
                            key={mIdx}
                            className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-primary)]"
                          >
                            <strong>{mb.name}</strong>
                            <code className="text-[11px] text-[#EF4444]">
                              {mb.link}
                            </code>
                          </li>
                        )
                      )}
                    </ul>
                  </div>
                )}

                {r.buttons.mismatchedButtons.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/5 p-3 text-xs">
                    <p className="font-semibold text-[#EF4444]">
                      Mismatched / Unexpected Button Destinations
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {r.buttons.mismatchedButtons.map((mb, mIdx) => (
                        <li
                          key={mIdx}
                          className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-primary)]"
                        >
                          <strong>{mb.name}</strong>
                          <code className="text-[11px] text-[#EF4444]">
                            {mb.link}
                          </code>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {brokenLinks.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/5 p-3 text-xs">
                    <p className="font-semibold text-[#F59E0B]">
                      Broken Anchors Detected ({brokenLinks.length})
                    </p>
                    <ul className="mt-1.5 space-y-1 text-[var(--text-primary)]">
                      {brokenLinks.map((bl, bIdx) => (
                        <li key={bIdx} className="truncate">
                          [{bl.scope} • {bl.status ?? "ERR"}] {bl.text} →{" "}
                          {bl.url}
                        </li>
                      ))}
                    </ul>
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

interface PaymentMonitoringSectionProps {
  results: CrawlResultRecord[];
}

export function PaymentMonitoringSection({
  results,
}: PaymentMonitoringSectionProps) {
  const allPaymentChecks = results.flatMap((r) =>
    r.payment_links.map((p) => ({
      ...p,
      pageName: r.target_name,
      pageUrl: r.url,
    }))
  );
  const brokenCount = allPaymentChecks.filter((p) => !p.ok).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Payment Gateway &amp; Checkout Link Monitoring
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Verifies Razorpay, Stripe, PayPal, Gumroad, Cashfree, and checkout
            URLs for HTTPS, HTTP status, redirects, and expired sessions.
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#10B981]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Read-only availability checks only — never completes a payment or
            submits a transaction.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-4 py-2 text-center">
            <p className="text-[11px] text-[var(--text-secondary)]">Checked</p>
            <p className="text-lg font-bold text-[var(--text-primary)]">
              {allPaymentChecks.length}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-4 py-2 text-center">
            <p className="text-[11px] text-[var(--text-secondary)]">Failing</p>
            <p
              className={`text-lg font-bold ${
                brokenCount > 0 ? "text-[#EF4444]" : "text-[#10B981]"
              }`}
            >
              {brokenCount}
            </p>
          </div>
        </div>
      </div>

      {allPaymentChecks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <CreditCard className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            {results.length === 0
              ? "No payment monitoring data yet"
              : "No payment links detected in latest crawl"}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Add pages containing Razorpay, Stripe, or checkout CTA buttons and
            run a crawl.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {allPaymentChecks.map((p, idx) => (
            <div
              key={`${p.url}-${idx}`}
              className={`rounded-2xl border p-4 text-xs ${
                p.ok
                  ? "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  : "border-[#EF4444]/40 bg-[#EF4444]/5"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-primary)]">
                    {p.label}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    Page: {p.pageName}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                    p.ok
                      ? "bg-[#10B981]/15 text-[#10B981]"
                      : "bg-[#EF4444]/15 text-[#EF4444]"
                  }`}
                >
                  {p.ok ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <ShieldAlert className="h-3 w-3" />
                  )}
                  {p.ok ? `Healthy (${p.statusCode ?? 200})` : "Broken / Alert"}
                </span>
              </div>

              <a
                href={p.url}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex max-w-full items-center gap-1 truncate font-mono text-[11px] text-[#7047F5] hover:underline"
              >
                {p.url}
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>

              <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>{p.isHttps ? "HTTPS Verified" : "Insecure HTTP"}</span>
                {p.error && (
                  <span className="font-medium text-[#EF4444]">{p.error}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
