"use client";

import { useState } from "react";
import {
  Bell,
  CalendarClock,
  ClipboardCheck,
  Code2,
  CreditCard,
  Gauge,
  Globe,
  LayoutDashboard,
  Link2,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  SearchCheck,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import type {
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
  SavedLinkList,
} from "@/types/crawler";
import {
  EmailReportsSection,
  ScheduledAutomationSection,
  SettingsSection,
} from "./dashboard/AutomationAndReportsSection";
import {
  LinkMonitoringSection,
  PaymentMonitoringSection,
} from "./dashboard/LinksAndPaymentsSection";
import { CodeAnalysisSection } from "./dashboard/CodeAnalysisSection";
import { OverviewSection } from "./dashboard/OverviewSection";
import { PageInsightsSection } from "./dashboard/PageInsightsSection";
import { PerformanceSection } from "./dashboard/PerformanceSection";
import { ResultsSection } from "./dashboard/ResultsSection";
import { SeoSection } from "./dashboard/SeoSection";
import { WebsitesSection } from "./dashboard/WebsitesSection";
import type { NavSection } from "./dashboard/types";

interface CrawlerDashboardProps {
  initialTargets: CrawlTarget[];
  initialRuns: CrawlRunRecord[];
  initialActiveRun: CrawlRunRecord | null;
  initialResults: CrawlResultRecord[];
  initialRecentResults: CrawlResultRecord[];
  initialSavedLists: SavedLinkList[];
  initialAlertEmail: string;
  initialPerfThresholdMs: number;
  initialRequestTimeoutMs: number;
  initialError?: string | null;
  isVercelWithoutTurso?: boolean;
  emailProvider: "resend" | "smtp" | "none";
  dbMode: "turso" | "local_json";
  telegramConfigured: boolean;
}

export function CrawlerDashboard({
  initialTargets,
  initialRuns,
  initialActiveRun,
  initialResults,
  initialRecentResults,
  initialSavedLists,
  initialAlertEmail,
  initialPerfThresholdMs,
  initialRequestTimeoutMs,
  initialError = null,
  isVercelWithoutTurso = false,
  emailProvider,
  dbMode,
  telegramConfigured,
}: CrawlerDashboardProps) {
  const [activeSection, setActiveSection] = useState<NavSection>("overview");
  const [insightsInitialUrl, setInsightsInitialUrl] = useState<string | null>(
    null
  );
  const [codeInitialUrl, setCodeInitialUrl] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [targets, setTargets] = useState<CrawlTarget[]>(initialTargets);
  const [runs, setRuns] = useState<CrawlRunRecord[]>(initialRuns);
  const [activeRun, setActiveRun] = useState<CrawlRunRecord | null>(
    initialActiveRun
  );
  const [results, setResults] = useState<CrawlResultRecord[]>(initialResults);
  const [recentResults, setRecentResults] =
    useState<CrawlResultRecord[]>(initialRecentResults);
  const [savedLists, setSavedLists] =
    useState<SavedLinkList[]>(initialSavedLists);
  const [alertEmail, setAlertEmail] = useState(initialAlertEmail);
  const [perfThresholdMs, setPerfThresholdMs] = useState(initialPerfThresholdMs);
  const [requestTimeoutMs, setRequestTimeoutMs] = useState(
    initialRequestTimeoutMs
  );

  const [crawling, setCrawling] = useState(false);
  const [crawlingTargetId, setCrawlingTargetId] = useState<number | null>(null);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(
    initialError
      ? { type: "error", text: initialError }
      : isVercelWithoutTurso
        ? {
            type: "error",
            text: "Turso DB is not configured yet on Vercel. Configure TURSO_DATABASE_URL & TURSO_AUTH_TOKEN for permanent cloud storage.",
          }
        : null
  );

  const refreshData = async (runId?: number) => {
    const [targetsRes, runsRes, listsRes] = await Promise.all([
      fetch("/api/targets", { cache: "no-store" }),
      fetch(runId ? `/api/runs?runId=${runId}` : "/api/runs", {
        cache: "no-store",
      }),
      fetch("/api/lists", { cache: "no-store" }),
    ]);
    if (targetsRes.ok) {
      const tData = await targetsRes.json();
      setTargets(tData.targets || []);
    }
    if (runsRes.ok) {
      const rData = await runsRes.json();
      setRuns(rData.runs || []);
      setActiveRun(rData.activeRun || null);
      setResults(rData.results || []);
      if (Array.isArray(rData.recentResults)) {
        setRecentResults(rData.recentResults);
      }
    }
    if (listsRes.ok) {
      const lData = await listsRes.json();
      setSavedLists(lData.lists || []);
    }
  };

  const handleRunCrawl = async (targetId?: number, targetIds?: number[]) => {
    if (targetId) {
      setCrawlingTargetId(targetId);
    } else {
      setCrawling(true);
    }
    setBanner(null);

    try {
      const res = await fetch("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          targetIds && targetIds.length > 0
            ? { targetIds }
            : targetId
              ? { targetId }
              : {}
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Crawl failed");

      const mailNote = data.emailSent
        ? " Email report sent!"
        : data.emailReason
          ? ` (Email skipped: ${data.emailReason})`
          : "";
      setBanner({
        type: "success",
        text: `Self-Crawler Run #${data.runId} finished: ${data.passedCount} passed/warning, ${data.failedCount} failed.${mailNote}`,
      });
      await refreshData(data.runId);
      setActiveSection("results");
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to start crawl",
      });
    } finally {
      setCrawling(false);
      setCrawlingTargetId(null);
    }
  };

  const handleSaveEmail = async (email: string) => {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alertEmail: email }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "error", text: data.error || "Failed saving email" });
      return;
    }
    setAlertEmail(data.alertEmail || "");
    setBanner({
      type: "success",
      text: email ? `Saved alert recipient: ${email}` : "Cleared recipient email.",
    });
  };

  const handleSaveThreshold = async (
    ms: number,
    nextRequestTimeoutMs?: number
  ) => {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        perfThresholdMs: ms,
        ...(nextRequestTimeoutMs !== undefined
          ? { requestTimeoutMs: nextRequestTimeoutMs }
          : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "error", text: data.error || "Invalid settings" });
      return;
    }
    setPerfThresholdMs(data.perfThresholdMs);
    if (typeof data.requestTimeoutMs === "number") {
      setRequestTimeoutMs(data.requestTimeoutMs);
    }
    setBanner({
      type: "success",
      text: `Updated settings: Slow threshold ${data.perfThresholdMs}ms • Req timeout ${data.requestTimeoutMs}ms.`,
    });
  };

  const failedCount = results.filter((r) => r.overall_status === "fail").length;
  const brokenPaymentCount = results.reduce(
    (sum, r) => sum + r.payment_links.filter((p) => !p.ok).length,
    0
  );
  const codeCriticalCount = results.reduce(
    (sum, r) => sum + (r.meta?.codeAnalysis?.criticalCount ?? 0),
    0
  );

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | string;
    badgeTone?: string;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "websites",
      label: "Websites & URLs",
      icon: Globe,
      badge: targets.length,
    },
    {
      id: "results",
      label: "Crawl Results",
      icon: ClipboardCheck,
      badge: failedCount > 0 ? failedCount : undefined,
      badgeTone: "bg-[#EF4444]/15 text-[#EF4444]",
    },
    { id: "insights", label: "Page Insights", icon: Sparkles },
    {
      id: "code",
      label: "Code Analysis",
      icon: Code2,
      badge: codeCriticalCount > 0 ? codeCriticalCount : undefined,
      badgeTone: "bg-[#EF4444]/15 text-[#EF4444]",
    },
    { id: "performance", label: "Performance Analytics", icon: Gauge },
    { id: "seo", label: "SEO Monitoring", icon: SearchCheck },
    { id: "links", label: "Link Monitoring", icon: Link2 },
    {
      id: "payments",
      label: "Payment Monitoring",
      icon: CreditCard,
      badge: brokenPaymentCount > 0 ? brokenPaymentCount : undefined,
      badgeTone: "bg-[#EF4444]/15 text-[#EF4444]",
    },
    {
      id: "automation",
      label: "Scheduled Automation",
      icon: CalendarClock,
    },
    { id: "reports", label: "Reports & Email", icon: Mail },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const selectSection = (id: NavSection) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };

  const alertItems = results.filter((r) => r.error_messages.length > 0);

  return (
    <div className="flex min-h-[calc(100vh-7.5rem)] w-full">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-200 lg:flex lg:flex-col ${
          sidebarCollapsed ? "w-16" : "w-60"
        }`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2.5">
          {!sidebarCollapsed && (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Navigation
            </span>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={
              sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
            }
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-[#7047F5] text-white shadow-2xs"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && (
                    <span className="truncate">{item.label}</span>
                  )}
                </span>
                {!sidebarCollapsed && item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : item.badgeTone ||
                          "bg-[var(--bg-surface-secondary)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="border-t border-[var(--border-subtle)] p-3 text-[11px] text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              DB: {dbMode === "turso" ? "Turso Cloud" : "Local JSON"}
            </p>
            <p className="mt-0.5">
              Mail:{" "}
              {emailProvider === "smtp"
                ? "SMTP"
                : emailProvider === "resend"
                  ? "Resend"
                  : "Not Set"}
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Drawer Backdrop & Panel */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <span className="text-sm font-bold text-[var(--text-primary)]">
                WebQA Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="mt-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium cursor-pointer ${
                      active
                        ? "bg-[#7047F5] text-white"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {item.badge !== undefined && (
                      <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="min-w-0 flex-1 overflow-x-hidden px-3 py-4 pb-20 sm:px-6 sm:py-5 lg:px-8 lg:pb-8">
        {/* Compact Workspace Bar (Mobile menu + Section breadcrumb + Alerts bell) */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation drawer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
              <span>Menu</span>
            </button>
            <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
              <span className="hidden sm:inline">Workspace / </span>
              <strong className="text-[var(--text-primary)]">
                {navItems.find((n) => n.id === activeSection)?.label}
              </strong>
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotificationsOpen(!notificationsOpen)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#7047F5]/50 cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5 text-[#8B5CF6]" />
              <span>Alerts</span>
              {alertItems.length > 0 && (
                <span className="rounded-full bg-[#EF4444] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {alertItems.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-lg sm:w-80">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    Latest Alerts ({alertItems.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setNotificationsOpen(false)}
                    className="text-[11px] text-[var(--text-secondary)] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {alertItems.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                    No active alerts.
                  </p>
                ) : (
                  <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto text-xs">
                    {alertItems.slice(0, 8).map((item, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/5 p-2"
                      >
                        <p className="truncate font-semibold text-[var(--text-primary)]">
                          {item.target_name}
                        </p>
                        <p className="truncate text-[11px] text-[#EF4444]">
                          {item.error_messages[0]}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Live Crawl Progress Bar */}
        {(crawling || crawlingTargetId !== null) && (
          <div className="mb-4 rounded-xl border border-[#7047F5]/40 bg-[#7047F5]/10 px-4 py-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-[var(--text-primary)]">
              <span>
                Running self-crawler checks (load status, speed, payment &amp;
                button links)...
              </span>
              <span className="animate-pulse text-[#8B5CF6]">Live</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[#7047F5]" />
            </div>
          </div>
        )}

        {/* Status Banner */}
        {banner && (
          <div
            className={`mb-5 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-xs font-medium ${
              banner.type === "success"
                ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
                : "border-[#EF4444]/30 bg-[#EF4444]/10 text-[#EF4444]"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="opacity-75 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Section Content */}
        {activeSection === "overview" && (
          <OverviewSection
            targets={targets}
            runs={runs}
            activeRun={activeRun}
            results={results}
            recentResults={recentResults}
            crawling={crawling}
            onRefresh={() => refreshData(activeRun?.id)}
            onRunCrawl={() => handleRunCrawl()}
            onNavigate={setActiveSection}
            onOpenCodeAnalysis={(url) => {
              setCodeInitialUrl(url);
              setActiveSection("code");
            }}
          />
        )}

        {activeSection === "websites" && (
          <WebsitesSection
            targets={targets}
            results={results}
            savedLists={savedLists}
            crawling={crawling}
            crawlingTargetId={crawlingTargetId}
            onRefresh={() => refreshData(activeRun?.id)}
            onRunCrawl={handleRunCrawl}
            onBanner={setBanner}
          />
        )}

        {activeSection === "results" && (
          <ResultsSection
            runs={runs}
            activeRun={activeRun}
            results={results}
            perfThresholdMs={perfThresholdMs}
            crawlingTargetId={crawlingTargetId}
            onSelectRun={(id) => refreshData(id)}
            onRetestTarget={(id) => handleRunCrawl(id)}
            onOpenReports={() => setActiveSection("reports")}
            onOpenPageInsights={(url) => {
              setInsightsInitialUrl(url);
              setActiveSection("insights");
            }}
            onOpenCodeAnalysis={(url) => {
              setCodeInitialUrl(url);
              setActiveSection("code");
            }}
          />
        )}

        {activeSection === "insights" && (
          <PageInsightsSection
            key={insightsInitialUrl || "default"}
            targets={targets}
            initialUrl={insightsInitialUrl}
          />
        )}

        {activeSection === "code" && (
          <CodeAnalysisSection
            key={codeInitialUrl || "default"}
            targets={targets}
            results={results}
            initialUrl={codeInitialUrl}
          />
        )}

        {activeSection === "performance" && (
          <PerformanceSection
            results={results}
            perfThresholdMs={perfThresholdMs}
            onSaveThreshold={handleSaveThreshold}
          />
        )}

        {activeSection === "seo" && <SeoSection results={results} />}

        {activeSection === "links" && (
          <LinkMonitoringSection results={results} />
        )}

        {activeSection === "payments" && (
          <PaymentMonitoringSection results={results} />
        )}

        {activeSection === "automation" && (
          <ScheduledAutomationSection
            targets={targets}
            crawling={crawling}
            crawlingTargetId={crawlingTargetId}
            onRefresh={() => refreshData(activeRun?.id)}
            onRunCrawl={(id) => handleRunCrawl(id)}
            onBanner={setBanner}
          />
        )}

        {activeSection === "reports" && (
          <EmailReportsSection
            alertEmail={alertEmail}
            emailProvider={emailProvider}
            runs={runs}
            activeRun={activeRun}
            results={results}
            onSelectRun={(id) => refreshData(id)}
            onSaveEmail={handleSaveEmail}
            onBanner={setBanner}
          />
        )}

        {activeSection === "settings" && (
          <SettingsSection
            dbMode={dbMode}
            emailProvider={emailProvider}
            telegramConfigured={telegramConfigured}
            perfThresholdMs={perfThresholdMs}
            requestTimeoutMs={requestTimeoutMs}
            onSavePerformanceSettings={handleSaveThreshold}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 py-1.5 backdrop-blur-md lg:hidden"
      >
        {(
          [
            { id: "overview", label: "Overview", icon: LayoutDashboard },
            { id: "websites", label: "URLs", icon: Globe },
            { id: "results", label: "Results", icon: ClipboardCheck },
            { id: "links", label: "Links", icon: Link2 },
            { id: "reports", label: "Reports", icon: Mail },
          ] as const
        ).map((m) => {
          const Icon = m.icon;
          const active = activeSection === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => selectSection(m.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium cursor-pointer ${
                active ? "text-[#7047F5]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
