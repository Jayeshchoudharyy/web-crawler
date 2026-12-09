import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ButtonAudit,
  CrawlResultRecord,
  CrawlRunRecord,
  CrawlTarget,
  CreateTargetInput,
  PaymentLinkCheck,
  TimerAudit,
} from "@/types/crawler";

interface LocalStore {
  nextTargetId: number;
  nextRunId: number;
  nextResultId: number;
  alertEmail?: string;
  targets: CrawlTarget[];
  runs: CrawlRunRecord[];
  results: CrawlResultRecord[];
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

let tursoSchemaReady = false;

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

async function tursoExecute(
  sql: string,
  args: SqlArg[] = []
): Promise<{
  rows: Array<Record<string, string | number | null>>;
  lastInsertRowid: number;
}> {
  const endpoint = getTursoEndpoint();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      baton: null,
      requests: [
        {
          type: "execute",
          stmt: {
            sql,
            args: args.map(encodeHranaArg),
          },
        },
        { type: "close" },
      ],
    }),
    cache: "no-store",
  });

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

  const first = data.results[0];
  if (!first || first.type === "error") {
    throw new Error(first?.error?.message || "Turso SQL execution failed");
  }

  const result = first.response?.result;
  if (!result) {
    return { rows: [], lastInsertRowid: 0 };
  }

  const rows = result.rows.map((row) => {
    const obj: Record<string, string | number | null> = {};
    result.cols.forEach((col, i) => {
      obj[col.name] = decodeHranaValue(row[i]);
    });
    return obj;
  });

  return {
    rows,
    lastInsertRowid: result.last_insert_rowid
      ? Number(result.last_insert_rowid)
      : 0,
  };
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
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const baseUrl = (
    process.env.CRAWLER_BASE_URL ||
    (vercelHost ? `https://${vercelHost}` : "http://localhost:3000")
  ).replace(/\/+$/, "");

  return [
    {
      name: "Test Lab: Healthy Matched Buttons & Timer",
      url: `${baseUrl}/test-lab/healthy`,
      expected_statuses: "200",
      check_buttons: true,
      check_same_button_link: true,
      check_timers: true,
      timer_selector: "[data-timer]",
      check_payment_links: true,
    },
    {
      name: "Test Lab: 201 Created Endpoint",
      url: `${baseUrl}/api/test-lab/status?code=201`,
      expected_statuses: "200,201",
      check_buttons: false,
      check_same_button_link: false,
      check_timers: false,
      check_payment_links: false,
    },
    {
      name: "Test Lab: 505 Server Error Page",
      url: `${baseUrl}/api/test-lab/status?code=505`,
      expected_statuses: "200",
      check_buttons: false,
      check_same_button_link: false,
      check_timers: false,
      check_payment_links: false,
    },
    {
      name: "Test Lab: Mismatched Buttons, Frozen Timer & Dead Payment",
      url: `${baseUrl}/test-lab/broken-issues`,
      expected_statuses: "200",
      check_buttons: true,
      check_same_button_link: true,
      check_timers: true,
      timer_selector: "[data-timer]",
      check_payment_links: true,
    },
  ];
}

function normalizeTarget(raw: Partial<CrawlTarget>): CrawlTarget {
  return {
    id: Number(raw.id),
    name: String(raw.name || ""),
    url: String(raw.url || ""),
    expected_statuses: String(raw.expected_statuses || "200,201"),
    check_buttons: raw.check_buttons !== undefined ? Number(raw.check_buttons) : 1,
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
    payment_selector: raw.payment_selector ? String(raw.payment_selector) : null,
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
    buttonsFound: Array.isArray(raw?.buttonsFound) ? raw.buttonsFound : [],
    issues: Array.isArray(raw?.issues) ? raw.issues : [],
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
        enabled: 1,
        created_at: now,
      })
    );

    const initial: LocalStore = {
      nextTargetId: seededTargets.length + 1,
      nextRunId: 1,
      nextResultId: 1,
      alertEmail: process.env.ALERT_EMAIL_TO?.trim() || "",
      targets: seededTargets,
      runs: [],
      results: [],
    };
    writeLocalStore(initial);
    return initial;
  }

  const parsed = JSON.parse(fs.readFileSync(dbPath, "utf8")) as LocalStore;
  return {
    ...parsed,
    targets: (parsed.targets || []).map(normalizeTarget),
    results: (parsed.results || []).map((r) => ({
      ...r,
      page_loaded: r.page_loaded ?? Boolean(r.expected_ok),
      buttons: normalizeButtonAudit(r.buttons),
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

  await tursoExecute(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  await tursoExecute(`
    CREATE TABLE IF NOT EXISTS targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      expected_statuses TEXT NOT NULL DEFAULT '200,201',
      check_buttons INTEGER NOT NULL DEFAULT 1,
      check_same_button_link INTEGER NOT NULL DEFAULT 1,
      expected_button_link TEXT,
      button_selector TEXT,
      check_timers INTEGER NOT NULL DEFAULT 1,
      timer_selector TEXT,
      check_payment_links INTEGER NOT NULL DEFAULT 1,
      payment_selector TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Safe migrations if Turso table was created earlier without newer columns
  const alterStatements = [
    `ALTER TABLE targets ADD COLUMN check_same_button_link INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE targets ADD COLUMN expected_button_link TEXT`,
    `ALTER TABLE targets ADD COLUMN button_selector TEXT`,
    `ALTER TABLE crawl_results ADD COLUMN page_loaded INTEGER NOT NULL DEFAULT 1`,
  ];
  for (const stmt of alterStatements) {
    try {
      await tursoExecute(stmt);
    } catch {
      // Column already exists or table not created yet
    }
  }

  await tursoExecute(`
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
  `);

  await tursoExecute(`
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
      error_messages_json TEXT NOT NULL DEFAULT '[]',
      checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const existing = await tursoExecute(`SELECT COUNT(*) AS cnt FROM targets`);
  const count = Number(existing.rows[0]?.cnt ?? 0);

  if (count === 0) {
    for (const target of getStarterTargets()) {
      await createTarget(target);
    }
  }

  tursoSchemaReady = true;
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
  return res.rows.map((r) => normalizeTarget(r as unknown as Partial<CrawlTarget>));
}

export async function createTarget(input: CreateTargetInput): Promise<number> {
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const id = store.nextTargetId++;
    store.targets.push(
      normalizeTarget({
        id,
        name: input.name.trim(),
        url: input.url.trim(),
        expected_statuses: (input.expected_statuses || "200,201").trim(),
        check_buttons: input.check_buttons === false ? 0 : 1,
        check_same_button_link: input.check_same_button_link === false ? 0 : 1,
        expected_button_link: input.expected_button_link?.trim() || null,
        button_selector: input.button_selector?.trim() || null,
        check_timers: input.check_timers === false ? 0 : 1,
        timer_selector: input.timer_selector?.trim() || null,
        check_payment_links: input.check_payment_links === false ? 0 : 1,
        payment_selector: input.payment_selector?.trim() || null,
        enabled: 1,
        created_at: new Date().toISOString(),
      })
    );
    writeLocalStore(store);
    return id;
  }

  await ensureSchema();
  const res = await tursoExecute(
    `
      INSERT INTO targets (
        name, url, expected_statuses,
        check_buttons, check_same_button_link, expected_button_link, button_selector,
        check_timers, timer_selector,
        check_payment_links, payment_selector
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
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
    ]
  );
  return res.lastInsertRowid;
}

export async function createTargetsBulk(
  inputs: CreateTargetInput[]
): Promise<number[]> {
  const ids: number[] = [];
  for (const item of inputs) {
    const id = await createTarget(item);
    ids.push(id);
  }
  return ids;
}

export async function toggleTarget(id: number, enabled: boolean): Promise<void> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    store.targets = store.targets.map((t) =>
      t.id === id ? { ...t, enabled: enabled ? 1 : 0 } : t
    );
    writeLocalStore(store);
    return;
  }

  await tursoExecute(`UPDATE targets SET enabled = ? WHERE id = ?`, [
    enabled ? 1 : 0,
    id,
  ]);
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

export async function saveCrawlResult(
  result: Omit<CrawlResultRecord, "id" | "checked_at">
): Promise<void> {
  await ensureSchema();
  if (getDbMode() === "local_json") {
    const store = readLocalStore();
    const id = store.nextResultId++;
    store.results.push({
      ...result,
      id,
      checked_at: new Date().toISOString(),
    });
    writeLocalStore(store);
    return;
  }

  await tursoExecute(
    `
      INSERT INTO crawl_results (
        run_id, target_id, target_name, url, page_loaded, status_code, expected_ok,
        overall_status, response_time_ms, final_url,
        console_errors_json, failed_requests_json, buttons_json,
        timer_json, payment_links_json, error_messages_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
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
      JSON.stringify(result.error_messages),
    ]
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
  return res.rows.map((r) => ({
    id: Number(r.id),
    trigger_source: String(r.trigger_source),
    status: String(r.status) as CrawlRunRecord["status"],
    total_targets: Number(r.total_targets),
    passed_count: Number(r.passed_count),
    failed_count: Number(r.failed_count),
    started_at: String(r.started_at),
    finished_at: r.finished_at ? String(r.finished_at) : null,
  }));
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

  const run: CrawlRunRecord = {
    id: Number(row.id),
    trigger_source: String(row.trigger_source),
    status: String(row.status) as CrawlRunRecord["status"],
    total_targets: Number(row.total_targets),
    passed_count: Number(row.passed_count),
    failed_count: Number(row.failed_count),
    started_at: String(row.started_at),
    finished_at: row.finished_at ? String(row.finished_at) : null,
  };

  const resRows = await tursoExecute(
    `SELECT * FROM crawl_results WHERE run_id = ? ORDER BY id ASC`,
    [run.id]
  );

  const results: CrawlResultRecord[] = resRows.rows.map((r) => ({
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
    payment_links: safeJsonParse<PaymentLinkCheck[]>(
      r.payment_links_json,
      []
    ),
    error_messages: safeJsonParse<string[]>(r.error_messages_json, []),
    checked_at: String(r.checked_at),
  }));

  return { run, results };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
