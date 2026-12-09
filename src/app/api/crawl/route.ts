import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { getRunWithResults } from "@/lib/db";

const execFileAsync = promisify(execFile);

export async function POST(request: Request) {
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

  const ghToken = process.env.GITHUB_TOKEN?.trim();
  const ghRepo = process.env.GITHUB_REPO?.trim();
  const ghWorkflow =
    process.env.GITHUB_WORKFLOW_FILE?.trim() || "crawl.yml";

  if (process.env.VERCEL === "1") {
    if (!ghToken || !ghRepo || ghRepo.includes("your-username")) {
      return NextResponse.json(
        {
          error:
            "On Vercel, set GITHUB_TOKEN and GITHUB_REPO to trigger the GitHub Actions Playwright runner remotely.",
        },
        { status: 400 }
      );
    }

    const ghRes = await fetch(
      `https://api.github.com/repos/${ghRepo}/actions/workflows/${ghWorkflow}/dispatches`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${ghToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({ ref: "main" }),
      }
    );

    if (!ghRes.ok) {
      const errText = await ghRes.text();
      return NextResponse.json(
        { error: `GitHub dispatch failed (${ghRes.status}): ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      mode: "github_dispatch",
      message:
        "GitHub Actions crawler triggered! Results will appear here in ~1-2 minutes.",
    });
  }

  try {
    const tsxCli = path.join(
      process.cwd(),
      "node_modules",
      "tsx",
      "dist",
      "cli.mjs"
    );
    const crawlerEntry = path.join(process.cwd(), "src", "crawler", "cli.ts");

    await execFileAsync(process.execPath, [tsxCli, crawlerEntry], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        CRAWL_TRIGGER_SOURCE:
          targetIds && targetIds.length > 0
            ? "selected_targets_local"
            : targetId
              ? "single_target_local"
              : "manual_local",
        ...(targetId ? { CRAWL_TARGET_ID: String(targetId) } : {}),
        ...(targetIds && targetIds.length > 0
          ? { CRAWL_TARGET_IDS: targetIds.join(",") }
          : {}),
      },
      timeout: 120_000,
    });

    const latest = await getRunWithResults();
    return NextResponse.json({
      mode: "local",
      runId: latest.run?.id ?? 0,
      passedCount: latest.run?.passed_count ?? 0,
      failedCount: latest.run?.failed_count ?? 0,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run Playwright crawl";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
