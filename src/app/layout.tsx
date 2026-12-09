import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "WebQA Crawler | Automated Webpage, Button-Link & Payment Monitor",
  description:
    "Next.js + Playwright + Turso + GitHub Actions crawler for HTTP errors, button link matching, countdown timers, SEO checks, and payment links.",
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('webqa_theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
        <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-white"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-indigo-700 text-xs font-extrabold text-white shadow-sm dark:from-indigo-500 dark:to-purple-600">
                QA
              </span>
              <div>
                <span className="block leading-none">WebQA Studio</span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  2x Daily Cloud Monitor
                </span>
              </div>
            </Link>

            <nav className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium">
              <Link
                href="/"
                className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                Dashboard
              </Link>
              <Link
                href="/setup"
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cloud Setup
              </Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          WebQA Studio • Next.js + Playwright + Turso + GitHub Actions (2x Daily)
          + Resend / Gmail
        </footer>
      </body>
    </html>
  );
}
