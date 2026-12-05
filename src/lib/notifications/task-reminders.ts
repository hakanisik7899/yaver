import { USER_UTC_OFFSET } from "../time";

/** A timed reminder is still sent this long after its time (late cron runs, quiet hours ending). */
export const TASK_REMINDER_WINDOW_MIN = 60;
/** Tasks with only a date are announced on that day from this local time. */
export const DAY_REMINDER_FROM = "09:00";

export interface DueTask {
  id: string;
  title: string;
  due_date: string; // YYYY-MM-DD
  due_time: string | null; // "HH:MM" or Postgres "HH:MM:SS", Türkiye time
  priority: "low" | "normal" | "high";
}

export interface TaskReminder {
  /** One notification_log key per task, so each is reminded once. */
  refKeys: string[];
  title: string;
  body: string;
}

const hhmm = (t: string) => t.slice(0, 5);

/**
 * Dedupe key. It includes the date (and time), so a task moved to another
 * day or hour is reminded again at its new time.
 */
export function taskRefKey(task: Pick<DueTask, "id" | "due_date" | "due_time">): string {
  return task.due_time ? `${task.id}@${task.due_date}T${hhmm(task.due_time)}` : `${task.id}@${task.due_date}`;
}

/** The task's due instant (ms) from its local date and time. */
export function dueAt(task: Pick<DueTask, "due_date" | "due_time">): number | null {
  if (!task.due_time) return null;
  return Date.parse(`${task.due_date}T${hhmm(task.due_time)}:00${USER_UTC_OFFSET}`);
}

/**
 * Pushes for open tasks whose time has come:
 * - timed tasks: when their time is reached (within the window);
 * - date-only tasks due today: once, from 09:00 local time.
 * Several tasks in one group are listed in a single push. `localTime` is
 * the current "HH:MM" in Türkiye; keys in `sent` were already reminded.
 */
export function taskReminders(
  tasks: DueTask[],
  now: number,
  today: string,
  localTime: string,
  sent: Set<string>,
): TaskReminder[] {
  const fresh = tasks.filter((t) => !sent.has(taskRefKey(t)));

  const timed = fresh
    .filter((t) => {
      const at = dueAt(t);
      return at !== null && now >= at && now - at < TASK_REMINDER_WINDOW_MIN * 60_000;
    })
    .sort((a, b) => (dueAt(a) ?? 0) - (dueAt(b) ?? 0));

  const today_ = localTime >= DAY_REMINDER_FROM ? fresh.filter((t) => !t.due_time && t.due_date === today) : [];

  const out: TaskReminder[] = [];
  if (timed.length) {
    const [t] = timed;
    out.push({
      refKeys: timed.map(taskRefKey),
      title: timed.length === 1 ? `Görev zamanı: ${t.title}` : `${timed.length} görevin zamanı geldi`,
      body:
        timed.length === 1
          ? `Saat ${hhmm(t.due_time!)}${t.priority === "high" ? " · Önemli" : ""}. Bitirince Yaver'de tamamlandı olarak işaretle.`
          : timed.map((x) => `${hhmm(x.due_time!)} · ${x.title}`).join("\n"),
    });
  }
  if (today_.length) {
    const sorted = [...today_].sort((a, b) => (a.priority === "high" ? -1 : 0) - (b.priority === "high" ? -1 : 0));
    const [t] = sorted;
    out.push({
      refKeys: sorted.map(taskRefKey),
      title: sorted.length === 1 ? `Bugün yapılacak: ${t.title}` : `Bugün yapılacak ${sorted.length} görevin var`,
      body:
        sorted.length === 1
          ? t.priority === "high"
            ? "Önemli olarak işaretli."
            : "Bitirince Yaver'de tamamlandı olarak işaretle."
          : sorted.map((x) => `${x.priority === "high" ? "❗ " : "• "}${x.title}`).join("\n"),
    });
  }
  return out;
}
