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

async function DashboardLoader() {
  const [targets, runs, latest, alertEmail] = await Promise.all([
    listTargets(false),
    listRecentRuns(15),
    getRunWithResults(),
    getAlertEmail(),
  ]);

  return (
    <CrawlerDashboard
      initialTargets={targets}
      initialRuns={runs}
      initialActiveRun={latest.run}
      initialResults={latest.results}
      initialAlertEmail={alertEmail}
      emailProvider={getEmailProviderName()}
      dbMode={getDbMode()}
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
