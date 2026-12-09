import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "WebQA Crawler | Free Twice-Daily Page, Timer & Payment Monitor",
  description:
    "Next.js + Playwright + Turso + GitHub Actions crawler for HTTP errors (404/505/201), buttons, countdown timers, and payment links.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                QA
              </span>
              <span>WebQA Crawler</span>
            </Link>

            <nav className="flex items-center gap-2 text-sm font-medium">
              <Link
                href="/"
                className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                Dashboard
              </Link>
              <Link
                href="/test-lab/healthy"
                className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                Test Lab
              </Link>
              <Link
                href="/test-lab/errors"
                className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                Error Codes
              </Link>
              <Link
                href="/setup"
                className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                Free Cloud Setup
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
          100% Free Stack: Next.js + Playwright + Turso SQLite + GitHub Actions
          (2x Daily) + Telegram Bot Alerts
        </footer>
      </body>
    </html>
  );
}
