export type TargetCategory =
  | "homepage"
  | "landing"
  | "thank_you"
  | "contact"
  | "payment"
  | "blog"
  | "custom";

export interface CrawlTarget {
  id: number;
  name: string;
  url: string;
  category: TargetCategory;
  expected_statuses: string;
  check_buttons: number;
  check_same_button_link: number;
  expected_button_link: string | null;
  button_selector: string | null;
  check_timers: number;
  timer_selector: string | null;
  check_payment_links: number;
  payment_selector: string | null;
  required_text: string | null;
  enabled: number;
  created_at: string;
}

export interface CreateTargetInput {
  name: string;
  url: string;
  category?: TargetCategory;
  expected_statuses?: string;
  check_buttons?: boolean;
  check_same_button_link?: boolean;
  expected_button_link?: string;
  button_selector?: string;
  check_timers?: boolean;
  timer_selector?: string;
  check_payment_links?: boolean;
  payment_selector?: string;
  required_text?: string;
}

export interface SavedLinkList {
  id: number;
  name: string;
  description: string | null;
  links_json: CreateTargetInput[];
  created_at: string;
}

export interface ButtonIssue {
  text: string;
  tag: string;
  href: string | null;
  reason: string;
}

export interface MismatchedButton {
  name: string;
  link: string;
}

export interface ButtonAudit {
  total: number;
  visible: number;
  disabled: number;
  emptyLabel: number;
  brokenHrefCount: number;
  sameLinkStatus: "all_matched" | "mismatched" | "no_links" | "skipped";
  matchedLink: string | null;
  mismatchedButtons: MismatchedButton[];
  paymentSameLinkStatus?: "all_matched" | "mismatched" | "none";
  paymentMatchedLink?: string | null;
  paymentMismatchedButtons?: MismatchedButton[];
  paymentButtonsFound?: Array<{ name: string; link: string }>;
  whatsappCheckStatus?:
    | "all_whatsapp"
    | "missing_whatsapp"
    | "no_buttons"
    | "none"
    | "skipped";
  whatsappMatchedLink?: string | null;
  whatsappLinksFound?: Array<{ name: string; link: string }>;
  whatsappMismatchedButtons?: MismatchedButton[];
  whatsappButtonsCount?: number;
  buttonsFound: Array<{ name: string; link: string }>;
  issues: ButtonIssue[];
}

export interface TimerAudit {
  status: "ticking" | "frozen" | "expired" | "not_found" | "skipped";
  selectorUsed: string | null;
  initialText: string | null;
  afterText: string | null;
  message: string;
}

export interface PaymentLinkCheck {
  label: string;
  url: string;
  statusCode: number | null;
  ok: boolean;
  isHttps: boolean;
  error: string | null;
}

export interface SeoIssue {
  check: string;
  severity: "critical" | "warning" | "info";
  message: string;
  fix: string;
}

export interface BrokenLinkItem {
  url: string;
  status: number | null;
  text: string;
  error?: string | null;
}

export type CodeIssueCategory =
  | "html"
  | "javascript"
  | "css"
  | "assets"
  | "links"
  | "security"
  | "accessibility";

export interface CodeAnalysisIssue {
  id: string;
  category: CodeIssueCategory;
  severity: "critical" | "warning" | "info";
  title: string;
  line: number | null;
  brokenCode: string;
  reason: string;
  solution: string;
  fixedCode: string | null;
}

export interface CodeAnalysisStats {
  htmlLines: number;
  htmlBytes: number;
  scriptTags: number;
  styleTags: number;
  stylesheetLinks: number;
  imageTags: number;
  anchorTags: number;
  formTags: number;
  duplicateIds: number;
}

export interface CodeAnalysisAudit {
  score: number;
  status: "clean" | "issues_found" | "skipped";
  totalIssues: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  stats: CodeAnalysisStats;
  issues: CodeAnalysisIssue[];
}

export interface PageMetaAudit {
  title: string | null;
  hasDescription: boolean;
  hasNoindex: boolean;
  redirected: boolean;
  isHttps: boolean;
  emptyImageSrcCount: number;
  requiredTextMatched: boolean | null;
  canonicalUrl: string | null;
  h1Count: number;
  h1Texts: string[];
  missingAltCount: number;
  robotsContent: string | null;
  hasOgTags: boolean;
  hasTwitterTags: boolean;
  brokenInternalLinks: BrokenLinkItem[];
  brokenExternalLinks: BrokenLinkItem[];
  seoScore: number;
  seoIssues: SeoIssue[];
  codeAnalysis?: CodeAnalysisAudit;
}

export interface PerformanceAudit {
  domContentLoadedMs: number | null;
  loadEventMs: number | null;
  fcpMs: number | null;
  lcpMs: number | null;
  clsScore: number | null;
  slowRequests: Array<{ url: string; durationMs: number; resourceType: string }>;
}

export interface CrawlResultRecord {
  id: number;
  run_id: number;
  target_id: number;
  target_name: string;
  url: string;
  page_loaded: boolean;
  status_code: number | null;
  expected_ok: boolean;
  overall_status: "pass" | "warning" | "fail";
  response_time_ms: number;
  final_url: string | null;
  console_errors: string[];
  failed_requests: Array<{ url: string; status: number }>;
  buttons: ButtonAudit;
  timer: TimerAudit;
  payment_links: PaymentLinkCheck[];
  meta: PageMetaAudit;
  performance: PerformanceAudit;
  error_messages: string[];
  checked_at: string;
}

export interface CrawlRunRecord {
  id: number;
  trigger_source: string;
  status: "running" | "completed" | "failed";
  total_targets: number;
  passed_count: number;
  failed_count: number;
  started_at: string;
  finished_at: string | null;
}
