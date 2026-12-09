import { NextResponse } from "next/server";
import { getRunWithResults } from "@/lib/db";
import { buildCrawlEmailReport, sendEmailReport } from "@/lib/email";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      runId?: number;
      previewOnly?: boolean;
    };

    const { run, results } = await getRunWithResults(body.runId);
    if (!run || results.length === 0) {
      return NextResponse.json(
        { error: "No crawl run results yet. Run a crawl first!" },
        { status: 400 }
      );
    }

    const report = buildCrawlEmailReport({
      runId: run.id,
      triggerSource: run.trigger_source,
      results,
    });

    if (body.previewOnly) {
      return NextResponse.json({
        sent: false,
        previewOnly: true,
        subject: report.subject,
        html: report.html,
        text: report.text,
      });
    }

    const delivery = await sendEmailReport({
      runId: run.id,
      triggerSource: run.trigger_source,
      results,
    });

    if (!delivery.sent) {
      return NextResponse.json(
        {
          error:
            delivery.reason ||
            "Email provider or recipient email not configured.",
          subject: report.subject,
          html: report.html,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      sent: true,
      provider: delivery.provider,
      to: delivery.to,
      subject: report.subject,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send email report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
