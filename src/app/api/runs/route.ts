import { NextResponse } from "next/server";
import { getRunWithResults, listRecentRuns } from "@/lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const runIdParam = searchParams.get("runId");
    const runId = runIdParam ? Number(runIdParam) : undefined;

    const [runs, detail] = await Promise.all([
      listRecentRuns(20),
      getRunWithResults(
        runId && !Number.isNaN(runId) ? runId : undefined
      ),
    ]);

    return NextResponse.json({
      runs,
      activeRun: detail.run,
      results: detail.results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load runs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
