import "server-only";
import { weeklyDigest } from "@/lib/health/digest";
import { dueReminders, reminderMessage, reminderRefKey } from "@/lib/health/reminders";
import { hasHealthConsent, listReminders, loadWeekEntries } from "@/lib/health/store";
import { createAdminClient } from "@/lib/supabase/server";
import { dayStart } from "@/lib/time";
import { inDaytime, type NotificationPrefs } from "./rules";
import { notifyUser, type SendResult } from "./send";

/**
 * Measurement reminders (the user's own times, skipped when that metric was already logged today)
 * and the weekly summary on Monday daytime. The weekly text is built without a model and shows
 * no vital-sign values (it can appear on a lock screen). Never touches the menstrual cycle: it
 * cannot have a reminder and the weekly loader skips it.
 */
export async function healthNotifications(userId: string, now: Date, today: string, time: string, prefs: NotificationPrefs): Promise<SendResult[]> {
  if (!(await hasHealthConsent(userId))) return [];
  const db = createAdminClient();
  const out: SendResult[] = [];

  const reminders = await listReminders(userId);
  if (reminders.length) {
    const keys = reminders.map((r) => reminderRefKey(r, today));
    const [{ data: logged }, { data: sentRows }] = await Promise.all([
      db
        .from("health_entries")
        .select("metric")
        .eq("user_id", userId)
        .in("metric", [...new Set(reminders.map((r) => r.metric))])
        .gte("recorded_at", new Date(dayStart(today)).toISOString()),
      db.from("notification_log").select("ref_key").eq("user_id", userId).eq("kind", "health_reminders").in("ref_key", keys),
    ]);
    const due = dueReminders(
      reminders,
      time,
      today,
      new Set((sentRows ?? []).map((r) => r.ref_key as string)),
      new Set((logged ?? []).map((r) => r.metric as string)),
    );
    if (due.length) {
      const [first, ...rest] = due.map((r) => reminderRefKey(r, today));
      out.push(await notifyUser(userId, { kind: "health_reminders", refKey: first, extraRefKeys: rest, ...reminderMessage(due), url: "/saglik" }, { prefs }));
    }
  }

  // Monday daytime: last week in one push.
  if (new Date(`${today}T00:00:00Z`).getUTCDay() === 1 && inDaytime(time)) {
    const digest = weeklyDigest(await loadWeekEntries(userId, now.getTime()), now.getTime());
    if (digest.pushBody) {
      out.push(await notifyUser(userId, { kind: "health_reminders", refKey: `weekly@${today}`, title: "Haftalık sağlık özetin", body: digest.pushBody, url: "/saglik" }, { prefs }));
    }
  }
  return out;
}
