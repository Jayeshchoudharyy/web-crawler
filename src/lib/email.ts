import nodemailer from "nodemailer";
import { getAlertEmail } from "@/lib/db";
import { describeHttpStatus } from "@/lib/http-codes";
import type { CrawlResultRecord } from "@/types/crawler";

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function isEmailConfigured(): boolean {
  return isSmtpConfigured() || isResendConfigured();
}

export function getEmailProviderName(): "resend" | "smtp" | "none" {
  // Prefer SMTP when configured (supports Gmail App Passwords & arbitrary recipients)
  if (isSmtpConfigured()) return "smtp";
  if (isResendConfigured()) return "resend";
  return "none";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildCrawlEmailReport(params: {
  runId: number;
  triggerSource: string;
  results: CrawlResultRecord[];
}): { subject: string; html: string; text: string } {
  const failed = params.results.filter((r) => r.overall_status === "fail");
  const passed = params.results.filter((r) => r.overall_status !== "fail");

  const subject =
    failed.length > 0
      ? `[WebQA Alert] ${failed.length} Page Issue(s) Detected (Run #${params.runId})`
      : `[WebQA Report] All ${passed.length} Page(s) Healthy (Run #${params.runId})`;

  const textLines: string[] = [
    subject,
    `Trigger: ${params.triggerSource}`,
    `Summary: ${passed.length} Passed | ${failed.length} Failed`,
    "============================================================",
    "",
  ];

  const orderedResults = [...failed, ...passed];

  const cardsHtml = orderedResults
    .map((r) => {
      const loadStatus = r.page_loaded
        ? `Loaded (${describeHttpStatus(r.status_code)}, ${r.response_time_ms}ms)`
        : `Failed to Load (${describeHttpStatus(r.status_code)})`;

      // Button link summary: Thank-You (WhatsApp check) OR Payment Link check
      let buttonSummaryHtml = `<span style="color:#64748b;">No payment link on page (OK)</span>`;
      let buttonSummaryText = "No payment link on page (OK)";

      if (r.buttons.whatsappCheckStatus === "all_whatsapp") {
        const cnt = r.buttons.whatsappButtonsCount ?? 0;
        buttonSummaryHtml = `<span style="color:#047857;font-weight:600;">Thank-You WhatsApp Check PASSED:</span> All ${cnt} WhatsApp button link(s) open properly`;
        buttonSummaryText = `Thank-You WhatsApp Check PASSED (${cnt} WhatsApp link(s) open properly)`;
      } else if (r.buttons.whatsappCheckStatus === "none") {
        buttonSummaryHtml = `<span style="color:#64748b;">No WhatsApp link on Thank-You page (OK)</span>`;
        buttonSummaryText = "No WhatsApp link on Thank-You page (OK)";
      } else if (
        r.buttons.whatsappCheckStatus === "missing_whatsapp" ||
        r.buttons.whatsappCheckStatus === "no_buttons"
      ) {
        const rows = (r.buttons.whatsappMismatchedButtons || [])
          .map(
            (m) =>
              `<li><strong>False Button:</strong> ${escapeHtml(m.name)} → <code>${escapeHtml(m.link)}</code></li>`
          )
          .join("");
        buttonSummaryHtml =
          `<span style="color:#be123c;font-weight:600;">Thank-You WhatsApp Link FAILED (Not Opening)</span>` +
          (rows
            ? `<ul style="margin:4px 0 0 18px;padding:0;color:#be123c;">${rows}</ul>`
            : "");
        buttonSummaryText =
          r.buttons.whatsappMismatchedButtons &&
          r.buttons.whatsappMismatchedButtons.length > 0
            ? `THANK-YOU WHATSAPP LINK FAILED: ${r.buttons.whatsappMismatchedButtons
                .map((m) => `False Button "${m.name}" -> ${m.link}`)
                .join(", ")}`
            : "THANK-YOU WHATSAPP LINK FAILED";
      } else if (r.buttons.paymentSameLinkStatus === "all_matched") {
        const cnt = r.buttons.paymentButtonsFound?.length ?? 0;
        buttonSummaryHtml = `<span style="color:#047857;font-weight:600;">All ${cnt} button(s) match:</span> <a href="${escapeHtml(r.buttons.paymentMatchedLink || "#")}">${escapeHtml(r.buttons.paymentMatchedLink || "")}</a>`;
        buttonSummaryText = `All ${cnt} button(s) MATCH -> ${r.buttons.paymentMatchedLink}`;
      } else if (r.buttons.paymentSameLinkStatus === "mismatched") {
        const rows = (r.buttons.paymentMismatchedButtons || [])
          .map(
            (m) =>
              `<li><strong>False Button:</strong> ${escapeHtml(m.name)} → <code>${escapeHtml(m.link)}</code></li>`
          )
          .join("");
        buttonSummaryHtml =
          `<span style="color:#be123c;font-weight:600;">Payment Links DO NOT MATCH</span>` +
          (r.buttons.paymentMatchedLink
            ? `<br/><strong>Expected Payment Link:</strong> <code>${escapeHtml(r.buttons.paymentMatchedLink)}</code>`
            : "") +
          `<ul style="margin:4px 0 0 18px;padding:0;color:#be123c;">${rows}</ul>`;
        buttonSummaryText =
          `MISMATCH (Expected: ${r.buttons.paymentMatchedLink || "none"}): ` +
          (r.buttons.paymentMismatchedButtons || [])
            .map((m) => `False Button "${m.name}" -> ${m.link}`)
            .join(", ");
      }

      const errorsHtml =
        r.error_messages.length === 0
          ? `<span style="color:#047857;">None</span>`
          : `<ul style="margin:4px 0 0 18px;padding:0;color:#be123c;">${r.error_messages
              .map((e) => `<li>${escapeHtml(e)}</li>`)
              .join("")}</ul>`;

      textLines.push(
        `[${r.overall_status.toUpperCase()}] ${r.target_name}`,
        `  URL: ${r.url}`,
        `  Page Loading: ${loadStatus}`,
        `  Button / Link Check: ${buttonSummaryText}`,
        ...(r.error_messages.length > 0
          ? [`  Critical Errors: ${r.error_messages.join(" | ")}`]
          : []),
        ""
      );

      const borderColor =
        r.overall_status === "fail" ? "#fecdd3" : "#bbf7d0";
      const badgeBg =
        r.overall_status === "fail" ? "#e11d48" : "#059669";

      return `
        <div style="border:1px solid ${borderColor};border-radius:12px;padding:16px;margin-bottom:14px;background:#ffffff;">
          <div style="margin-bottom:8px;">
            <span style="display:inline-block;background:${badgeBg};color:#fff;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;text-transform:uppercase;">
              ${escapeHtml(r.overall_status)}
            </span>
            <strong style="font-size:15px;margin-left:8px;color:#0f172a;">${escapeHtml(r.target_name)}</strong>
          </div>
          <p style="margin:0 0 10px 0;font-size:12px;color:#475569;">URL: <a href="${escapeHtml(r.url)}">${escapeHtml(r.url)}</a></p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;color:#1e293b;">
            <tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;width:165px;font-weight:600;">Page Loading</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${escapeHtml(loadStatus)}</td>
            </tr>
            <tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;vertical-align:top;">Button / Link Check</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${buttonSummaryHtml}</td>
            </tr>
            ${
              r.error_messages.length > 0
                ? `<tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;vertical-align:top;color:#be123c;">Critical Errors</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${errorsHtml}</td>
            </tr>`
                : ""
            }
          </table>
        </div>
      `;
    })
    .join("");

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:720px;margin:0 auto;">
        <h2 style="margin:0 0 6px 0;">${escapeHtml(subject)}</h2>
        <p style="margin:0 0 18px 0;font-size:13px;color:#475569;">
          Trigger: <strong>${escapeHtml(params.triggerSource)}</strong> •
          Passed: <strong style="color:#047857;">${passed.length}</strong> •
          Failed: <strong style="color:#be123c;">${failed.length}</strong>
        </p>
        ${cardsHtml}
      </div>
    </div>
  `;

  return {
    subject,
    html,
    text: textLines.join("\n"),
  };
}

async function sendViaResend(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const from =
    process.env.ALERT_EMAIL_FROM?.trim() ||
    "WebQA Crawler <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: params.to.split(",").map((s) => s.trim()),
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Resend API error (${res.status}): ${errText}`);
  }
}

async function sendViaSmtp(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const smtpHost = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const smtpPort = Number(process.env.SMTP_PORT || "465");
  const smtpUser = process.env.SMTP_USER!.trim();
  const smtpPass = process.env.SMTP_PASS!.trim();
  const from = process.env.ALERT_EMAIL_FROM?.trim() || smtpUser;

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });
}

export async function sendEmailReport(params: {
  runId: number;
  triggerSource: string;
  results: CrawlResultRecord[];
}): Promise<{
  sent: boolean;
  provider: "resend" | "smtp" | "none";
  to?: string;
  reason?: string;
}> {
  const to = (await getAlertEmail()) || process.env.ALERT_EMAIL_TO?.trim() || "";
  if (!to) {
    return {
      sent: false,
      provider: getEmailProviderName(),
      reason: "No recipient email address configured",
    };
  }

  const primaryProvider = getEmailProviderName();
  if (primaryProvider === "none") {
    return {
      sent: false,
      provider: primaryProvider,
      to,
      reason:
        "Configure SMTP_USER + SMTP_PASS (Gmail App Password) or RESEND_API_KEY",
    };
  }

  const { subject, html, text } = buildCrawlEmailReport(params);

  if (primaryProvider === "smtp") {
    try {
      await sendViaSmtp({ to, subject, html, text });
      return { sent: true, provider: "smtp", to };
    } catch (smtpErr) {
      if (isResendConfigured()) {
        console.warn(
          "[WebQA] SMTP send failed, falling back to Resend:",
          smtpErr instanceof Error ? smtpErr.message : smtpErr
        );
        await sendViaResend({ to, subject, html, text });
        return { sent: true, provider: "resend", to };
      }
      throw smtpErr;
    }
  }

  try {
    await sendViaResend({ to, subject, html, text });
    return { sent: true, provider: "resend", to };
  } catch (resendErr) {
    if (isSmtpConfigured()) {
      console.warn(
        "[WebQA] Resend failed, falling back to SMTP:",
        resendErr instanceof Error ? resendErr.message : resendErr
      );
      await sendViaSmtp({ to, subject, html, text });
      return { sent: true, provider: "smtp", to };
    }
    throw resendErr;
  }
}
