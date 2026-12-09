import { NextResponse } from "next/server";
import {
  getRunWithResults,
  listRecentResults,
  listRecentRuns,
} from "@/lib/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const runIdParam = searchParams.get("runId");
    const runId = runIdParam ? Number(runIdParam) : undefined;

    const [runs, detail, recentResults] = await Promise.all([
      listRecentRuns(50),
      getRunWithResults(
        runId && !Number.isNaN(runId) ? runId : undefined
      ),
      listRecentResults(250),
    ]);

    return NextResponse.json({
      runs,
      activeRun: detail.run,
      results: detail.results,
      recentResults,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load runs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
