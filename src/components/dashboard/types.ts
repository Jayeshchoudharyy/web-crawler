import type { TargetCategory } from "@/types/crawler";

export type NavSection =
  | "overview"
  | "websites"
  | "results"
  | "insights"
  | "code"
  | "performance"
  | "seo"
  | "links"
  | "payments"
  | "automation"
  | "reports"
  | "settings";

export type TimeRange = "24h" | "7d" | "30d" | "90d";

export const CATEGORY_LABELS: Record<TargetCategory, string> = {
  homepage: "Homepage",
  landing: "Landing Pages",
  thank_you: "Thank You Pages",
  contact: "Contact Pages",
  payment: "Payment Pages",
  blog: "Blog Pages",
  custom: "Custom Pages",
};

export const CATEGORY_OPTIONS: Array<{ value: TargetCategory; label: string }> =
  [
    { value: "homepage", label: "Homepage" },
    { value: "landing", label: "Landing Pages" },
    { value: "thank_you", label: "Thank You Pages" },
    { value: "contact", label: "Contact Pages" },
    { value: "payment", label: "Payment Pages" },
    { value: "blog", label: "Blog Pages" },
    { value: "custom", label: "Custom Pages" },
  ];

export function filterByTimeRange<T>(
  items: T[],
  getDate: (item: T) => string | null | undefined,
  range: TimeRange
): T[] {
  const daysMap: Record<TimeRange, number> = {
    "24h": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
  };
  const cutoff = Date.now() - daysMap[range] * 24 * 60 * 60 * 1000;
  return items.filter((item) => {
    const raw = getDate(item);
    if (!raw) return false;
    const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
    const ts = Date.parse(normalized);
    return Number.isNaN(ts) ? true : ts >= cutoff;
  });
}

export function getNextScheduledCrawlText(): string {
  const now = new Date();
  const utcSlots: Array<[number, number]> = [
    [3, 30], // 09:00 AM IST
    [15, 30], // 21:00 (9:00 PM) IST
  ];
  const candidates: Date[] = [];
  for (const offsetDay of [0, 1]) {
    for (const [hour, minute] of utcSlots) {
      const d = new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() + offsetDay,
          hour,
          minute,
          0
        )
      );
      if (d.getTime() > now.getTime()) {
        candidates.push(d);
      }
    }
  }
  candidates.sort((a, b) => a.getTime() - b.getTime());
  const next = candidates[0];
  if (!next) return "09:00 & 21:00 IST";
  const diffMin = Math.max(1, Math.round((next.getTime() - now.getTime()) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  const localStr = next.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `In ${hrs}h ${mins}m (${localStr})`;
}

export function formatShortDate(raw?: string | null): string {
  if (!raw) return "Never";
  const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
