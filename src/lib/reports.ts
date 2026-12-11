import { buildCrawlEmailReport } from "@/lib/email";
export { buildCsvReport } from "@/lib/csv-report";
import type { CrawlResultRecord, CrawlRunRecord } from "@/types/crawler";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildStandaloneHtmlReport(params: {
  run: CrawlRunRecord;
  results: CrawlResultRecord[];
}): string {
  const { run, results } = params;
  const emailReport = buildCrawlEmailReport({
    runId: run.id,
    triggerSource: run.trigger_source,
    results,
  });

  const passedCount = results.filter((r) => r.overall_status !== "fail").length;
  const failedCount = results.filter((r) => r.overall_status === "fail").length;
  const avgMs =
    results.length > 0
      ? Math.round(
          results.reduce((sum, r) => sum + r.response_time_ms, 0) /
            results.length
        )
      : 0;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(emailReport.subject)}</title>
  <style>
    body { margin: 0; font-family: Inter, system-ui, -apple-system, sans-serif; background: #f1f5f9; color: #0f172a; }
    .topbar { background: #0f172a; color: #f8fafc; padding: 18px 24px; }
    .topbar-inner { max-width: 760px; margin: 0 auto; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
    .stats { max-width: 760px; margin: 18px auto 0; padding: 0 24px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
    .stat { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
    .stat-label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 600; }
    .stat-val { font-size: 20px; font-weight: 700; margin-top: 4px; }
    .print-btn { background: #7047F5; color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }
    @media (max-width: 640px) { .stats { grid-template-columns: repeat(2, 1fr); } }
    @media print { .print-btn { display: none; } body { background: #ffffff; } }
  </style>
</head>
<body>
  <div class="topbar">
    <div class="topbar-inner">
      <div>
        <div style="font-size:16px;font-weight:700;">WebQA Studio — Crawl Inspection Report</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:2px;">Run #${run.id} • ${escapeHtml(run.trigger_source)} • ${escapeHtml(run.started_at)}</div>
      </div>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>
  <div class="stats">
    <div class="stat"><div class="stat-label">Pages Checked</div><div class="stat-val">${results.length}</div></div>
    <div class="stat"><div class="stat-label">Passed</div><div class="stat-val" style="color:#059669;">${passedCount}</div></div>
    <div class="stat"><div class="stat-label">Failed</div><div class="stat-val" style="color:#e11d48;">${failedCount}</div></div>
    <div class="stat"><div class="stat-label">Avg Load</div><div class="stat-val">${avgMs}ms</div></div>
  </div>
  ${emailReport.html}
</body>
</html>`;
}
