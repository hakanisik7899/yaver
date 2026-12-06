/** Averages, trend and "sustained" detection over a metric's entries (pure). */
import { assess, LEVEL_RANK, type Assessment, type AssessContext } from "./ranges";
import { bedtimeStats, sportRecords, weeklyActivity, weeklySport, type BedtimeStats, type SportRecord, type WeeklyActivity, type WeeklySport } from "./lifestyle";
import { formatHeadline, metricDef, type StandardMetric } from "./metrics";

export interface HealthEntryLike {
  id?: string;
  recorded_at: string;
  data: Record<string, unknown>;
}

export interface SeriesStats {
  key: string;
  label: string;
  avg7: number | null;
  avg30: number | null;
  min30: number | null;
  max30: number | null;
}

/** Numbers that only some metrics have. */
export interface MetricExtras {
  /** sleep */
  bedtime?: BedtimeStats | null;
  /** activity */
  weekly?: WeeklyActivity;
  /** sport */
  sport?: { week: WeeklySport; records: SportRecord[] };
}

export interface MetricSummary {
  /** Entries in the last 30 days. */
  count30: number;
  latest: { id?: string; recorded_at: string; headline: string; data: Record<string, unknown>; assessment: Assessment | null } | null;
  series: SeriesStats[];
  /** Primary series: average of the last 7 days vs the 7 days before; null without data in both. */
  trend: { direction: "up" | "down" | "flat"; delta: number } | null;
  /** The last SUSTAINED_COUNT readings (within 14 days) were all outside the normal range. */
  sustained: boolean;
  /** Set when `sustained` raises the advice above the latest reading's own level. */
  sustainedAssessment: Assessment | null;
  /** What to show next to the latest value: sustained advice, the reading's own range, or the weekly activity goal. */
  assessment: Assessment | null;
  extras: MetricExtras;
}

const DAY = 86_400_000;
export const SUSTAINED_COUNT = 3;

function round(v: number, digits: number) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function stats(values: number[], digits: number): number | null {
  return values.length ? round(values.reduce((a, b) => a + b, 0) / values.length, digits) : null;
}

/** `entries` in any order. `now` is a parameter so tests need no clock. */
export function summarize(
  metric: StandardMetric,
  entries: HealthEntryLike[],
  now: number,
  ctx: AssessContext = {},
): MetricSummary {
  const def = metricDef(metric);
  const sorted = [...entries].sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
  const within = (days: number, from = 0) =>
    sorted.filter((e) => {
      const age = now - Date.parse(e.recorded_at);
      return age >= from * DAY && age < days * DAY;
    });
  const last30 = within(30);
  const last7 = within(7);
  const prev7 = within(14, 7);

  // Values are shown in display units (sleep: minutes stored, hours shown).
  const values = (list: HealthEntryLike[], key: string, divisor = 1) =>
    list.map((e) => e.data[key]).filter((v): v is number => typeof v === "number").map((v) => v / divisor);

  const series: SeriesStats[] = def.series.map((s) => {
    const all30 = values(last30, s.key, s.divisor);
    return {
      key: s.key,
      label: s.label,
      avg7: stats(values(last7, s.key, s.divisor), s.decimals),
      avg30: stats(all30, s.decimals),
      min30: all30.length ? round(Math.min(...all30), s.decimals) : null,
      max30: all30.length ? round(Math.max(...all30), s.decimals) : null,
    };
  });

  const primary = def.series[0];
  const cur = stats(values(last7, primary.key, primary.divisor), primary.decimals);
  const before = stats(values(prev7, primary.key, primary.divisor), primary.decimals);
  let trend: MetricSummary["trend"] = null;
  if (cur !== null && before !== null) {
    const delta = round(cur - before, primary.decimals);
    const flatBelow = Math.max(Math.abs(before) * 0.02, primary.decimals ? 0.1 : 1);
    trend = { direction: Math.abs(cur - before) < flatBelow ? "flat" : cur > before ? "up" : "down", delta };
  }

  const head = sorted[0];
  const latest = head
    ? {
        id: head.id,
        recorded_at: head.recorded_at,
        headline: formatHeadline(metric, head.data),
        data: head.data,
        assessment: assess(metric, head.data, ctx),
      }
    : null;

  const recent = within(14).slice(0, SUSTAINED_COUNT);
  const recentLevels = recent.map((e) => assess(metric, e.data, ctx));
  const sustained =
    recent.length === SUSTAINED_COUNT && recentLevels.every((a) => a !== null && LEVEL_RANK[a.level] >= LEVEL_RANK.watch);
  const worst = sustained ? recentLevels.reduce((w, a) => (a && w && LEVEL_RANK[a.level] > LEVEL_RANK[w.level] ? a : w)) : null;
  const sustainedAssessment: Assessment | null =
    sustained && worst && LEVEL_RANK[worst.level] < LEVEL_RANK.consult
      ? { level: "consult", label: "Sürekli aralık dışında", advice: `Son ${SUSTAINED_COUNT} ölçümün hepsi normal aralığın dışında; doktoruna danış.` }
      : null;

  const extras: MetricExtras = {};
  if (metric === "sleep") extras.bedtime = bedtimeStats(sorted, now);
  if (metric === "activity") extras.weekly = weeklyActivity(sorted, now);
  if (metric === "sport") extras.sport = { week: weeklySport(sorted, now), records: sportRecords(sorted) };

  const assessment = sustainedAssessment ?? latest?.assessment ?? extras.weekly?.assessment ?? null;
  return { count30: last30.length, latest, series, trend, sustained, sustainedAssessment, assessment, extras };
}
