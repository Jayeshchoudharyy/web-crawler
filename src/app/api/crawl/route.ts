import { NextResponse } from "next/server";
import { runFullCrawl } from "@/crawler/engine";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      targetId?: number;
      targetIds?: number[];
    };
    const targetId =
      body.targetId && !Number.isNaN(Number(body.targetId))
        ? Number(body.targetId)
        : undefined;
    const targetIds = Array.isArray(body.targetIds)
      ? body.targetIds
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0)
      : undefined;

    const triggerSource =
      targetIds && targetIds.length > 0
        ? "selected_targets_self"
        : targetId
          ? "single_target_self"
          : "manual_self_crawler";

    const summary = await runFullCrawl(triggerSource, targetId, targetIds);

    return NextResponse.json({
      mode: "self_crawler",
      runId: summary.runId,
      passedCount: summary.passedCount,
      failedCount: summary.failedCount,
      emailSent: summary.emailSent,
      emailReason: summary.emailReason,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run self-crawler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
