import { Suspense } from "react";
import { CrawlerDashboard } from "@/components/CrawlerDashboard";
import {
  getAlertEmail,
  getDbMode,
  getRunWithResults,
  listRecentRuns,
  listTargets,
} from "@/lib/db";
import { getEmailProviderName } from "@/lib/email";
import { isTelegramConfigured } from "@/lib/telegram";
import type {
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
} from "@/types/crawler";

async function DashboardLoader() {
  const dbMode = getDbMode();
  let targets: CrawlTarget[] = [];
  let runs: CrawlRunRecord[] = [];
  let latest: { run: CrawlRunRecord | null; results: CrawlResultRecord[] } = {
    run: null,
    results: [],
  };
  let alertEmail = "";
  let initialError: string | null = null;

  try {
    const [t, r, l, email] = await Promise.all([
      listTargets(false),
      listRecentRuns(15),
      getRunWithResults(),
      getAlertEmail(),
    ]);
    targets = t;
    runs = r;
    latest = l;
    alertEmail = email;
  } catch (err) {
    initialError =
      err instanceof Error
        ? err.message
        : "Database connection failed. Check TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.";
  }

  const isVercelWithoutTurso =
    process.env.VERCEL === "1" && dbMode !== "turso";

  return (
    <CrawlerDashboard
      initialTargets={targets}
      initialRuns={runs}
      initialActiveRun={latest.run}
      initialResults={latest.results}
      initialAlertEmail={alertEmail}
      initialError={initialError}
      isVercelWithoutTurso={isVercelWithoutTurso}
      emailProvider={getEmailProviderName()}
      dbMode={dbMode}
      telegramConfigured={isTelegramConfigured()}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-12 sm:px-6">
          <div className="h-12 w-1/3 animate-pulse rounded-xl bg-slate-200" />
          <div className="grid gap-4 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl bg-slate-200"
              />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <DashboardLoader />
    </Suspense>
  );
}
