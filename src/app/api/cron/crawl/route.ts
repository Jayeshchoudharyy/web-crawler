import { NextResponse } from "next/server";
import { runFullCrawl } from "@/crawler/engine";

export const maxDuration = 60;

async function handleCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const summary = await runFullCrawl("scheduled_self_cron");
    return NextResponse.json({
      ok: true,
      mode: "self_crawler_cron",
      runId: summary.runId,
      passedCount: summary.passedCount,
      failedCount: summary.failedCount,
      emailSent: summary.emailSent,
      emailReason: summary.emailReason,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Scheduled crawl failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
