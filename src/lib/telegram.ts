import type { CrawlResultRecord } from "@/types/crawler";

export function isTelegramConfigured(): boolean {
  return Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHAT_ID?.trim()
  );
}

export async function sendTelegramAlert(params: {
  runId: number;
  triggerSource: string;
  results: CrawlResultRecord[];
}): Promise<{ sent: boolean; reason?: string }> {
  if (!isTelegramConfigured()) {
    return { sent: false, reason: "Telegram credentials not configured" };
  }

  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID!.trim();

  const failed = params.results.filter((r) => r.overall_status === "fail");
  const warnings = params.results.filter((r) => r.overall_status === "warning");
  const passed = params.results.filter((r) => r.overall_status === "pass");

  const alwaysNotify = process.env.TELEGRAM_ALWAYS_NOTIFY === "true";
  if (failed.length === 0 && !alwaysNotify) {
    return { sent: false, reason: "All checks passed; alert suppressed" };
  }

  const lines: string[] = [
    failed.length > 0
      ? `🚨 Web Crawler Alert (Run #${params.runId})`
      : `✅ Web Crawler Report (Run #${params.runId})`,
    `Trigger: ${params.triggerSource}`,
    `Summary: ${passed.length} Passed | ${warnings.length} Warnings | ${failed.length} Failed`,
    "",
  ];

  for (const item of failed.slice(0, 8)) {
    lines.push(`❌ ${item.target_name}`);
    lines.push(`   URL: ${item.url}`);
    lines.push(`   HTTP: ${item.status_code ?? "Network Error"}`);
    for (const msg of item.error_messages.slice(0, 3)) {
      lines.push(`   • ${msg}`);
    }
    lines.push("");
  }

  if (failed.length > 8) {
    lines.push(`...and ${failed.length - 8} more failed pages.`);
  }

  const text = lines.join("\n").slice(0, 3800);

  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Telegram API error (${response.status}): ${errText}`);
  }

  return { sent: true };
}
