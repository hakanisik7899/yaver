/** Which measurement reminders are due (pure). Never covers the menstrual cycle (see migration 0016). */
import { metricLabel } from "./metrics";

/** A reminder is still sent this long after its time (late cron runs, quiet hours ending). */
export const REMINDER_WINDOW_MIN = 60;
/** At most this many reminders per user. */
export const MAX_REMINDERS = 8;

export interface Reminder {
  id: string;
  metric: string;
  /** "HH:MM" or Postgres "HH:MM:SS", Türkiye time. */
  remind_time: string;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const hhmm = (t: string) => t.slice(0, 5);

/** Dedupe key: one push per reminder per day. */
export const reminderRefKey = (r: Pick<Reminder, "id">, today: string) => `${r.id}@${today}`;

/**
 * Reminders whose time has come (within the window), not yet sent today, and whose metric the
 * user has not already logged today (no point nagging after a measurement).
 */
export function dueReminders(reminders: Reminder[], localTime: string, today: string, sent: Set<string>, loggedToday: Set<string>): Reminder[] {
  const now = minutes(localTime);
  return reminders
    .filter((r) => {
      const age = now - minutes(r.remind_time);
      return age >= 0 && age < REMINDER_WINDOW_MIN && !sent.has(reminderRefKey(r, today)) && !loggedToday.has(r.metric);
    })
    .sort((a, b) => minutes(a.remind_time) - minutes(b.remind_time));
}

/** One push for everything due at once. */
export function reminderMessage(due: Reminder[]): { title: string; body: string } {
  if (due.length === 1) {
    return { title: `Ölçüm zamanı: ${metricLabel(due[0].metric)}`, body: "Ölçümünü Yaver'e kaydetmeyi unutma." };
  }
  return { title: "Ölçüm zamanı", body: due.map((r) => `• ${metricLabel(r.metric)}`).join("\n") };
}
