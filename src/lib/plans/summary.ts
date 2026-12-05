/** Usage over recent days for the Planım page (pure). */
import { addDays } from "../time";

export const SUMMARY_DAYS = 30;

export interface UsageRow {
  day: string;
  messages: number;
  web_searches: number;
}

export interface UsageSummary {
  messages: number;
  webSearches: number;
  /** Days with at least one message or search. */
  activeDays: number;
  /** One entry per day, oldest first, today last; days without a row are 0. */
  perDay: { day: string; messages: number }[];
}

/** Sums the `days` days ending today (inclusive); rows outside that window are ignored. */
export function summarizeUsage(rows: UsageRow[], today: string, days = SUMMARY_DAYS): UsageSummary {
  const first = addDays(today, -(days - 1));
  const byDay = new Map(rows.filter((r) => r.day >= first && r.day <= today).map((r) => [r.day, r]));
  const perDay = Array.from({ length: days }, (_, i) => {
    const day = addDays(first, i);
    return { day, messages: Math.max(0, byDay.get(day)?.messages ?? 0) };
  });
  let messages = 0;
  let webSearches = 0;
  let activeDays = 0;
  for (const r of byDay.values()) {
    const m = Math.max(0, r.messages);
    const w = Math.max(0, r.web_searches);
    messages += m;
    webSearches += w;
    if (m + w > 0) activeDays++;
  }
  return { messages, webSearches, activeDays, perDay };
}
