import "server-only";
import { z } from "zod";
import { loadBurnoutOverview } from "@/lib/health/burnout-data";
import {
  formatHeadline,
  LIFESTYLE_METRICS,
  metricDef,
  metricLabel,
  PRO_METRICS,
  SPORT_TYPES,
  STANDARD_METRICS,
  VITAL_METRICS,
  type StandardMetric,
} from "@/lib/health/metrics";
import {
  addHealthEntry,
  CONSENT_REQUIRED,
  deleteHealthEntry,
  getHealthProfile,
  hasHealthConsent,
  listHealthEntries,
  newSportRecords,
} from "@/lib/health/store";
import { summarize } from "@/lib/health/summary";
import { DATE_REGEX, TIME_REGEX } from "@/lib/time";
import { defineTool } from "../registry";

// Health data is special-category personal data. Every tool here:
//  - needs the user's explicit consent (given on /saglik) before touching data,
//  - keeps measurements out of audit_logs (redactAuditInput),
//  - reports facts and reference ranges, never a diagnosis.
// Logging is Yaver's own reversible data, so it runs at L4 like tasks.

// The menstrual cycle is deliberately not here: its data never goes through the chat (no tool can
// log, list, summarise or delete it). health.test.ts checks every tool schema for this.
const METRIC = z.enum(STANDARD_METRICS).describe("Which health metric");

/** What a Free user gets for the Pro-only burnout features (the Gmail text of PRO_ONLY_REASON would not fit). */
const PRO_REQUIRED = { pro_required: true, message: "Tükenmişlik göstergesi Pro planda. Ayrıntılar Planım sayfasında." } as const;

interface EntryFields {
  date?: string;
  time?: string;
  note?: string;
}

/** Saves one entry and shapes the tool result (shared by both logging tools). */
async function logEntry(userId: string, metric: StandardMetric, values: Record<string, unknown>, f: EntryFields) {
  if (!(await hasHealthConsent(userId))) return CONSENT_REQUIRED;
  const result = await addHealthEntry(userId, { metric, values, ...f, source: "chat" });
  if (!result.ok) return { saved: false, error: result.message };

  // Workouts: tell the model which personal records this one broke, so it can say so.
  const records = metric === "sport" ? await newSportRecords(userId, result.entry.id) : [];
  return {
    saved: true,
    entry_id: result.entry.id,
    metric,
    recorded_at: result.entry.recorded_at,
    value: result.entry.headline,
    // Weight cannot be judged without a height; tell the model what to suggest.
    assessment: result.entry.assessment ?? (metric === "weight" ? { note: "Boy girilmediği için VKİ hesaplanamadı; Sağlık sayfasından boyunu girebilir." } : null),
    ...(records.length ? { new_records: records.map((r) => `${r.label}: ${r.value}`) } : {}),
    disclaimer: "Bilgi amaçlıdır, tıbbi teşhis değildir.",
  };
}

export const logHealthEntry = defineTool({
  name: "log_health_entry",
  label: "Sağlık kaydı ekleme",
  description:
    "Saves a health measurement the user states (e.g. 'tansiyonum 13/8.5, nabzım 72', 'sabah kilom 74,5', " +
    "'açlık şekerim 98'). Runs immediately and can be undone with delete_health_entry. Pass only the fields " +
    "the metric needs; they are checked server-side and a Turkish error is returned for missing or implausible " +
    "values, which you relay and ask about. " +
    "blood_pressure: systolic + diastolic in mmHg, optional pulse and arm. Turkish people often say it in cmHg " +
    "('13/8', '12'ye 8', '14/9,5'): multiply by 10 (13/8 = 130/80, 14/9,5 = 140/95) and say so. " +
    "blood_sugar: glucose in mg/dL plus glucose_context (fasting = açlık, post_meal = yemekten 2 saat sonra, " +
    "random, bedtime); if the user does not say when they measured, ask. " +
    "weight: weight_kg, optional body_fat_pct. heart: bpm (resting pulse), optional hrv_ms. " +
    "spo2: spo2_pct. respiration: breaths_per_min. " +
    "Use date (YYYY-MM-DD) and time (HH:MM, Türkiye) only when the user names them; otherwise it is recorded as now. " +
    "The result contains the reference-range assessment: relay its label and advice, never make up your own " +
    "medical judgement.",
  kind: "write",
  autoByDefault: true,
  reversible: true,
  redactAuditInput: true,
  // Many optional fields (one per metric value): sent non-strict so the request stays under
  // the API's 24-optional-parameter limit for strict tools. zod still validates every call.
  strict: false,
  input: z.strictObject({
    metric: z.enum(VITAL_METRICS).describe("Which measurement"),
    systolic: z.number().optional().describe("Büyük tansiyon, mmHg (60-260)"),
    diastolic: z.number().optional().describe("Küçük tansiyon, mmHg (30-160)"),
    pulse: z.number().optional().describe("Pulse with a blood pressure reading, bpm"),
    arm: z.enum(["left", "right"]).optional(),
    glucose_mgdl: z.number().optional().describe("Kan şekeri, mg/dL (20-800)"),
    glucose_context: z.enum(["fasting", "post_meal", "random", "bedtime"]).optional(),
    weight_kg: z.number().optional().describe("Kilo, kg (20-400)"),
    body_fat_pct: z.number().optional().describe("Yağ oranı, % (2-70)"),
    bpm: z.number().optional().describe("Dinlenik nabız, bpm (25-220)"),
    hrv_ms: z.number().optional().describe("HRV, ms"),
    spo2_pct: z.number().optional().describe("SpO2, % (50-100)"),
    breaths_per_min: z.number().optional().describe("Dinlenikte nefes sayısı, 4-60"),
    date: z.string().regex(DATE_REGEX).optional().describe("YYYY-MM-DD, only if the user named a day"),
    time: z.string().regex(TIME_REGEX).optional().describe("HH:MM Türkiye time, only if the user named a time"),
    note: z.string().max(200).optional().describe("Short note the user wants kept"),
  }),
  summarize: (i) => `Sağlık kaydı eklendi (${metricLabel(i.metric)})`,
  async execute(ctx, i) {
    return logEntry(
      ctx.userId,
      i.metric,
      {
        systolic: i.systolic,
        diastolic: i.diastolic,
        pulse: i.pulse,
        arm: i.arm,
        mgdl: i.glucose_mgdl,
        context: i.glucose_context,
        kg: i.weight_kg,
        body_fat_pct: i.body_fat_pct,
        bpm: i.bpm,
        hrv_ms: i.hrv_ms,
        spo2: i.spo2_pct,
        rpm: i.breaths_per_min,
      },
      { date: i.date, time: i.time, note: i.note },
    );
  },
});

export const logLifestyleEntry = defineTool({
  name: "log_lifestyle_entry",
  label: "Uyku, aktivite ve spor kaydı ekleme",
  description:
    "Saves a night of sleep, a day's active minutes, or a workout the user tells you about. Runs immediately and " +
    "can be undone with delete_health_entry. Pass only the fields the metric needs; a Turkish error is returned for " +
    "missing or implausible values, which you relay and ask about. " +
    "sleep: sleep_bed and sleep_wake as HH:MM ('dün 23:30'da yattım, 7'de kalktım' = 23:30 and 07:00); the duration " +
    "is computed across midnight. `date` is the WAKE-UP day (default today). Add sleep_quality 1-5 and awakenings only " +
    "if the user gave them. " +
    "activity: active_minutes = minutes of moderate or vigorous activity (brisk walking counts; ordinary slow " +
    "walking does not), steps = the day's total step count if given; `date` is that day. " +
    "sport: sport_type, sport_minutes, optional sport_km and sport_kcal ('28 dakikada 5 km koştum'); `time` is when " +
    "it started if the user said. " +
    "When the result has new_records, congratulate the user briefly and name them. Never invent values.",
  kind: "write",
  autoByDefault: true,
  reversible: true,
  redactAuditInput: true,
  // Non-strict for the same reason as log_health_entry (see strict-budget.test.ts).
  strict: false,
  input: z.strictObject({
    metric: z.enum(LIFESTYLE_METRICS).describe("sleep, activity or sport"),
    sleep_bed: z.string().regex(TIME_REGEX).optional().describe("Bedtime HH:MM"),
    sleep_wake: z.string().regex(TIME_REGEX).optional().describe("Wake-up time HH:MM"),
    sleep_quality: z.number().optional().describe("Sleep quality 1 (very bad) to 5 (very good)"),
    awakenings: z.number().optional().describe("Times woken up in the night, 0-20"),
    active_minutes: z.number().optional().describe("Moderate/vigorous activity minutes, 1-1440"),
    steps: z.number().optional().describe("Step count for the day, 0-100000"),
    sport_type: z.enum(SPORT_TYPES).optional().describe("run, walk, cycle, swim, gym, yoga or other"),
    sport_minutes: z.number().optional().describe("Workout duration in minutes, 1-1440"),
    sport_km: z.number().optional().describe("Distance in km, 0.1-1000"),
    sport_kcal: z.number().optional().describe("Calories, 1-10000"),
    date: z.string().regex(DATE_REGEX).optional().describe("YYYY-MM-DD; for sleep the wake-up day"),
    time: z.string().regex(TIME_REGEX).optional().describe("HH:MM Türkiye time (not for sleep)"),
    note: z.string().max(200).optional().describe("Short note the user wants kept"),
  }),
  summarize: (i) => `Sağlık kaydı eklendi (${metricLabel(i.metric)})`,
  async execute(ctx, i) {
    return logEntry(
      ctx.userId,
      i.metric,
      {
        bed: i.sleep_bed,
        wake: i.sleep_wake,
        quality: i.sleep_quality,
        awakenings: i.awakenings,
        active_min: i.active_minutes,
        steps: i.steps,
        type: i.sport_type,
        minutes: i.sport_minutes,
        km: i.sport_km,
        kcal: i.sport_kcal,
      },
      { date: i.date, time: i.time, note: i.note },
    );
  },
});

export const listHealthEntriesTool = defineTool({
  name: "list_health_entries",
  label: "Sağlık kayıtlarını okuma",
  description:
    "Lists the user's logged measurements for one metric, newest first, with entry ids (needed to delete one). " +
    "Use for 'son tansiyon ölçümlerim', 'bu hafta kilom' or to find a record before deleting it. " +
    "For averages and trends use get_health_summary instead.",
  kind: "read",
  redactAuditInput: true,
  input: z.strictObject({
    metric: METRIC,
    days: z.number().int().min(1).max(365).describe("How many days back, 1-365; 30 is usual"),
  }),
  summarize: (i) => `Sağlık kayıtları okundu (${metricLabel(i.metric)})`,
  async execute(ctx, i) {
    if ((PRO_METRICS as readonly string[]).includes(i.metric) && ctx.plan !== "pro") return PRO_REQUIRED;
    if (!(await hasHealthConsent(ctx.userId))) return CONSENT_REQUIRED;
    const rows = (await listHealthEntries(ctx.userId, i.metric, i.days)).slice(0, 60);
    return {
      metric: i.metric,
      count: rows.length,
      entries: rows.map((r) => ({
        entry_id: r.id,
        recorded_at: r.recorded_at,
        value: formatHeadline(i.metric, r.data),
        note: r.note,
      })),
    };
  },
});

export const getHealthSummary = defineTool({
  name: "get_health_summary",
  label: "Sağlık özetini okuma",
  description:
    "Computed summary for one metric: latest reading with its reference-range assessment, 7- and 30-day " +
    "averages, min/max, trend versus the previous week, and whether the last readings were all outside the " +
    "normal range (sustained). Use for 'tansiyonum nasıl gidiyor', 'kilom ne durumda'. Quote the numbers as " +
    "returned; never recalculate or invent values. Relay assessment labels and advice, never diagnose, and name " +
    "112 whenever the assessment level is 'emergency'.",
  kind: "read",
  redactAuditInput: true,
  input: z.strictObject({ metric: METRIC }),
  summarize: (i) => `Sağlık özeti okundu (${metricLabel(i.metric)})`,
  async execute(ctx, i) {
    if ((PRO_METRICS as readonly string[]).includes(i.metric) && ctx.plan !== "pro") return PRO_REQUIRED;
    if (!(await hasHealthConsent(ctx.userId))) return CONSENT_REQUIRED;
    const [entries, profile] = await Promise.all([
      listHealthEntries(ctx.userId, i.metric, 60),
      i.metric === "weight" ? getHealthProfile(ctx.userId) : Promise.resolve(null),
    ]);
    const s = summarize(i.metric, entries, Date.now(), { heightCm: profile?.height_cm });
    return {
      metric: i.metric,
      unit: metricDef(i.metric).unit,
      ...s,
      goal_weight_kg: profile?.goal_weight_kg ?? null,
      height_cm: profile?.height_cm ?? null,
      reference: metricDef(i.metric).reference,
      disclaimer: "Bilgi amaçlıdır, tıbbi teşhis değildir.",
    };
  },
});

export const getBurnoutOverview = defineTool({
  name: "get_burnout_overview",
  label: "Tükenmişlik özetini okuma",
  description:
    "Work-load picture (Pro only): the user's latest weekly self-assessment, their sleep over the last week and how " +
    "heavy their calendar was (hours of meetings, evening and weekend events; titles are never read). Use it when " +
    "the user asks how their workload or stress is, whether they are overworked or close to burnout, or for advice on " +
    "resting. The result lists plain factors with advice and says what data is missing (e.g. no self-assessment this " +
    "fortnight: tell them they can fill the weekly questions on the Sağlık page, Tükenmişlik card). Present the " +
    "factors in your own warm words and quote the numbers as returned. This is a load indicator, never a diagnosis: " +
    "never say the user has or has not got burnout or depression. When the level is 'consult', suggest gently that " +
    "they talk to a doctor or a mental health professional, and mention 112 for an emergency.",
  kind: "read",
  redactAuditInput: true,
  input: z.strictObject({}),
  summarize: () => "Tükenmişlik özeti okundu",
  async execute(ctx) {
    if (ctx.plan !== "pro") return PRO_REQUIRED;
    if (!(await hasHealthConsent(ctx.userId))) return CONSENT_REQUIRED;
    const report = await loadBurnoutOverview(ctx.userId);
    return { ...report, disclaimer: "Bilgi amaçlıdır, tıbbi teşhis değildir." };
  },
});

export const deleteHealthEntryTool = defineTool({
  name: "delete_health_entry",
  label: "Sağlık kaydı silme",
  description:
    "Deletes one logged measurement (e.g. a wrong entry). Always goes to the user's approval first. " +
    "Get entry_id from list_health_entries or from log_health_entry's result; never guess it. " +
    "Tell the user it is waiting in 'Onay bekleyenler'.",
  kind: "write",
  redactAuditInput: true,
  input: z.strictObject({ entry_id: z.uuid().describe("Id from list_health_entries") }),
  summarize: () => "Sağlık kaydı silinecek",
  async execute(ctx, i) {
    if (!(await deleteHealthEntry(ctx.userId, i.entry_id))) throw new Error("Kayıt bulunamadı.");
    return { deleted: true };
  },
});
