import fs from "node:fs";
import path from "node:path";
import { runFullCrawl } from "./engine";

// Load .env.local automatically when running from CLI / local dev
const envLocalPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envLocalPath);
}

async function main() {
  const trigger = process.env.CRAWL_TRIGGER_SOURCE || "cli";
  const targetIdEnv = process.env.CRAWL_TARGET_ID
    ? Number(process.env.CRAWL_TARGET_ID)
    : undefined;
  const targetIdsEnv = process.env.CRAWL_TARGET_IDS
    ? process.env.CRAWL_TARGET_IDS.split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    : undefined;
  console.log(`Starting QA Web Crawler (trigger: ${trigger})...`);

  const summary = await runFullCrawl(trigger, targetIdEnv, targetIdsEnv);
  console.log(
    `\nCrawl Run #${summary.runId} completed: ${summary.passedCount} passed/warning, ${summary.failedCount} failed.`
  );
  console.log(`Email report sent: ${summary.emailSent ? "Yes" : "No"}`);
  console.log(`Telegram alert sent: ${summary.telegramSent ? "Yes" : "No"}`);

  for (const r of summary.results) {
    const badge =
      r.overall_status === "pass"
        ? "PASS"
        : r.overall_status === "warning"
          ? "WARN"
          : "FAIL";
    console.log(
      `[${badge}] ${r.target_name} (Loaded: ${r.page_loaded}, HTTP ${r.status_code ?? "ERR"}) - ${r.response_time_ms}ms`
    );
    if (r.buttons.sameLinkStatus === "all_matched") {
      console.log(`   -> Buttons Matched Link: ${r.buttons.matchedLink}`);
    } else if (r.buttons.sameLinkStatus === "mismatched") {
      console.log(
        `   -> Mismatched Buttons: ${r.buttons.mismatchedButtons.map((m) => `${m.name} (${m.link})`).join(", ")}`
      );
    }
    for (const err of r.error_messages) {
      console.log(`   -> ${err}`);
    }
  }
}

main().catch((err) => {
  console.error("Crawler crashed:", err);
  process.exit(1);
});
