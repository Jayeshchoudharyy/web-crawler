import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ButtonAudit,
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
  CreateTargetInput,
  PageMetaAudit,
  PaymentLinkCheck,
  PerformanceAudit,
  SavedLinkList,
  TargetCategory,
  TimerAudit,
} from "@/types/crawler";

export const MIN_PERF_THRESHOLD_MS = 3500;
export const MAX_PERF_THRESHOLD_MS = 30000;

export function normalizePerfThresholdMs(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return MIN_PERF_THRESHOLD_MS;
  return Math.max(
    MIN_PERF_THRESHOLD_MS,
    Math.min(MAX_PERF_THRESHOLD_MS, Math.round(num))
  );
}

interface LocalStore {
  nextTargetId: number;
  nextRunId: number;
  nextResultId: number;
  nextListId?: number;
  alertEmail?: string;
  perfThresholdMs?: number;
  requestTimeoutMs?: number;
  targets: CrawlTarget[];
  runs: CrawlRunRecord[];
  results: CrawlResultRecord[];
  savedLists?: SavedLinkList[];
}

type SqlArg = string | number | null;

interface HranaValue {
  type: "integer" | "float" | "text" | "blob" | "null";
  value?: string | number;
}

interface HranaResult {
  cols: Array<{ name: string }>;
  rows: HranaValue[][];
  last_insert_rowid: string | null;
}

interface SqlStatement {
  sql: string;
  args?: SqlArg[];
}

interface QueryResult {
  rows: Array<Record<string, string | number | null>>;
  lastInsertRowid: number;
}

let tursoSchemaReady = false;
let tursoSchemaPromise: Promise<void> | null = null;

export function getDbMode(): "turso" | "local_json" {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (url && (url.startsWith("libsql://") || url.startsWith("https://"))) {
    return "turso";
  }
  return "local_json";
}

function getTursoEndpoint(): string {
  const raw = process.env.TURSO_DATABASE_URL!.trim().replace(/\/+$/, "");
  const httpBase = raw.startsWith("libsql://")
    ? raw.replace(/^libsql:\/\//, "https://")
    : raw;
  return `${httpBase}/v2/pipeline`;
}

function encodeHranaArg(arg: SqlArg): HranaValue {
  if (arg === null || arg === undefined) return { type: "null" };
  if (typeof arg === "number") {
    return Number.isInteger(arg)
      ? { type: "integer", value: String(arg) }
      : { type: "float", value: arg };
  }
  return { type: "text", value: String(arg) };
}

function decodeHranaValue(val: HranaValue | undefined): string | number | null {
  if (!val || val.type === "null") return null;
  if (val.type === "integer") return Number(val.value ?? 0);
  if (val.type === "float") return Number(val.value ?? 0);
  return val.value !== undefined ? String(val.value) : null;
}

async function tursoPipeline(
  statements: SqlStatement[]
): Promise<QueryResult[]> {
  const endpoint = getTursoEndpoint();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  const maxAttempts = 5;

  const payload = JSON.stringify({
    baton: null,
    requests: [
      ...statements.map((s) => ({
        type: "execute",
        stmt: {
          sql: s.sql,
          args: (s.args || []).map(encodeHranaArg),
        },
      })),
      { type: "close" },
    ],
  });

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: payload,
      cache: "no-store",
    });

    if (res.status === 429 || res.status === 503) {
      if (attempt < maxAttempts) {
        const baseWait = 350 * Math.pow(2, attempt - 1);
        const jitter = Math.floor(Math.random() * 250);
        await new Promise((r) => setTimeout(r, baseWait + jitter));
        continue;
      }
    }

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Turso HTTP error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      results: Array<{
        type: "ok" | "error";
        error?: { message: string };
        response?: { type: string; result?: HranaResult };
      }>;
    };

    const parsed: QueryResult[] = [];
    for (let i = 0; i < statements.length; i++) {
      const item = data.results[i];
      if (!item || item.type === "error") {
        throw new Error(
          item?.error?.message || `Turso SQL execution failed at statement ${i}`
        );
      }
      const result = item.response?.result;
      if (!result) {
        parsed.push({ rows: [], lastInsertRowid: 0 });
        continue;
      }
      const rows = result.rows.map((row) => {
        const obj: Record<string, string | number | null> = {};
        result.cols.forEach((col, cIdx) => {
          obj[col.name] = decodeHranaValue(row[cIdx]);
        });
        return obj;
      });
      parsed.push({
        rows,
        lastInsertRowid: result.last_insert_rowid
          ? Number(result.last_insert_rowid)
          : 0,
      });
    }

    return parsed;
  }

  throw new Error("Turso pipeline exhausted retries");
}

async function tursoExecute(
  sql: string,
  args: SqlArg[] = []
): Promise<QueryResult> {
  const [first] = await tursoPipeline([{ sql, args }]);
  return first ?? { rows: [], lastInsertRowid: 0 };
}

function getLocalDbPath(): string {
  const baseDir =
    process.env.VERCEL === "1"
      ? path.join(os.tmpdir(), "webqa-data")
      : path.join(process.cwd(), "data");
  fs.mkdirSync(baseDir, { recursive: true });
  return path.join(baseDir, "local-db.json");
}

function getStarterTargets(): CreateTargetInput[] {
  return [];
}

export function inferCategoryFromUrl(
  rawUrl: string,
  explicit?: string | null
): TargetCategory {
  const valid: TargetCategory[] = [
    "homepage",
    "landing",
    "thank_you",
    "contact",
    "payment",
    "blog",
    "custom",
  ];
  if (explicit && valid.includes(explicit as TargetCategory)) {
    return explicit as TargetCategory;
  }
  const lower = rawUrl.toLowerCase();
  if (lower.includes("thank-you") || lower.includes("thankyou")) {
    return "thank_you";
  }
  if (lower.includes("contact")) return "contact";
  if (
    lower.includes("pay") ||
    lower.includes("checkout") ||
    lower.includes("razorpay") ||
    lower.includes("stripe")
  ) {
    return "payment";
  }
  if (lower.includes("/blog") || lower.includes("/article")) return "blog";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname === "/" || parsed.pathname === "") return "homepage";
  } catch {
    // ignore URL parse error
  }
  return "landing";
}

function normalizeTarget(raw: Partial<CrawlTarget>): CrawlTarget {
  const url = String(raw.url || "");
  return {
    id: Number(raw.id),
    name: String(raw.name || ""),
    url,
    category: inferCategoryFromUrl(url, raw.category),
    expected_statuses: String(raw.expected_statuses || "200,201"),
    check_buttons:
      raw.check_buttons !== undefined ? Number(raw.check_buttons) : 1,
    check_same_button_link:
      raw.check_same_button_link !== undefined
        ? Number(raw.check_same_button_link)
        : 1,
    expected_button_link: raw.expected_button_link
      ? String(raw.expected_button_link)
      : null,
    button_selector: raw.button_selector ? String(raw.button_selector) : null,
    check_timers: raw.check_timers !== undefined ? Number(raw.check_timers) : 1,
    timer_selector: raw.timer_selector ? String(raw.timer_selector) : null,
    check_payment_links:
      raw.check_payment_links !== undefined
        ? Number(raw.check_payment_links)
        : 1,
    payment_selector: raw.payment_selector
      ? String(raw.payment_selector)
      : null,
    required_text: raw.required_text ? String(raw.required_text) : null,
    enabled: raw.enabled !== undefined ? Number(raw.enabled) : 1,
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeButtonAudit(raw?: Partial<ButtonAudit>): ButtonAudit {
  return {
    total: raw?.total ?? 0,
    visible: raw?.visible ?? 0,
    disabled: raw?.disabled ?? 0,
    emptyLabel: raw?.emptyLabel ?? 0,
    brokenHrefCount: raw?.brokenHrefCount ?? 0,
    sameLinkStatus: raw?.sameLinkStatus ?? "skipped",
    matchedLink: raw?.matchedLink ?? null,
    mismatchedButtons: Array.isArray(raw?.mismatchedButtons)
      ? raw.mismatchedButtons
      : [],
    paymentSameLinkStatus: raw?.paymentSameLinkStatus ?? "none",
    paymentMatchedLink: raw?.paymentMatchedLink ?? null,
    paymentMismatchedButtons: Array.isArray(raw?.paymentMismatchedButtons)
      ? raw.paymentMismatchedButtons
      : [],
    paymentButtonsFound: Array.isArray(raw?.paymentButtonsFound)
      ? raw.paymentButtonsFound
      : [],
    buttonsFound: Array.isArray(raw?.buttonsFound) ? raw.buttonsFound : [],
    issues: Array.isArray(raw?.issues) ? raw.issues : [],
  };
}

function normalizeMetaAudit(raw?: Partial<PageMetaAudit>): PageMetaAudit {
  return {
    title: raw?.title ?? null,
    hasDescription: Boolean(raw?.hasDescription),
    hasNoindex: Boolean(raw?.hasNoindex),
    redirected: Boolean(raw?.redirected),
    isHttps: raw?.isHttps ?? true,
    emptyImageSrcCount: raw?.emptyImageSrcCount ?? 0,
    requiredTextMatched:
      raw?.requiredTextMatched !== undefined ? raw.requiredTextMatched : null,
    canonicalUrl: raw?.canonicalUrl ?? null,
    h1Count: raw?.h1Count ?? 0,
    h1Texts: Array.isArray(raw?.h1Texts) ? raw.h1Texts : [],
    missingAltCount: raw?.missingAltCount ?? 0,
    robotsContent: raw?.robotsContent ?? null,
    hasOgTags: raw?.hasOgTags ?? false,
    hasTwitterTags: raw?.hasTwitterTags ?? false,
    brokenInternalLinks: Array.isArray(raw?.brokenInternalLinks)
      ? raw.brokenInternalLinks
      : [],
    brokenExternalLinks: Array.isArray(raw?.brokenExternalLinks)
      ? raw.brokenExternalLinks
      : [],
    seoScore: raw?.seoScore ?? 0,
    seoIssues: Array.isArray(raw?.seoIssues) ? raw.seoIssues : [],
    codeAnalysis: raw?.codeAnalysis,
  };
}

function normalizePerformanceAudit(
  raw?: Partial<PerformanceAudit>
): PerformanceAudit {
  return {
    domContentLoadedMs: raw?.domContentLoadedMs ?? null,
    loadEventMs: raw?.loadEventMs ?? null,
    fcpMs: raw?.fcpMs ?? null,
    lcpMs: raw?.lcpMs ?? null,
    clsScore: raw?.clsScore ?? null,
    slowRequests: Array.isArray(raw?.slowRequests) ? raw.slowRequests : [],
  };
}

function mapRunRow(r: Record<string, string | number | null>): CrawlRunRecord {
  return {
    id: Number(r.id),
    trigger_source: String(r.trigger_source),
    status: String(r.status) as CrawlRunRecord["status"],
    total_targets: Number(r.total_targets),
    passed_count: Number(r.passed_count),
    failed_count: Number(r.failed_count),
    started_at: String(r.started_at),
    finished_at: r.finished_at ? String(r.finished_at) : null,
  };
}

function mapResultRow(
  r: Record<string, string | number | null>
): CrawlResultRecord {
  return {
    id: Number(r.id),
    run_id: Number(r.run_id),
    target_id: Number(r.target_id),
    target_name: String(r.target_name),
    url: String(r.url),
    page_loaded: r.page_loaded !== undefined ? Number(r.page_loaded) === 1 : true,
    status_code: r.status_code !== null ? Number(r.status_code) : null,
    expected_ok: Number(r.expected_ok) === 1,
    overall_status: String(
      r.overall_status
    ) as CrawlResultRecord["overall_status"],
    response_time_ms: Number(r.response_time_ms),
    final_url: r.final_url ? String(r.final_url) : null,
    console_errors: safeJsonParse<string[]>(r.console_errors_json, []),
    failed_requests: safeJsonParse<Array<{ url: string; status: number }>>(
      r.failed_requests_json,
      []
    ),
    buttons: normalizeButtonAudit(
      safeJsonParse<Partial<ButtonAudit>>(r.buttons_json, {})
    ),
    timer: safeJsonParse<TimerAudit>(r.timer_json, {
      status: "skipped",
      selectorUsed: null,
      initialText: null,
      afterText: null,
      message: "Skipped",
    }),
    payment_links: safeJsonParse<PaymentLinkCheck[]>(r.payment_links_json, []),
    meta: normalizeMetaAudit(
      safeJsonParse<Partial<PageMetaAudit>>(r.meta_json, {})
    ),
    performance: normalizePerformanceAudit(
      safeJsonParse<Partial<PerformanceAudit>>(r.performance_json, {})
    ),
    error_messages: safeJsonParse<string[]>(r.error_messages_json, []),
    checked_at: String(r.checked_at),
  };
}

function readLocalStore(): LocalStore {
  const dbPath = getLocalDbPath();
  if (!fs.existsSync(dbPath)) {
    const now = new Date().toISOString();
    const starters = getStarterTargets();
    const seededTargets: CrawlTarget[] = starters.map((s, idx) =>
      normalizeTarget({
        id: idx + 1,
        name: s.name,
        url: s.url,
        expected_statuses: s.expected_statuses || "200,201",
        check_buttons: s.check_buttons === false ? 0 : 1,
        check_same_button_link: s.check_same_button_link === false ? 0 : 1,
        expected_button_link: s.expected_button_link || null,
        button_selector: s.button_selector || null,
        check_timers: s.check_timers === false ? 0 : 1,
        timer_selector: s.timer_selector || null,
        check_payment_links: s.check_payment_links === false ? 0 : 1,
        payment_selector: s.payment_selector || null,
        required_text: s.required_text || null,
        enabled: 1,
        created_at: now,
      })
    );

    const initial: LocalStore = {
      nextTargetId: seededTargets.length + 1,
      nextRunId: 1,
      nextResultId: 1,
      nextListId: 1,
      alertEmail: process.env.ALERT_EMAIL_TO?.trim() || "",
      perfThresholdMs: MIN_PERF_THRESHOLD_MS,
      requestTimeoutMs: 10000,
      targets: seededTargets,
      runs: [],
      results: [],
      savedLists: [],
    };
    writeLocalStore(initial);
    return initial;
  }

  const parsed = JSON.parse(fs.readFileSync(dbPath, "utf8")) as LocalStore;
  const cleanedTargets = (parsed.targets || [])
    .map(normalizeTarget)
    .filter(
      (t) =>
        !t.url.includes("/test-lab/") && !t.url.includes("/api/test-lab/")
    );
  const dedupedMap = new Map<string, CrawlTarget>();
  for (const t of cleanedTargets) {
    dedupedMap.set(normalizeUrlKey(t.url), t);
  }
  const dedupedTargets = Array.from(dedupedMap.values());

  return {
    ...parsed,
    nextListId: parsed.nextListId ?? 1,
    perfThresholdMs: normalizePerfThresholdMs(parsed.perfThresholdMs),
    requestTimeoutMs: parsed.requestTimeoutMs ?? 10000,
    savedLists: parsed.savedLists ?? [],
    targets: dedupedTargets,
    results: (parsed.results || []).map((r) => ({
      ...r,
      page_loaded: r.page_loaded ?? Boolean(r.expected_ok),
      buttons: normalizeButtonAudit(r.buttons),
      meta: normalizeMetaAudit(r.meta),
      performance: normalizePerformanceAudit(r.performance),
    })),
  };
}

function writeLocalStore(store: LocalStore): void {
  const dbPath = getLocalDbPath();
  fs.writeFileSync(dbPath, JSON.stringify(store, null, 2), "utf8");
}

export async function ensureSchema(): Promise<void> {
  if (getDbMode() === "local_json") {
    readLocalStore();
    return;
  }

  if (tursoSchemaReady) return;
  if (tursoSchemaPromise) return tursoSchemaPromise;

  tursoSchemaPromise = (async () => {
    const results = await tursoPipeline([
      {
        sql: `
          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          )
        `,
      },
      {
        sql: `
          CREATE TABLE IF NOT EXISTS targets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            url TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'custom',
            expected_statuses TEXT NOT NULL DEFAULT '200,201',
            check_buttons INTEGER NOT NULL DEFAULT 1,
            check_same_button_link INTEGER NOT NULL DEFAULT 1,
            expected_button_link TEXT,
            button_selector TEXT,
            check_timers INTEGER NOT NULL DEFAULT 1,
            timer_selector TEXT,
            check_payment_links INTEGER NOT NULL DEFAULT 1,
            payment_selector TEXT,
            required_text TEXT,
            enabled INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `,
      },
      {
        sql: `
          CREATE TABLE IF NOT EXISTS saved_lists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT,
            links_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `,
      },
      {
        sql: `
          CREATE TABLE IF NOT EXISTS crawl_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            trigger_source TEXT NOT NULL,
            status TEXT NOT NULL,
            total_targets INTEGER NOT NULL DEFAULT 0,
            passed_count INTEGER NOT NULL DEFAULT 0,
            failed_count INTEGER NOT NULL DEFAULT 0,
            started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            finished_at TEXT
          )
        `,
      },
      {
        sql: `
          CREATE TABLE IF NOT EXISTS crawl_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            target_id INTEGER NOT NULL,
            target_name TEXT NOT NULL,
            url TEXT NOT NULL,
            page_loaded INTEGER NOT NULL DEFAULT 1,
            status_code INTEGER,
            expected_ok INTEGER NOT NULL DEFAULT 0,
            overall_status TEXT NOT NULL,
            response_time_ms INTEGER NOT NULL DEFAULT 0,
            final_url TEXT,
            console_errors_json TEXT NOT NULL DEFAULT '[]',
            failed_requests_json TEXT NOT NULL DEFAULT '[]',
            buttons_json TEXT NOT NULL DEFAULT '{}',
            timer_json TEXT NOT NULL DEFAULT '{}',
            payment_links_json TEXT NOT NULL DEFAULT '[]',
            meta_json TEXT NOT NULL DEFAULT '{}',
            performance_json TEXT NOT NULL DEFAULT '{}',
            error_messages_json TEXT NOT NULL DEFAULT '[]',
            checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `,
      },
      {
        sql: `DELETE FROM targets WHERE url LIKE '%/test-lab/%' OR url LIKE '%/api/test-lab/%'`,
      },
      {
        sql: `DELETE FROM targets WHERE id NOT IN (SELECT MAX(id) FROM targets GROUP BY LOWER(RTRIM(url, '/')))`,
      },
      {
        sql: `SELECT COUNT(*) AS cnt FROM targets`,
      },
    ]);

    // Safe forward migrations for existing Turso databases
    for (const stmt of [
      `ALTER TABLE targets ADD COLUMN required_text TEXT`,
      `ALTER TABLE targets ADD COLUMN category TEXT NOT NULL DEFAULT 'custom'`,
      `ALTER TABLE crawl_results ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'`,
      `ALTER TABLE crawl_results ADD COLUMN performance_json TEXT NOT NULL DEFAULT '{}'`,
    ]) {
      try {
        await tursoExecute(stmt);
      } catch {
        // Column already exists
      }
    }

    const count = Number(results[7]?.rows[0]?.cnt ?? 0);
    if (count === 0) {
      const starters = getStarterTargets();
      await tursoPipeline(
        starters.map((input) => ({
          sql: `
            INSERT INTO targets (
              name, url, expected_statuses,
              check_buttons, check_same_button_link, expected_button_link, button_selector,
              check_timers, timer_selector,
              check_payment_links, payment_selector, required_text
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
          args: [
            input.name.trim(),
            input.url.trim(),
            (input.expected_statuses || "200,201").trim(),
            input.check_buttons === false ? 0 : 1,
            input.check_same_button_link === false ? 0 : 1,
            input.expected_button_link?.trim() || null,
            input.button_selector?.trim() || null,
            input.check_timers === false ? 0 : 1,
            input.timer_selector?.trim() || null,
            input.check_payment_links === false ? 0 : 1,
            input.payment_selector?.trim() || null,
            input.required_text?.trim() || null,
          ],
        }))
      );
    }

    tursoSchemaReady = true;
  })();

  try {
    await tursoSchemaPromise;
  } finally {
    if (!tursoSchemaReady) {
      tursoSchemaPromise = null;
    }
  }
}

export async function getDashboardSnapshot(): Promise<{
  targets: CrawlTarget[];
  runs: CrawlRunRecord[];
  activeRun: CrawlRunRecord | null;
  results: CrawlResultRecord[];
  recentResults: CrawlResultRecord[];
  savedLists: SavedLinkList[];
  alertEmail: string;
  perfThresholdMs: number;
  requestTimeoutMs: number;
}> {
  await ensureSchema();

  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const targets = [...store.targets].sort((a, b) => b.id - a.id);
    const runs = [...store.runs].sort((a, b) => b.id - a.id).slice(0, 50);
    const activeRun = runs[0] ?? null;
    const results = activeRun
      ? store.results.filter((res) => res.run_id === activeRun.id)
      : [];
    const recentResults = [...store.results]
      .sort((a, b) => b.id - a.id)
      .slice(0, 250);
    const savedLists = [...(store.savedLists || [])].sort(
      (a, b) => b.id - a.id
    );
    const alertEmail =
      store.alertEmail || process.env.ALERT_EMAIL_TO?.trim() || "";
    const perfThresholdMs = normalizePerfThresholdMs(store.perfThresholdMs);
    const requestTimeoutMs = store.requestTimeoutMs ?? 10000;
    return {
      targets,
      runs,
      activeRun,
      results,
      recentResults,
      savedLists,
      alertEmail,
      perfThresholdMs,
      requestTimeoutMs,
    };
  }

  const [targetsRes, runsRes, settingsRes, listsRes, recentResultsRes] =
    await tursoPipeline([
      { sql: `SELECT * FROM targets ORDER BY id DESC` },
      { sql: `SELECT * FROM crawl_runs ORDER BY id DESC LIMIT 50` },
      { sql: `SELECT key, value FROM settings` },
      { sql: `SELECT * FROM saved_lists ORDER BY id DESC` },
      { sql: `SELECT * FROM crawl_results ORDER BY id DESC LIMIT 250` },
    ]);

  const targets = targetsRes.rows.map((r) =>
    normalizeTarget(r as unknown as Partial<CrawlTarget>)
  );
  const runs = runsRes.rows.map(mapRunRow);
  const activeRun = runs[0] ?? null;

  const settingsMap = new Map<string, string>();
  for (const row of settingsRes.rows) {
    if (row.key) settingsMap.set(String(row.key), String(row.value ?? ""));
  }
  const dbEmail = settingsMap.get("alert_email") || "";
  const alertEmail = dbEmail || process.env.ALERT_EMAIL_TO?.trim() || "";
  const perfThresholdMs = normalizePerfThresholdMs(
    settingsMap.get("perf_threshold_ms")
  );
  const rawTimeout = Number(settingsMap.get("request_timeout_ms") || "10000");
  const requestTimeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout >= 2000 ? rawTimeout : 10000;

  const savedLists: SavedLinkList[] = listsRes.rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    description: r.description ? String(r.description) : null,
    links_json: safeJsonParse<CreateTargetInput[]>(r.links_json, []),
    created_at: String(r.created_at),
  }));

  const recentResults = recentResultsRes.rows.map(mapResultRow);
  const results = activeRun
    ? recentResults
        .filter((res) => res.run_id === activeRun.id)
        .sort((a, b) => a.id - b.id)
    : [];

  return {
    targets,
    runs,
    activeRun,
    results,
    recentResults,
    savedLists,
    alertEmail,
    perfThresholdMs,
    requestTimeoutMs,
  };
}

export async function listSavedLists(): Promise<SavedLinkList[]> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return [...(store.savedLists || [])].sort((a, b) => b.id - a.id);
  }
  const res = await tursoExecute(`SELECT * FROM saved_lists ORDER BY id DESC`);
  return res.rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    description: r.description ? String(r.description) : null,
    links_json: safeJsonParse<CreateTargetInput[]>(r.links_json, []),
    created_at: String(r.created_at),
  }));
}

export async function createSavedList(params: {
  name: string;
  description?: string;
  links: CreateTargetInput[];
}): Promise<number> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const id = store.nextListId || 1;
    store.nextListId = id + 1;
    store.savedLists = store.savedLists || [];
    store.savedLists.push({
      id,
      name: params.name.trim(),
      description: params.description?.trim() || null,
      links_json: params.links,
      created_at: new Date().toISOString(),
    });
    writeLocalStore(store);
    return id;
  }

  const res = await tursoExecute(
    `INSERT INTO saved_lists (name, description, links_json) VALUES (?, ?, ?)`,
    [
      params.name.trim(),
      params.description?.trim() || null,
      JSON.stringify(params.links),
    ]
  );
  return res.lastInsertRowid;
}

export async function deleteSavedList(id: number): Promise<void> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.savedLists = (store.savedLists || []).filter((l) => l.id !== id);
    writeLocalStore(store);
    return;
  }
  await tursoExecute(`DELETE FROM saved_lists WHERE id = ?`, [id]);
}

export async function getAlertEmail(): Promise<string> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return store.alertEmail || process.env.ALERT_EMAIL_TO?.trim() || "";
  }
  const res = await tursoExecute(
    `SELECT value FROM settings WHERE key = 'alert_email' LIMIT 1`
  );
  const dbVal = res.rows[0]?.value ? String(res.rows[0].value) : "";
  return dbVal || process.env.ALERT_EMAIL_TO?.trim() || "";
}

export async function setAlertEmail(email: string): Promise<void> {
  await ensureSchema();
  const clean = email.trim();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.alertEmail = clean;
    writeLocalStore(store);
    return;
  }
  await tursoExecute(
    `INSERT INTO settings (key, value) VALUES ('alert_email', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [clean]
  );
}

export async function getPerfThresholdMs(): Promise<number> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return normalizePerfThresholdMs(store.perfThresholdMs);
  }
  const res = await tursoExecute(
    `SELECT value FROM settings WHERE key = 'perf_threshold_ms' LIMIT 1`
  );
  return normalizePerfThresholdMs(res.rows[0]?.value);
}

export async function setPerfThresholdMs(ms: number): Promise<void> {
  await ensureSchema();
  const clamped = normalizePerfThresholdMs(ms);
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.perfThresholdMs = clamped;
    writeLocalStore(store);
    return;
  }
  await tursoExecute(
    `INSERT INTO settings (key, value) VALUES ('perf_threshold_ms', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [String(clamped)]
  );
}

export async function getRequestTimeoutMs(): Promise<number> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return store.requestTimeoutMs ?? 10000;
  }
  const res = await tursoExecute(
    `SELECT value FROM settings WHERE key = 'request_timeout_ms' LIMIT 1`
  );
  const raw = Number(res.rows[0]?.value || "10000");
  return Number.isFinite(raw) && raw >= 2000 ? raw : 10000;
}

export async function setRequestTimeoutMs(ms: number): Promise<void> {
  await ensureSchema();
  const clamped = Math.max(2000, Math.min(30000, Math.round(ms)));
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.requestTimeoutMs = clamped;
    writeLocalStore(store);
    return;
  }
  await tursoExecute(
    `INSERT INTO settings (key, value) VALUES ('request_timeout_ms', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [String(clamped)]
  );
}

export async function listTargets(onlyEnabled = false): Promise<CrawlTarget[]> {
  await ensureSchema();

  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return onlyEnabled
      ? store.targets.filter((t) => t.enabled === 1)
      : [...store.targets].sort((a, b) => b.id - a.id);
  }

  const sql = onlyEnabled
    ? `SELECT * FROM targets WHERE enabled = 1 ORDER BY id ASC`
    : `SELECT * FROM targets ORDER BY id DESC`;
  const res = await tursoExecute(sql);
  return res.rows.map((r) =>
    normalizeTarget(r as unknown as Partial<CrawlTarget>)
  );
}

export async function getTargetById(id: number): Promise<CrawlTarget | null> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return store.targets.find((t) => t.id === id) ?? null;
  }
  const res = await tursoExecute(`SELECT * FROM targets WHERE id = ? LIMIT 1`, [
    id,
  ]);
  const row = res.rows[0];
  return row ? normalizeTarget(row as unknown as Partial<CrawlTarget>) : null;
}

const AUTOMATION_LIST_NAME = "Automation Links (Always Saved)";

function normalizeUrlKey(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    const cleanPath =
      parsed.pathname.length > 1
        ? parsed.pathname.replace(/\/+$/, "")
        : parsed.pathname;
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${cleanPath}${parsed.search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

function toTargetInputSnapshot(
  item: CrawlTarget | CreateTargetInput
): CreateTargetInput {
  const isRecord = "check_buttons" in item && typeof item.check_buttons === "number";
  if (isRecord) {
    const t = item as CrawlTarget;
    return {
      name: t.name,
      url: t.url,
      category: t.category,
      expected_statuses: t.expected_statuses,
      check_buttons: t.check_buttons === 1,
      check_same_button_link: t.check_same_button_link === 1,
      expected_button_link: t.expected_button_link || undefined,
      button_selector: t.button_selector || undefined,
      check_timers: t.check_timers === 1,
      timer_selector: t.timer_selector || undefined,
      check_payment_links: t.check_payment_links === 1,
      payment_selector: t.payment_selector || undefined,
      required_text: t.required_text || undefined,
    };
  }
  const c = item as CreateTargetInput;
  return {
    name: c.name.trim(),
    url: c.url.trim(),
    category: inferCategoryFromUrl(c.url, c.category),
    expected_statuses: (c.expected_statuses || "200,201").trim(),
    check_buttons: c.check_buttons !== false,
    check_same_button_link: c.check_same_button_link !== false,
    expected_button_link: c.expected_button_link?.trim() || undefined,
    button_selector: c.button_selector?.trim() || undefined,
    check_timers: c.check_timers !== false,
    timer_selector: c.timer_selector?.trim() || undefined,
    check_payment_links: c.check_payment_links !== false,
    payment_selector: c.payment_selector?.trim() || undefined,
    required_text: c.required_text?.trim() || undefined,
  };
}

function mergeAutomationArchiveLinks(
  existing: CreateTargetInput[],
  additions: CreateTargetInput[]
): CreateTargetInput[] {
  const byKey = new Map<string, CreateTargetInput>();
  for (const item of existing) {
    if (!item?.url) continue;
    byKey.set(normalizeUrlKey(item.url), toTargetInputSnapshot(item));
  }
  for (const item of additions) {
    if (!item?.url) continue;
    byKey.set(normalizeUrlKey(item.url), toTargetInputSnapshot(item));
  }
  return Array.from(byKey.values());
}

export async function createTarget(input: CreateTargetInput): Promise<number> {
  const [id] = await createTargetsBulk([input]);
  return id;
}

export async function createTargetsBulk(
  inputs: CreateTargetInput[]
): Promise<number[]> {
  if (inputs.length === 0) return [];
  await ensureSchema();

  // Deduplicate incoming batch by normalized URL while preserving order
  const uniqueMap = new Map<string, CreateTargetInput>();
  for (const item of inputs) {
    uniqueMap.set(normalizeUrlKey(item.url), item);
  }
  const uniqueInputs = Array.from(uniqueMap.values());

  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const existingByUrl = new Map<string, number>();
    store.targets.forEach((t, idx) => {
      existingByUrl.set(normalizeUrlKey(t.url), idx);
    });

    const ids: number[] = [];
    for (const input of uniqueInputs) {
      const key = normalizeUrlKey(input.url);
      const existingIdx = existingByUrl.get(key);
      const category = inferCategoryFromUrl(input.url, input.category);
      if (existingIdx !== undefined) {
        const existing = store.targets[existingIdx];
        store.targets[existingIdx] = normalizeTarget({
          ...existing,
          name: input.name.trim(),
          url: input.url.trim(),
          category: input.category ? category : existing.category,
          expected_statuses: (input.expected_statuses || "200,201").trim(),
          check_buttons: input.check_buttons === false ? 0 : 1,
          check_same_button_link:
            input.check_same_button_link === false ? 0 : 1,
          expected_button_link: input.expected_button_link?.trim() || null,
          button_selector: input.button_selector?.trim() || null,
          check_timers: input.check_timers === false ? 0 : 1,
          timer_selector: input.timer_selector?.trim() || null,
          check_payment_links: input.check_payment_links === false ? 0 : 1,
          payment_selector: input.payment_selector?.trim() || null,
          required_text: input.required_text?.trim() || null,
          enabled: 1,
        });
        ids.push(existing.id);
      } else {
        const id = store.nextTargetId++;
        store.targets.push(
          normalizeTarget({
            id,
            name: input.name.trim(),
            url: input.url.trim(),
            category,
            expected_statuses: (input.expected_statuses || "200,201").trim(),
            check_buttons: input.check_buttons === false ? 0 : 1,
            check_same_button_link:
              input.check_same_button_link === false ? 0 : 1,
            expected_button_link: input.expected_button_link?.trim() || null,
            button_selector: input.button_selector?.trim() || null,
            check_timers: input.check_timers === false ? 0 : 1,
            timer_selector: input.timer_selector?.trim() || null,
            check_payment_links: input.check_payment_links === false ? 0 : 1,
            payment_selector: input.payment_selector?.trim() || null,
            required_text: input.required_text?.trim() || null,
            enabled: 1,
            created_at: new Date().toISOString(),
          })
        );
        existingByUrl.set(key, store.targets.length - 1);
        ids.push(id);
      }
    }

    // Automatically preserve all added links in permanent Automation Archive list
    store.savedLists = store.savedLists || [];
    const archiveIdx = store.savedLists.findIndex(
      (l) => l.name === AUTOMATION_LIST_NAME
    );
    const mergedArchive = mergeAutomationArchiveLinks(
      [
        ...(archiveIdx >= 0 ? store.savedLists[archiveIdx].links_json : []),
        ...store.targets.map(toTargetInputSnapshot),
      ],
      uniqueInputs
    );
    if (archiveIdx >= 0) {
      store.savedLists[archiveIdx] = {
        ...store.savedLists[archiveIdx],
        description: `${mergedArchive.length} permanently saved automation link(s)`,
        links_json: mergedArchive,
      };
    } else {
      const listId = store.nextListId || 1;
      store.nextListId = listId + 1;
      store.savedLists.push({
        id: listId,
        name: AUTOMATION_LIST_NAME,
        description: `${mergedArchive.length} permanently saved automation link(s)`,
        links_json: mergedArchive,
        created_at: new Date().toISOString(),
      });
    }

    writeLocalStore(store);
    return ids;
  }

  const [targetsRes, archiveRes] = await tursoPipeline([
    { sql: `SELECT * FROM targets` },
    {
      sql: `SELECT * FROM saved_lists WHERE name = ? ORDER BY id DESC LIMIT 1`,
      args: [AUTOMATION_LIST_NAME],
    },
  ]);

  const existingTargets = targetsRes.rows.map((r) =>
    normalizeTarget(r as unknown as Partial<CrawlTarget>)
  );
  const existingByUrl = new Map<string, CrawlTarget>();
  for (const t of existingTargets) {
    existingByUrl.set(normalizeUrlKey(t.url), t);
  }

  const statements: SqlStatement[] = [];
  const existingIdsByStatementIdx = new Map<number, number>();
  const targetStatementCount = uniqueInputs.length;

  uniqueInputs.forEach((input, idx) => {
    const existing = existingByUrl.get(normalizeUrlKey(input.url));
    const category = inferCategoryFromUrl(
      input.url,
      input.category || existing?.category
    );
    if (existing) {
      existingIdsByStatementIdx.set(idx, existing.id);
      statements.push({
        sql: `
          UPDATE targets SET
            name = ?, url = ?, category = ?, expected_statuses = ?,
            check_buttons = ?, check_same_button_link = ?,
            expected_button_link = ?, button_selector = ?,
            check_timers = ?, timer_selector = ?,
            check_payment_links = ?, payment_selector = ?,
            required_text = ?, enabled = 1
          WHERE id = ?
        `,
        args: [
          input.name.trim(),
          input.url.trim(),
          category,
          (input.expected_statuses || "200,201").trim(),
          input.check_buttons === false ? 0 : 1,
          input.check_same_button_link === false ? 0 : 1,
          input.expected_button_link?.trim() || null,
          input.button_selector?.trim() || null,
          input.check_timers === false ? 0 : 1,
          input.timer_selector?.trim() || null,
          input.check_payment_links === false ? 0 : 1,
          input.payment_selector?.trim() || null,
          input.required_text?.trim() || null,
          existing.id,
        ],
      });
    } else {
      statements.push({
        sql: `
          INSERT INTO targets (
            name, url, category, expected_statuses,
            check_buttons, check_same_button_link, expected_button_link, button_selector,
            check_timers, timer_selector,
            check_payment_links, payment_selector, required_text, enabled
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `,
        args: [
          input.name.trim(),
          input.url.trim(),
          category,
          (input.expected_statuses || "200,201").trim(),
          input.check_buttons === false ? 0 : 1,
          input.check_same_button_link === false ? 0 : 1,
          input.expected_button_link?.trim() || null,
          input.button_selector?.trim() || null,
          input.check_timers === false ? 0 : 1,
          input.timer_selector?.trim() || null,
          input.check_payment_links === false ? 0 : 1,
          input.payment_selector?.trim() || null,
          input.required_text?.trim() || null,
        ],
      });
    }
  });

  const archiveRow = archiveRes.rows[0];
  const prevArchiveLinks = archiveRow
    ? safeJsonParse<CreateTargetInput[]>(archiveRow.links_json, [])
    : [];
  const mergedArchive = mergeAutomationArchiveLinks(
    [...prevArchiveLinks, ...existingTargets.map(toTargetInputSnapshot)],
    uniqueInputs
  );

  if (archiveRow) {
    statements.push({
      sql: `UPDATE saved_lists SET description = ?, links_json = ? WHERE id = ?`,
      args: [
        `${mergedArchive.length} permanently saved automation link(s)`,
        JSON.stringify(mergedArchive),
        Number(archiveRow.id),
      ],
    });
  } else {
    statements.push({
      sql: `INSERT INTO saved_lists (name, description, links_json) VALUES (?, ?, ?)`,
      args: [
        AUTOMATION_LIST_NAME,
        `${mergedArchive.length} permanently saved automation link(s)`,
        JSON.stringify(mergedArchive),
      ],
    });
  }

  const results = await tursoPipeline(statements);
  const ids: number[] = [];
  for (let i = 0; i < targetStatementCount; i++) {
    ids.push(
      existingIdsByStatementIdx.get(i) ?? results[i]?.lastInsertRowid ?? 0
    );
  }
  return ids;
}

export async function getTargetsByIds(ids: number[]): Promise<CrawlTarget[]> {
  if (ids.length === 0) return [];
  const all = await listTargets(false);
  const idSet = new Set(ids);
  return all.filter((t) => idSet.has(t.id));
}

export async function bulkUpdateTargets(params: {
  ids: number[];
  action: "pause" | "resume" | "delete" | "assign_category";
  category?: TargetCategory;
}): Promise<void> {
  const cleanIds = params.ids.filter((id) => Number.isInteger(id) && id > 0);
  if (cleanIds.length === 0) return;
  await ensureSchema();
  const idSet = new Set(cleanIds);

  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    if (params.action === "delete") {
      store.targets = store.targets.filter((t) => !idSet.has(t.id));
    } else if (params.action === "pause" || params.action === "resume") {
      const enabled = params.action === "resume" ? 1 : 0;
      store.targets = store.targets.map((t) =>
        idSet.has(t.id) ? { ...t, enabled } : t
      );
    } else if (params.action === "assign_category" && params.category) {
      store.targets = store.targets.map((t) =>
        idSet.has(t.id) ? { ...t, category: params.category! } : t
      );
    }
    writeLocalStore(store);
    return;
  }

  const placeholders = cleanIds.map(() => "?").join(", ");
  if (params.action === "delete") {
    await tursoExecute(
      `DELETE FROM targets WHERE id IN (${placeholders})`,
      cleanIds
    );
  } else if (params.action === "pause" || params.action === "resume") {
    const enabled = params.action === "resume" ? 1 : 0;
    await tursoExecute(
      `UPDATE targets SET enabled = ? WHERE id IN (${placeholders})`,
      [enabled, ...cleanIds]
    );
  } else if (params.action === "assign_category" && params.category) {
    await tursoExecute(
      `UPDATE targets SET category = ? WHERE id IN (${placeholders})`,
      [params.category, ...cleanIds]
    );
  }
}

export async function updateTarget(
  id: number,
  updates: Partial<CreateTargetInput> & { enabled?: boolean }
): Promise<void> {
  await ensureSchema();

  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.targets = store.targets.map((t) => {
      if (t.id !== id) return t;
      return normalizeTarget({
        ...t,
        name: updates.name !== undefined ? updates.name : t.name,
        url: updates.url !== undefined ? updates.url : t.url,
        category: updates.category !== undefined ? updates.category : t.category,
        expected_statuses:
          updates.expected_statuses !== undefined
            ? updates.expected_statuses
            : t.expected_statuses,
        check_buttons:
          updates.check_buttons !== undefined
            ? updates.check_buttons
              ? 1
              : 0
            : t.check_buttons,
        check_same_button_link:
          updates.check_same_button_link !== undefined
            ? updates.check_same_button_link
              ? 1
              : 0
            : t.check_same_button_link,
        expected_button_link:
          updates.expected_button_link !== undefined
            ? updates.expected_button_link
            : t.expected_button_link,
        button_selector:
          updates.button_selector !== undefined
            ? updates.button_selector
            : t.button_selector,
        check_timers:
          updates.check_timers !== undefined
            ? updates.check_timers
              ? 1
              : 0
            : t.check_timers,
        timer_selector:
          updates.timer_selector !== undefined
            ? updates.timer_selector
            : t.timer_selector,
        check_payment_links:
          updates.check_payment_links !== undefined
            ? updates.check_payment_links
              ? 1
              : 0
            : t.check_payment_links,
        payment_selector:
          updates.payment_selector !== undefined
            ? updates.payment_selector
            : t.payment_selector,
        required_text:
          updates.required_text !== undefined
            ? updates.required_text
            : t.required_text,
        enabled:
          updates.enabled !== undefined
            ? updates.enabled
              ? 1
              : 0
            : t.enabled,
      });
    });
    writeLocalStore(store);
    return;
  }

  const existing = await getTargetById(id);
  if (!existing) return;

  await tursoExecute(
    `
      UPDATE targets SET
        name = ?, url = ?, category = ?, expected_statuses = ?,
        check_buttons = ?, check_same_button_link = ?,
        expected_button_link = ?, button_selector = ?,
        check_timers = ?, timer_selector = ?,
        check_payment_links = ?, payment_selector = ?,
        required_text = ?, enabled = ?
      WHERE id = ?
    `,
    [
      (updates.name ?? existing.name).trim(),
      (updates.url ?? existing.url).trim(),
      updates.category ?? existing.category,
      (updates.expected_statuses ?? existing.expected_statuses).trim(),
      updates.check_buttons !== undefined
        ? updates.check_buttons
          ? 1
          : 0
        : existing.check_buttons,
      updates.check_same_button_link !== undefined
        ? updates.check_same_button_link
          ? 1
          : 0
        : existing.check_same_button_link,
      updates.expected_button_link !== undefined
        ? updates.expected_button_link.trim() || null
        : existing.expected_button_link,
      updates.button_selector !== undefined
        ? updates.button_selector.trim() || null
        : existing.button_selector,
      updates.check_timers !== undefined
        ? updates.check_timers
          ? 1
          : 0
        : existing.check_timers,
      updates.timer_selector !== undefined
        ? updates.timer_selector.trim() || null
        : existing.timer_selector,
      updates.check_payment_links !== undefined
        ? updates.check_payment_links
          ? 1
          : 0
        : existing.check_payment_links,
      updates.payment_selector !== undefined
        ? updates.payment_selector.trim() || null
        : existing.payment_selector,
      updates.required_text !== undefined
        ? updates.required_text.trim() || null
        : existing.required_text,
      updates.enabled !== undefined
        ? updates.enabled
          ? 1
          : 0
        : existing.enabled,
      id,
    ]
  );
}

export async function toggleTarget(id: number, enabled: boolean): Promise<void> {
  await updateTarget(id, { enabled });
}

export async function deleteTarget(id: number): Promise<void> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.targets = store.targets.filter((t) => t.id !== id);
    writeLocalStore(store);
    return;
  }

  await tursoExecute(`DELETE FROM targets WHERE id = ?`, [id]);
}

export async function createCrawlRun(
  triggerSource: string,
  totalTargets: number
): Promise<number> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const id = store.nextRunId++;
    store.runs.push({
      id,
      trigger_source: triggerSource,
      status: "running",
      total_targets: totalTargets,
      passed_count: 0,
      failed_count: 0,
      started_at: new Date().toISOString(),
      finished_at: null,
    });
    writeLocalStore(store);
    return id;
  }

  const res = await tursoExecute(
    `INSERT INTO crawl_runs (trigger_source, status, total_targets) VALUES (?, 'running', ?)`,
    [triggerSource, totalTargets]
  );
  return res.lastInsertRowid;
}

export async function saveCrawlResultsBulk(
  results: Array<Omit<CrawlResultRecord, "id" | "checked_at">>
): Promise<void> {
  if (results.length === 0) return;
  await ensureSchema();

  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const now = new Date().toISOString();
    for (const result of results) {
      const id = store.nextResultId++;
      store.results.push({
        ...result,
        id,
        checked_at: now,
      });
    }
    writeLocalStore(store);
    return;
  }

  await tursoPipeline(
    results.map((result) => ({
      sql: `
        INSERT INTO crawl_results (
          run_id, target_id, target_name, url, page_loaded, status_code, expected_ok,
          overall_status, response_time_ms, final_url,
          console_errors_json, failed_requests_json, buttons_json,
          timer_json, payment_links_json, meta_json, performance_json, error_messages_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        result.run_id,
        result.target_id,
        result.target_name,
        result.url,
        result.page_loaded ? 1 : 0,
        result.status_code,
        result.expected_ok ? 1 : 0,
        result.overall_status,
        result.response_time_ms,
        result.final_url,
        JSON.stringify(result.console_errors),
        JSON.stringify(result.failed_requests),
        JSON.stringify(result.buttons),
        JSON.stringify(result.timer),
        JSON.stringify(result.payment_links),
        JSON.stringify(result.meta),
        JSON.stringify(result.performance),
        JSON.stringify(result.error_messages),
      ],
    }))
  );
}

export async function finishCrawlRun(
  runId: number,
  status: "completed" | "failed",
  passedCount: number,
  failedCount: number
): Promise<void> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.runs = store.runs.map((r) =>
      r.id === runId
        ? {
            ...r,
            status,
            passed_count: passedCount,
            failed_count: failedCount,
            finished_at: new Date().toISOString(),
          }
        : r
    );
    writeLocalStore(store);
    return;
  }

  await tursoExecute(
    `
      UPDATE crawl_runs
      SET status = ?, passed_count = ?, failed_count = ?, finished_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [status, passedCount, failedCount, runId]
  );
}

export async function listRecentRuns(limit = 15): Promise<CrawlRunRecord[]> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return [...store.runs].sort((a, b) => b.id - a.id).slice(0, limit);
  }

  const res = await tursoExecute(
    `SELECT * FROM crawl_runs ORDER BY id DESC LIMIT ?`,
    [limit]
  );
  return res.rows.map(mapRunRow);
}

export async function listRecentResults(limit = 250): Promise<CrawlResultRecord[]> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    return [...store.results].sort((a, b) => b.id - a.id).slice(0, limit);
  }
  const res = await tursoExecute(
    `SELECT * FROM crawl_results ORDER BY id DESC LIMIT ?`,
    [limit]
  );
  return res.rows.map(mapResultRow);
}

export async function getRunWithResults(runId?: number): Promise<{
  run: CrawlRunRecord | null;
  results: CrawlResultRecord[];
}> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const sorted = [...store.runs].sort((a, b) => b.id - a.id);
    const run = runId
      ? sorted.find((r) => r.id === runId) ?? null
      : sorted[0] ?? null;
    if (!run) return { run: null, results: [] };
    const results = store.results.filter((res) => res.run_id === run.id);
    return { run, results };
  }

  const runQuery = runId
    ? await tursoExecute(`SELECT * FROM crawl_runs WHERE id = ? LIMIT 1`, [
        runId,
      ])
    : await tursoExecute(`SELECT * FROM crawl_runs ORDER BY id DESC LIMIT 1`);

  const row = runQuery.rows[0];
  if (!row) {
    return { run: null, results: [] };
  }

  const run = mapRunRow(row);
  const resRows = await tursoExecute(
    `SELECT * FROM crawl_results WHERE run_id = ? ORDER BY id ASC`,
    [run.id]
  );

  return { run, results: resRows.rows.map(mapResultRow) };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
