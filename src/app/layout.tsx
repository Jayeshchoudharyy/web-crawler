import type { Metadata } from "next";
import Link from "next/link";
import { Activity, Cloud, LayoutDashboard } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "WebQA Studio (AstroCrawler) | Self-Contained Website Monitor",
  description:
    "Self-hosted Next.js TypeScript crawler for HTTP errors, SEO hygiene, response performance, button link consistency, countdown timers, and payment links.",
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('webqa_theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
          <div className="flex h-14 w-full items-center justify-between gap-2 px-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <Link
                href="/"
                className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)]"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7047F5] text-white shadow-xs">
                  <Activity className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <span className="block truncate whitespace-nowrap text-sm leading-tight font-bold">
                    WebQA Studio
                  </span>
                  <span className="hidden truncate whitespace-nowrap text-[11px] font-medium text-[var(--text-secondary)] sm:block">
                    AstroCrawler Monitor
                  </span>
                </div>
              </Link>
              <span className="hidden md:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#10B981]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                System Operational
              </span>
            </div>

            <nav className="flex shrink-0 items-center gap-1.5 text-xs font-medium sm:gap-2">
              <Link
                href="/"
                className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Dashboard</span>
              </Link>
              <Link
                href="/setup"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)] px-2.5 py-1.5 text-[var(--text-primary)] transition hover:border-[#7047F5]/50 sm:px-3"
              >
                <Cloud className="h-3.5 w-3.5 shrink-0 text-[#7047F5]" />
                <span className="sm:hidden">Setup</span>
                <span className="hidden sm:inline">Cloud Setup</span>
              </Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-3.5 pb-16 text-center text-xs text-[var(--text-secondary)] lg:pb-3.5">
          WebQA Studio (AstroCrawler) • Next.js Self-Crawler + Turso Cloud +
          Vercel Cron + SMTP / Resend
        </footer>
      </body>
    </html>
  );
}
