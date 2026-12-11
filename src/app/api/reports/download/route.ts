import { NextResponse } from "next/server";
import { getRunWithResults } from "@/lib/db";
import { buildCsvReport, buildStandaloneHtmlReport } from "@/lib/reports";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const runIdParam = searchParams.get("runId");
    const format = (searchParams.get("format") || "html").toLowerCase();
    const inline = searchParams.get("inline") === "1";

    const runId = runIdParam ? Number(runIdParam) : undefined;
    const { run, results } = await getRunWithResults(
      runId && !Number.isNaN(runId) ? runId : undefined
    );

    if (!run || results.length === 0) {
      return NextResponse.json(
        { error: "No crawl report available yet. Run a crawl first." },
        { status: 404 }
      );
    }

    const baseFilename = `webqa-report-run-${run.id}`;

    if (format === "csv") {
      const csv = buildCsvReport(results);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFilename}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "json") {
      const payload = JSON.stringify(
        {
          run,
          summary: {
            total: results.length,
            passed: results.filter((r) => r.overall_status !== "fail").length,
            failed: results.filter((r) => r.overall_status === "fail").length,
          },
          results,
        },
        null,
        2
      );
      return new NextResponse(payload, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFilename}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const html = buildStandaloneHtmlReport({ run, results });
    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": inline
          ? `inline; filename="${baseFilename}.html"`
          : `attachment; filename="${baseFilename}.html"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
