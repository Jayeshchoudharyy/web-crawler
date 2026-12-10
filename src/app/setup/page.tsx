import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function SetupGuidePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#7047F5]/50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
      </div>

      <span className="inline-block rounded-full bg-[#10B981]/15 px-3 py-1 text-xs font-semibold text-[#10B981]">
        100% Self-Contained Cloud Setup (Zero GitHub Actions)
      </span>
      <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
        Deploy Online (Vercel + Built-in Self-Crawler + Turso Cloud + Email)
      </h1>
      <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
        Your custom TypeScript HTTP + Cheerio crawler runs directly inside your
        Next.js backend (both on Vercel Serverless and locally) with zero
        external GitHub Actions or Playwright browser dependencies.
      </p>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Step 1: Set Up Email Delivery (Gmail SMTP Preferred or Resend API)
        </h2>
        <div className="mt-3 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            <strong className="text-[var(--text-primary)]">
              Option A — Free Gmail SMTP (Recommended — delivers to any
              recipient):
            </strong>{" "}
            Enable 2-Step Verification on Google, generate a 16-char App
            Password, and set:
          </p>
          <pre className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[#080B14] p-3 text-xs text-[#F8FAFC]">
{`ALERT_EMAIL_TO=your-email@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-app-password`}
          </pre>
          <p>
            <strong className="text-[var(--text-primary)]">
              Option B — Resend API:
            </strong>{" "}
            Set <code>RESEND_API_KEY</code> and <code>ALERT_EMAIL_TO</code>.
            When both SMTP and Resend are configured, SMTP runs first with
            automatic fallback.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Step 2: Create Free Turso SQLite Database
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs text-[var(--text-secondary)]">
          <li>
            Sign up free at <code>turso.tech</code> (5 GB storage, always-on
            HTTP pipeline).
          </li>
          <li>
            Copy your <code>TURSO_DATABASE_URL</code> (<code>libsql://...</code>)
            and generate a read/write <code>TURSO_AUTH_TOKEN</code>.
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Step 3: Configure Vercel Environment Variables &amp; Built-in Cron
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs text-[var(--text-secondary)]">
          <li>
            Add <code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code>,
            and your SMTP / Resend environment variables in Vercel Project
            Settings.
          </li>
          <li>
            <code>vercel.json</code> automatically schedules{" "}
            <code>/api/cron/crawl</code> twice daily at{" "}
            <strong className="text-[var(--text-primary)]">9:00 AM IST</strong>{" "}
            (03:30 UTC) and{" "}
            <strong className="text-[var(--text-primary)]">21:00 IST</strong>{" "}
            (15:30 UTC) using your built-in self-crawler, and clicking{" "}
            <strong className="text-[var(--text-primary)]">
              Run Crawl Now
            </strong>{" "}
            executes immediately on Vercel without any GitHub token!
          </li>
          <li>
            You can also trigger extra on-demand runs anytime by calling{" "}
            <code>https://your-app.vercel.app/api/cron/crawl</code> from any
            HTTP client or cron service.
          </li>
        </ol>
      </section>
    </div>
  );
}
