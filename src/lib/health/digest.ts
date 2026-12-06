/**
 * The weekly health digest, written without a model (pure): numbers are averaged here, so no
 * health data leaves Yaver for it. The push text is safe for a lock screen: sleep, movement and
 * counts only, never blood pressure, sugar, weight, pulse or the like.
 */
import { formatDuration, metricLabel, type StandardMetric } from "./metrics";
import type { HealthEntryLike } from "./summary";

export interface DigestLine {
  metric: StandardMetric;
  label: string;
  text: string;
}

export interface WeeklyDigest {
  /** Detail lines for the app (values included). */
  lines: DigestLine[];
  /** Lock-screen-safe push body; null when there is nothing to report. */
  pushBody: string | null;
  hasData: boolean;
}

const DAY = 86_400_000;
const nf = (digits: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: digits });
const nums = (list: HealthEntryLike[], key: string) => list.map((e) => e.data[key]).filter((v): v is number => typeof v === "number");
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Vital signs, counted (not quoted) in the push. */
const VITALS: StandardMetric[] = ["blood_pressure", "blood_sugar", "weight", "heart", "spo2", "respiration"];

export function weeklyDigest(byMetric: Partial<Record<StandardMetric, HealthEntryLike[]>>, now: number): WeeklyDigest {
  const week = (m: StandardMetric) =>
    (byMetric[m] ?? [])
      .filter((e) => {
        const age = now - Date.parse(e.recorded_at);
        return age >= 0 && age < 7 * DAY;
      })
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));

  const lines: DigestLine[] = [];
  const add = (metric: StandardMetric, text: string) => lines.push({ metric, label: metricLabel(metric), text });

  const sleep = week("sleep");
  const sleepAvg = avg(nums(sleep, "minutes"));
  if (sleepAvg !== null) add("sleep", `${sleep.length} gece, ortalama ${formatDuration(sleepAvg)}`);

  const activity = week("activity");
  const activeMin = nums(activity, "active_min").reduce((a, b) => a + b, 0);
  if (activity.length) add("activity", `${nf(0).format(activeMin)} dk hareket (haftalık hedef 150 dk)`);

  const sport = week("sport");
  const sportMin = nums(sport, "minutes").reduce((a, b) => a + b, 0);
  if (sport.length) add("sport", `${sport.length} antrenman, ${formatDuration(sportMin)}`);

  const bp = week("blood_pressure");
  const sys = avg(nums(bp, "systolic"));
  const dia = avg(nums(bp, "diastolic"));
  if (sys !== null && dia !== null) add("blood_pressure", `${bp.length} ölçüm, ortalama ${Math.round(sys)}/${Math.round(dia)} mmHg`);

  const sugar = week("blood_sugar");
  const sugarAvg = avg(nums(sugar, "mgdl"));
  if (sugarAvg !== null) add("blood_sugar", `${sugar.length} ölçüm, ortalama ${Math.round(sugarAvg)} mg/dL`);

  const weight = week("weight");
  const kg = nums(weight, "kg");
  if (kg.length >= 2) {
    const delta = Math.round((kg[kg.length - 1] - kg[0]) * 10) / 10;
    add("weight", `${nf(1).format(kg[0])} → ${nf(1).format(kg[kg.length - 1])} kg (${delta > 0 ? "+" : ""}${nf(1).format(delta)} kg)`);
  } else if (kg.length === 1) add("weight", `${nf(1).format(kg[0])} kg`);

  const heart = week("heart");
  const bpm = avg(nums(heart, "bpm"));
  if (bpm !== null) add("heart", `${heart.length} ölçüm, ortalama ${Math.round(bpm)} bpm`);

  const spo2 = week("spo2");
  const spo2Avg = avg(nums(spo2, "spo2"));
  if (spo2Avg !== null) add("spo2", `${spo2.length} ölçüm, ortalama %${Math.round(spo2Avg)}`);

  const resp = week("respiration");
  const respAvg = avg(nums(resp, "rpm"));
  if (respAvg !== null) add("respiration", `${resp.length} ölçüm, ortalama ${Math.round(respAvg)} /dk`);

  // The push: lifestyle numbers and a count of vital-sign entries, no vital values.
  const vitalCount = VITALS.reduce((sum, m) => sum + week(m).length, 0);
  const parts = [
    sleepAvg !== null ? `ort. ${formatDuration(sleepAvg)} uyku` : null,
    activity.length ? `${nf(0).format(activeMin)} dk hareket` : null,
    sport.length ? `${sport.length} antrenman` : null,
    vitalCount ? `${vitalCount} ölçüm kaydı` : null,
  ].filter((p): p is string => p !== null);

  return { lines, pushBody: parts.length ? `Bu hafta: ${parts.join(" · ")}. Ayrıntılar Yaver'de.` : null, hasData: lines.length > 0 };
}
