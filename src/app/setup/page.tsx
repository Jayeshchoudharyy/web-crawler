import Link from "next/link";

export default function SetupGuidePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          ← Back to Dashboard
        </Link>
      </div>

      <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300">
        100% Free Online Deployment &amp; Email Guide
      </span>
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
        Deploy Online for $0 (Vercel + Turso + GitHub Actions + Free Email)
      </h1>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Vercel hosts your Next.js dashboard for free, Turso stores your
        multiple webpage links and crawl history without pausing, GitHub Actions
        runs Playwright twice daily for free, and Resend or Gmail SMTP emails
        you the full report.
      </p>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Step 1: Set Up Free Email Reports (Resend or Gmail App Password)
        </h2>
        <div className="mt-3 space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p>
            <strong>Option A — Resend Free API (3,000 emails/month):</strong>{" "}
            Set <code>RESEND_API_KEY</code> and <code>ALERT_EMAIL_TO</code>.
          </p>
          <p>
            <strong>Option B — Free Gmail SMTP:</strong> Enable 2-Step
            Verification on Google, generate an App Password, and set:
          </p>
          <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100 dark:bg-slate-950">
{`ALERT_EMAIL_TO=your-email@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-app-password`}
          </pre>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Step 2: Create Free Turso SQLite Database
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>
            Sign up free at <code>turso.tech</code> (5 GB storage, never pauses
            for inactivity).
          </li>
          <li>
            Copy your <code>TURSO_DATABASE_URL</code> (<code>libsql://...</code>)
            and generate a read/write <code>TURSO_AUTH_TOKEN</code>.
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Step 3: Push Repo to GitHub &amp; Add Secrets
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>Push <code>web-crawler/</code> to a GitHub repository.</li>
          <li>
            In GitHub Repo →{" "}
            <strong>Settings → Secrets and variables → Actions</strong>, add{" "}
            <code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code>,{" "}
            <code>ALERT_EMAIL_TO</code>, and <code>RESEND_API_KEY</code> (or
            SMTP keys).
          </li>
          <li>
            <code>.github/workflows/crawl.yml</code> runs automatically{" "}
            <strong>twice daily</strong> (<code>23 4,16 * * *</code> UTC).
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Step 4: Deploy Dashboard Free on Vercel
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>Import your GitHub repository in Vercel (Hobby Free plan).</li>
          <li>
            Add <code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code>,{" "}
            and your email env variables in Vercel.
          </li>
          <li>
            <em>Optional:</em> Add <code>GITHUB_TOKEN</code> and{" "}
            <code>GITHUB_REPO</code> so clicking{" "}
            <strong>Run Crawl Now</strong> on Vercel triggers GitHub Actions
            remotely.
          </li>
        </ol>
      </section>
    </div>
  );
}
