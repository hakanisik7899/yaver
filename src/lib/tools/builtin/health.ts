import "server-only";
import { z } from "zod";
import { ENABLED_METRICS, formatHeadline, metricDef, metricLabel } from "@/lib/health/metrics";
import {
  addHealthEntry,
  CONSENT_REQUIRED,
  deleteHealthEntry,
  getHealthProfile,
  hasHealthConsent,
  listHealthEntries,
} from "@/lib/health/store";
import { summarize } from "@/lib/health/summary";
import { DATE_REGEX, TIME_REGEX } from "@/lib/time";
import { defineTool } from "../registry";

// Health data is special-category personal data. Every tool here:
//  - needs the user's explicit consent (given on /saglik) before touching data,
//  - keeps measurements out of audit_logs (redactAuditInput),
//  - reports facts and reference ranges, never a diagnosis.
// Logging is Yaver's own reversible data, so it runs at L4 like tasks.

const METRIC = z.enum(ENABLED_METRICS).describe("Which measurement");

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
    metric: METRIC,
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
    if (!(await hasHealthConsent(ctx.userId))) return CONSENT_REQUIRED;
    const result = await addHealthEntry(ctx.userId, {
      metric: i.metric,
      values: {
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
      date: i.date,
      time: i.time,
      note: i.note,
      source: "chat",
    });
    if (!result.ok) return { saved: false, error: result.message };
    return {
      saved: true,
      entry_id: result.entry.id,
      metric: i.metric,
      recorded_at: result.entry.recorded_at,
      value: result.entry.headline,
      // Weight cannot be judged without a height; tell the model what to suggest.
      assessment: result.entry.assessment ?? (i.metric === "weight" ? { note: "Boy girilmediği için VKİ hesaplanamadı; Sağlık sayfasından boyunu girebilir." } : null),
      disclaimer: "Bilgi amaçlıdır, tıbbi teşhis değildir.",
    };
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
