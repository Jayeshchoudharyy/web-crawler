import nodemailer from "nodemailer";
import { getAlertEmail } from "@/lib/db";
import { describeHttpStatus } from "@/lib/http-codes";
import type { CrawlResultRecord } from "@/types/crawler";

export function isEmailConfigured(): boolean {
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
  return hasResend || hasSmtp;
}

export function getEmailProviderName(): "resend" | "smtp" | "none" {
  if (process.env.RESEND_API_KEY?.trim()) return "resend";
  if (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    return "smtp";
  }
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

  const cardsHtml = params.results
    .map((r) => {
      const loadStatus = r.page_loaded
        ? `Loaded (${describeHttpStatus(r.status_code)}, ${r.response_time_ms}ms)`
        : `Failed to Load (${describeHttpStatus(r.status_code)})`;

      // Button same-link summary
      let buttonSummaryHtml = `<span style="color:#64748b;">Skipped</span>`;
      let buttonSummaryText = "Skipped";

      if (r.buttons.sameLinkStatus === "all_matched") {
        buttonSummaryHtml = `<span style="color:#047857;font-weight:600;">All ${r.buttons.visible} button(s) contain the SAME link</span><br/>
          <strong>Matched Link:</strong> <a href="${escapeHtml(r.buttons.matchedLink || "#")}">${escapeHtml(r.buttons.matchedLink || "")}</a>`;
        buttonSummaryText = `All ${r.buttons.visible} button(s) match -> Matched Link: ${r.buttons.matchedLink}`;
      } else if (r.buttons.sameLinkStatus === "mismatched") {
        const mismatchRows = r.buttons.mismatchedButtons
          .map(
            (m) =>
              `<li><strong>${escapeHtml(m.name)}</strong> → <code>${escapeHtml(m.link)}</code></li>`
          )
          .join("");
        buttonSummaryHtml = `<span style="color:#be123c;font-weight:600;">Buttons do NOT contain the same link</span>
          ${r.buttons.matchedLink ? `<br/><strong>Reference / Matched Link:</strong> <code>${escapeHtml(r.buttons.matchedLink)}</code>` : ""}
          <ul style="margin:6px 0 0 18px;padding:0;color:#be123c;">${mismatchRows}</ul>`;
        buttonSummaryText =
          `MISMATCHED BUTTONS (Reference: ${r.buttons.matchedLink || "none"}):\n` +
          r.buttons.mismatchedButtons
            .map((m) => `      * Button "${m.name}" -> ${m.link}`)
            .join("\n");
      } else if (r.buttons.sameLinkStatus === "no_links") {
        buttonSummaryHtml = `<span style="color:#64748b;">No links found on buttons (${r.buttons.visible} visible buttons)</span>`;
        buttonSummaryText = `No links found on buttons (${r.buttons.visible} visible buttons)`;
      }

      const timerText =
        r.timer.status === "skipped"
          ? "Skipped"
          : `${r.timer.status.toUpperCase()} — ${r.timer.message}`;

      const paymentHtml =
        r.payment_links.length === 0
          ? `<span style="color:#64748b;">None detected</span>`
          : `<ul style="margin:4px 0 0 18px;padding:0;">${r.payment_links
              .map(
                (p) =>
                  `<li style="color:${p.ok ? "#047857" : "#be123c"};"><strong>${escapeHtml(p.label)}</strong> (${p.statusCode ?? "ERR"}): <code>${escapeHtml(p.url)}</code> ${p.ok ? "— OK" : `— ${escapeHtml(p.error || "Failed")}`}</li>`
              )
              .join("")}</ul>`;

      const metaSummary = [
        r.meta?.title ? `Title: "${escapeHtml(r.meta.title)}"` : "No &lt;title&gt;",
        r.meta?.redirected ? "Redirected" : null,
        r.meta?.hasNoindex ? "NOINDEX active" : null,
        r.meta?.requiredTextMatched === true
          ? "Required keyword found"
          : r.meta?.requiredTextMatched === false
            ? "Required keyword missing"
            : null,
      ]
        .filter(Boolean)
        .join(" • ");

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
        `  Buttons Same-Link Check: ${buttonSummaryText}`,
        `  Timer: ${timerText}`,
        ...(r.error_messages.length > 0
          ? [`  Errors: ${r.error_messages.join(" | ")}`]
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
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;vertical-align:top;">Button Links Check</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${buttonSummaryHtml}</td>
            </tr>
            <tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;">Timer Check</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${escapeHtml(timerText)}</td>
            </tr>
            <tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;vertical-align:top;">Payment Links</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${paymentHtml}</td>
            </tr>
            <tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;">Page Meta / SEO</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${metaSummary}</td>
            </tr>
            <tr>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;font-weight:600;vertical-align:top;">Errors</td>
              <td style="padding:6px 8px;border-top:1px solid #f1f5f9;">${errorsHtml}</td>
            </tr>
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

  const provider = getEmailProviderName();
  if (provider === "none") {
    return {
      sent: false,
      provider,
      to,
      reason: "Configure SMTP_USER + SMTP_PASS (Gmail) or RESEND_API_KEY in .env.local",
    };
  }

  const { subject, html, text } = buildCrawlEmailReport(params);

  if (provider === "resend") {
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
        to: to.split(",").map((s) => s.trim()),
        subject,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Resend API error (${res.status}): ${errText}`);
    }

    return { sent: true, provider: "resend", to };
  }

  // SMTP (supports Gmail App Passwords out of the box)
  const smtpHost = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const smtpPort = Number(process.env.SMTP_PORT || "465");
  const smtpUser = process.env.SMTP_USER!.trim();
  const smtpPass = process.env.SMTP_PASS!.trim();
  const from = process.env.ALERT_EMAIL_FROM?.trim() || smtpUser;

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });

  return { sent: true, provider: "smtp", to };
}
