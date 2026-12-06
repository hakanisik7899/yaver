/**
 * Menstrual cycle statistics and the next-period estimate (pure).
 * The estimate is only a calendar average of past period starts. It says nothing about
 * fertility, ovulation or contraception, and must never be used for those.
 */
import { addDays } from "../time";
import type { Assessment } from "./ranges";

export interface CycleData {
  start: string;
  end?: string;
  flow?: string;
  symptoms?: string[];
}

export interface CycleEntry {
  id?: string;
  data: CycleData;
}

export interface Period {
  id?: string;
  start: string;
  end: string | null;
  /** First to last day, both counted; null while the period is open. */
  days: number | null;
  /** Days from this start to the next one; null for the latest period. */
  cycleLength: number | null;
}

export interface CycleStats {
  /** Newest first. */
  periods: Period[];
  /** Average cycle length in days over the last 6 plausible cycles; null with fewer than 2 periods. */
  avgCycle: number | null;
  avgPeriod: number | null;
  /** Longest minus shortest of those cycles, in days. */
  spread: number | null;
  lastStart: string | null;
  nextStart: string | null;
  /** Negative when the estimate has passed. */
  daysUntilNext: number | null;
  /** Day of the cycle today (day 1 = first day of the last period). */
  cycleDay: number | null;
  /** A period that started within the last 14 days and has no end day yet. */
  ongoing: { id?: string; start: string; day: number } | null;
  assessment: Assessment | null;
}

/** Gaps outside this range are treated as missed logs, not as cycles. */
const MIN_CYCLE = 15;
const MAX_CYCLE = 60;
const RECENT = 6;

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** `today` is a Türkiye YYYY-MM-DD; entries in any order. */
export function cycleStats(entries: CycleEntry[], today: string): CycleStats {
  const sorted = [...entries].sort((a, b) => a.data.start.localeCompare(b.data.start));
  const periods: Period[] = sorted.map((e, i) => ({
    id: e.id,
    start: e.data.start,
    end: e.data.end ?? null,
    days: e.data.end ? daysBetween(e.data.start, e.data.end) + 1 : null,
    cycleLength: sorted[i + 1] ? daysBetween(e.data.start, sorted[i + 1].data.start) : null,
  }));

  const lengths = periods.map((p) => p.cycleLength).filter((l): l is number => l !== null && l >= MIN_CYCLE && l <= MAX_CYCLE).slice(-RECENT);
  const done = periods.map((p) => p.days).filter((d): d is number => d !== null).slice(-RECENT);

  const avgCycle = lengths.length ? Math.round(mean(lengths)) : null;
  const avgPeriod = done.length ? Math.round(mean(done) * 10) / 10 : null;
  const spread = lengths.length >= 2 ? Math.max(...lengths) - Math.min(...lengths) : null;

  const last = periods.at(-1) ?? null;
  const lastStart = last?.start ?? null;
  const nextStart = lastStart && avgCycle ? addDays(lastStart, avgCycle) : null;
  const sinceLast = lastStart ? daysBetween(lastStart, today) : null;
  const ongoing = last && !last.end && sinceLast !== null && sinceLast >= 0 && sinceLast <= 14 ? { id: last.id, start: last.start, day: sinceLast + 1 } : null;

  return {
    periods: periods.reverse(),
    avgCycle,
    avgPeriod,
    spread,
    lastStart,
    nextStart,
    daysUntilNext: nextStart ? daysBetween(today, nextStart) : null,
    cycleDay: sinceLast !== null && sinceLast >= 0 && sinceLast < 90 ? sinceLast + 1 : null,
    ongoing,
    assessment: assessCycle({ avgCycle, avgPeriod, spread, sinceLast, ongoing: !!ongoing, any: periods.length > 0 }),
  };
}

function assessCycle(x: { avgCycle: number | null; avgPeriod: number | null; spread: number | null; sinceLast: number | null; ongoing: boolean; any: boolean }): Assessment | null {
  if (!x.any) return null;
  if (!x.ongoing && x.sinceLast !== null && x.sinceLast >= 90) {
    return { level: "watch", label: "Son adetinden bu yana 90 günden fazla geçti", advice: "Doktoruna danışabilirsin." };
  }
  if (x.avgPeriod !== null && x.avgPeriod > 7) {
    return { level: "watch", label: `Adetlerin uzun sürüyor (ortalama ${x.avgPeriod} gün)`, advice: "Bu böyle sürüyorsa doktoruna danış." };
  }
  if (x.avgCycle !== null && (x.avgCycle < 21 || x.avgCycle > 35)) {
    return { level: "watch", label: `Ortalama döngün ${x.avgCycle} gün (21–35 aralığının dışında)`, advice: "Bu böyle sürüyorsa doktoruna danış." };
  }
  if (x.spread !== null && x.spread > 7) {
    return { level: "info", label: "Döngü uzunluğun değişken", advice: `Döngülerin arasında ${x.spread} güne varan fark var; bu yüzden tahmin yaklaşıktır.` };
  }
  if (x.avgCycle === null) return { level: "info", label: "Tahmin için en az 2 adet kaydı gerekir" };
  return { level: "ok", label: "Döngün düzenli" };
}
