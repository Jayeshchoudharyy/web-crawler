export default function SetupGuidePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
        100% Free Online Deployment & Email Guide
      </span>
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">
        Deploy Online for $0 (Vercel + Turso + GitHub Actions + Free Email)
      </h1>
      <p className="text-sm leading-relaxed text-slate-600">
        Vercel hosts your Next.js dashboard for free, Turso stores your
        multiple webpage links and crawl history without pausing, GitHub Actions
        runs Playwright twice daily for free, and Gmail SMTP (or Resend) emails
        you the full report.
      </p>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Step 1: Set Up Free Email Reports (Gmail App Password or Resend)
        </h2>
        <div className="mt-3 space-y-3 text-sm text-slate-600">
          <p>
            <strong>Option A — Free Gmail SMTP (Recommended):</strong>
          </p>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Turn on 2-Step Verification on your Google account.</li>
            <li>
              Go to <strong>Google Account → Security → App passwords</strong>{" "}
              and generate an App Password for &quot;Mail&quot;.
            </li>
            <li>
              In <code>web-crawler/.env.local</code> (and GitHub Secrets), set:
              <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100">
{`ALERT_EMAIL_TO=your-email@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-app-password`}
              </pre>
            </li>
          </ol>
          <p className="pt-2">
            <strong>Option B — Free Resend API (3,000 emails/month):</strong> Set{" "}
            <code>RESEND_API_KEY</code> and <code>ALERT_EMAIL_TO</code>.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Step 2: Create Free Turso SQLite Database
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
          <li>
            Sign up free at <code>turso.tech</code> (5 GB storage, never pauses
            for inactivity).
          </li>
          <li>Create a database (e.g., <code>web-qa-crawler</code>).</li>
          <li>
            Copy your <code>TURSO_DATABASE_URL</code> (<code>libsql://...</code>)
            and generate a read/write <code>TURSO_AUTH_TOKEN</code>.
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Step 3: Push Repo to GitHub & Add Secrets
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
          <li>Push <code>web-crawler/</code> to a GitHub repository.</li>
          <li>
            In GitHub Repo →{" "}
            <strong>Settings → Secrets and variables → Actions</strong>, add{" "}
            <code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code>,{" "}
            <code>ALERT_EMAIL_TO</code>, <code>SMTP_USER</code>,{" "}
            <code>SMTP_PASS</code> (and optional Telegram secrets).
          </li>
          <li>
            <code>.github/workflows/crawl.yml</code> runs automatically{" "}
            <strong>twice daily</strong> (<code>23 4,16 * * *</code> UTC).
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Step 4: Deploy Dashboard Free on Vercel
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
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
