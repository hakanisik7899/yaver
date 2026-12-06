import "server-only";
import { listEvents } from "@/lib/google/calendar";
import { createAdminClient } from "@/lib/supabase/server";
import { burnoutOverview, calendarLoad, type BurnoutOverview, type CalendarLoad } from "./burnout";
import { listHealthEntries } from "./store";
import { summarize } from "./summary";

const DAY = 86_400_000;

/** The user may have switched calendar reading off in the Trust Center; that applies here too. */
async function calendarReadAllowed(userId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from("tool_permissions")
    .select("mode")
    .eq("user_id", userId)
    .eq("tool_name", "list_calendar_events")
    .maybeSingle();
  return data?.mode !== "deny";
}

export interface BurnoutReport extends BurnoutOverview {
  calendar: CalendarLoad | null;
  sleepAvgHours: number | null;
}

/**
 * Work-load picture from the last self-assessment, the last week's sleep and the calendar
 * (times and counts only; titles are never looked at).
 */
export async function loadBurnoutOverview(userId: string, now = Date.now()): Promise<BurnoutReport> {
  const [self, sleep] = await Promise.all([listHealthEntries(userId, "burnout", 30, 5), listHealthEntries(userId, "sleep", 14, 30)]);
  const latest = self[0];
  const score = typeof latest?.data.score === "number" ? (latest.data.score as number) : null;

  const nights = sleep.filter((e) => now - Date.parse(e.recorded_at) < 7 * DAY).length;
  const sleepSummary = summarize("sleep", sleep, now);
  const sleepAvgHours = nights >= 3 ? (sleepSummary.series[0].avg7 ?? null) : null;

  let calendar: CalendarLoad | null = null;
  try {
    if (await calendarReadAllowed(userId)) {
      calendar = calendarLoad(await listEvents(userId, new Date(now - 7 * DAY).toISOString(), new Date(now).toISOString()));
    }
  } catch (err) {
    // Not connected, token broken, API down: the overview simply goes without the calendar.
    console.error("burnout overview: calendar unavailable", err);
  }

  const overview = burnoutOverview({
    selfScore: score,
    selfAgeDays: latest ? (now - Date.parse(latest.recorded_at)) / DAY : null,
    sleepAvgHours,
    bedtimeSpreadMin: nights >= 3 ? (sleepSummary.extras.bedtime?.spreadMin ?? null) : null,
    calendar,
  });
  return { ...overview, calendar, sleepAvgHours };
}
