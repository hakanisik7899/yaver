/** Sleep regularity, weekly active minutes and workout records (pure). */
import { localDate } from "../time";
import { formatDuration, SPORT_TYPE_LABEL, type SportType } from "./metrics";
import type { Assessment } from "./ranges";

export interface LifestyleEntry {
  id?: string;
  recorded_at: string;
  data: Record<string, unknown>;
}

const DAY = 86_400_000;
const WEEKLY_GOAL_MIN = 150;

const nf = (digits: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: digits });
const within = (e: LifestyleEntry, now: number, days: number) => {
  const age = now - Date.parse(e.recorded_at);
  return age >= 0 && age < days * DAY;
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// ---- sleep -----------------------------------------------------------------

export interface BedtimeStats {
  /** Average bedtime, "HH:MM". */
  avg: string;
  /** Standard deviation of the bedtime in minutes: how irregular it is. */
  spreadMin: number;
  nights: number;
}

/**
 * Bedtime regularity over the last 7 nights (within 14 days). Times are measured from 18:00 so
 * that 23:30 and 00:30 are an hour apart instead of 23 hours. Needs at least 3 nights.
 */
export function bedtimeStats(entries: LifestyleEntry[], now: number): BedtimeStats | null {
  const times = entries
    .filter((e) => within(e, now, 14))
    .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))
    .slice(0, 7)
    .map((e) => (typeof e.data.bed === "string" && /^\d\d:\d\d$/.test(e.data.bed) ? Number(e.data.bed.slice(0, 2)) * 60 + Number(e.data.bed.slice(3)) : null))
    .filter((m): m is number => m !== null)
    .map((m) => (m - 1080 + 1440) % 1440);
  if (times.length < 3) return null;

  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const sd = Math.sqrt(times.reduce((a, b) => a + (b - mean) ** 2, 0) / times.length);
  const avg = (Math.round(mean) + 1080) % 1440;
  return {
    avg: `${String(Math.floor(avg / 60)).padStart(2, "0")}:${String(avg % 60).padStart(2, "0")}`,
    spreadMin: Math.round(sd),
    nights: times.length,
  };
}

// ---- active minutes ----------------------------------------------------------

export interface WeeklyActivity {
  /** Active minutes in the last 7 days. */
  activeMin: number;
  goalMin: number;
  /** Average steps per day that has steps logged (last 7 days); null without any. */
  avgSteps: number | null;
  assessment: Assessment;
}

/** WHO: at least 150 minutes of moderate activity a week. Informational, never an alarm. */
export function weeklyActivity(entries: LifestyleEntry[], now: number): WeeklyActivity {
  const week = entries.filter((e) => within(e, now, 7));
  const activeMin = week.reduce((sum, e) => sum + (num(e.data.active_min) ?? 0), 0);

  const stepsByDay = new Map<string, number>();
  for (const e of week) {
    const steps = num(e.data.steps);
    if (steps !== null) stepsByDay.set(localDate(e.recorded_at), Math.max(stepsByDay.get(localDate(e.recorded_at)) ?? 0, steps));
  }
  const avgSteps = stepsByDay.size ? Math.round([...stepsByDay.values()].reduce((a, b) => a + b, 0) / stepsByDay.size) : null;

  const assessment: Assessment =
    activeMin >= WEEKLY_GOAL_MIN
      ? { level: "ok", label: `Haftalık hedefe ulaştın (${WEEKLY_GOAL_MIN} dk)` }
      : { level: "info", label: `Haftalık hedefe ${WEEKLY_GOAL_MIN - activeMin} dk kaldı` };
  return { activeMin, goalMin: WEEKLY_GOAL_MIN, avgSteps, assessment };
}

// ---- workouts ----------------------------------------------------------------

export interface SportRecord {
  type: SportType;
  kind: "duration" | "distance" | "pace" | "speed";
  /** e.g. "Koşu · en uzun mesafe" */
  label: string;
  /** e.g. "12,4 km" */
  value: string;
  recorded_at: string;
  entry_id?: string;
}

interface Workout {
  e: LifestyleEntry;
  type: SportType;
  minutes: number;
  km: number | null;
}

function workouts(entries: LifestyleEntry[]): Workout[] {
  return entries
    .map((e) => ({ e, type: e.data.type as SportType, minutes: num(e.data.minutes) ?? 0, km: num(e.data.km) }))
    .filter((w) => w.type in SPORT_TYPE_LABEL && w.minutes > 0)
    .sort((a, b) => Date.parse(a.e.recorded_at) - Date.parse(b.e.recorded_at));
}

const pace = (w: Workout) => w.minutes / (w.km as number);
const speed = (w: Workout) => (w.km as number) / (w.minutes / 60);
const paceText = (minPerKm: number) => {
  const total = Math.round(minPerKm * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} /km`;
};

/**
 * Personal records per sport type: longest time, longest distance, best pace (run, walk) or best
 * speed (cycle). The earliest entry holds a tie, so only a real improvement replaces it.
 */
export function sportRecords(entries: LifestyleEntry[]): SportRecord[] {
  const all = workouts(entries);
  const out: SportRecord[] = [];
  const types = [...new Set(all.map((w) => w.type))];

  for (const type of types) {
    const mine = all.filter((w) => w.type === type);
    const best = (list: Workout[], better: (a: Workout, b: Workout) => boolean) => list.reduce((b, w) => (better(w, b) ? w : b));
    const add = (kind: SportRecord["kind"], what: string, w: Workout, value: string) =>
      out.push({ type, kind, label: `${SPORT_TYPE_LABEL[type]} · ${what}`, value, recorded_at: w.e.recorded_at, entry_id: w.e.id });

    const longest = best(mine, (a, b) => a.minutes > b.minutes);
    add("duration", "en uzun süre", longest, formatDuration(longest.minutes));

    const withKm = mine.filter((w) => w.km !== null);
    if (withKm.length) {
      const far = best(withKm, (a, b) => (a.km as number) > (b.km as number));
      add("distance", "en uzun mesafe", far, `${nf(1).format(far.km as number)} km`);
    }
    if (type === "run" || type === "walk") {
      const timed = withKm.filter((w) => (w.km as number) >= 1);
      if (timed.length) {
        const fast = best(timed, (a, b) => pace(a) < pace(b));
        add("pace", "en iyi tempo", fast, paceText(pace(fast)));
      }
    }
    if (type === "cycle") {
      const timed = withKm.filter((w) => (w.km as number) >= 3);
      if (timed.length) {
        const fast = best(timed, (a, b) => speed(a) > speed(b));
        add("speed", "en yüksek hız", fast, `${nf(1).format(speed(fast))} km/sa`);
      }
    }
  }
  return out;
}

/**
 * Records the new workout broke: it must beat an existing record of the same kind (a first
 * ever entry of a type is a starting point, not a record). `entry` needs an id.
 */
export function newRecords(entry: LifestyleEntry & { id: string }, previous: LifestyleEntry[]): SportRecord[] {
  const before = sportRecords(previous);
  return sportRecords([...previous.filter((p) => p.id !== entry.id), entry]).filter(
    (r) => r.entry_id === entry.id && before.some((b) => b.type === r.type && b.kind === r.kind),
  );
}

export interface WeeklySport {
  count: number;
  minutes: number;
}

export function weeklySport(entries: LifestyleEntry[], now: number): WeeklySport {
  const week = workouts(entries).filter((w) => within(w.e, now, 7));
  return { count: week.length, minutes: week.reduce((a, w) => a + w.minutes, 0) };
}
