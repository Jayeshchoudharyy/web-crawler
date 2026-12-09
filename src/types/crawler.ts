export interface CrawlTarget {
  id: number;
  name: string;
  url: string;
  expected_statuses: string;
  check_buttons: number;
  check_same_button_link: number;
  expected_button_link: string | null;
  button_selector: string | null;
  check_timers: number;
  timer_selector: string | null;
  check_payment_links: number;
  payment_selector: string | null;
  enabled: number;
  created_at: string;
}

export interface CreateTargetInput {
  name: string;
  url: string;
  expected_statuses?: string;
  check_buttons?: boolean;
  check_same_button_link?: boolean;
  expected_button_link?: string;
  button_selector?: string;
  check_timers?: boolean;
  timer_selector?: string;
  check_payment_links?: boolean;
  payment_selector?: string;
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
