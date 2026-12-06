/** Health metrics: what is stored for each, how it is validated and shown (pure). */
import { z } from "zod";

export const HEALTH_METRICS = [
  "heart",
  "sport",
  "sleep",
  "spo2",
  "weight",
  "blood_pressure",
  "blood_sugar",
  "burnout",
  "respiration",
  "activity",
  "cycle",
] as const;
export type HealthMetric = (typeof HEALTH_METRICS)[number];

/** Metrics that can be logged today (phase S1); the rest are planned. */
export const ENABLED_METRICS = ["blood_pressure", "blood_sugar", "weight", "heart", "spo2", "respiration"] as const;
export type EnabledMetric = (typeof ENABLED_METRICS)[number];

export function isEnabledMetric(m: string): m is EnabledMetric {
  return (ENABLED_METRICS as readonly string[]).includes(m);
}

/** Planned metrics, shown as "coming soon" on the health page. */
export const COMING_METRICS: { metric: HealthMetric; label: string }[] = [
  { metric: "sleep", label: "Uyku Takibi" },
  { metric: "activity", label: "Etkili Aktivite" },
  { metric: "sport", label: "Spor Rekoru" },
  { metric: "burnout", label: "Tükenmişlik" },
  { metric: "cycle", label: "Adet Döngüsü" },
];

export const GLUCOSE_CONTEXTS = ["fasting", "post_meal", "random", "bedtime"] as const;
export type GlucoseContext = (typeof GLUCOSE_CONTEXTS)[number];
export const GLUCOSE_CONTEXT_LABEL: Record<GlucoseContext, string> = {
  fasting: "Açlık",
  post_meal: "Tokluk (2 saat)",
  random: "Rastgele",
  bedtime: "Yatmadan önce",
};

export const ARM_LABEL = { left: "Sol kol", right: "Sağ kol" } as const;

/** One input in the entry form. */
export interface FieldDef {
  key: string;
  label: string;
  unit?: string;
  type: "number" | "select";
  min?: number;
  max?: number;
  step?: number;
  optional?: boolean;
  options?: { value: string; label: string }[];
}

/** A numeric series drawn on the chart and averaged in the summary. */
export interface SeriesDef {
  key: string;
  label: string;
  /** Decimals shown for averages. */
  decimals: number;
}

export interface MetricDef {
  label: string;
  unit: string;
  schema: z.ZodType<Record<string, unknown>>;
  fields: FieldDef[];
  /** First series is the primary one (trend, min/max). */
  series: SeriesDef[];
  /** Short reference text under the chart. */
  reference: string;
}

const num = (min: number, max: number) => z.number().min(min).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

const ENABLED_DEFS: Record<EnabledMetric, MetricDef> = {
  blood_pressure: {
    label: "Tansiyon",
    unit: "mmHg",
    schema: z
      .strictObject({
        systolic: int(60, 260),
        diastolic: int(30, 160),
        pulse: int(25, 220).optional(),
        arm: z.enum(["left", "right"]).optional(),
      })
      .refine((v) => v.systolic > v.diastolic, { message: "Büyük tansiyon küçükten yüksek olmalı." }),
    fields: [
      { key: "systolic", label: "Büyük tansiyon", unit: "mmHg", type: "number", min: 60, max: 260, step: 1 },
      { key: "diastolic", label: "Küçük tansiyon", unit: "mmHg", type: "number", min: 30, max: 160, step: 1 },
      { key: "pulse", label: "Nabız", unit: "bpm", type: "number", min: 25, max: 220, step: 1, optional: true },
      {
        key: "arm",
        label: "Kol",
        type: "select",
        optional: true,
        options: [
          { value: "left", label: ARM_LABEL.left },
          { value: "right", label: ARM_LABEL.right },
        ],
      },
    ],
    series: [
      { key: "systolic", label: "Büyük", decimals: 0 },
      { key: "diastolic", label: "Küçük", decimals: 0 },
    ],
    reference: "Avrupa (ESC/ESH) sınıflaması: 120/80 altı optimal, 140/90 ve üzeri hipertansiyon aralığı.",
  },
  blood_sugar: {
    label: "Kan Şekeri",
    unit: "mg/dL",
    schema: z.strictObject({ mgdl: int(20, 800), context: z.enum(GLUCOSE_CONTEXTS) }),
    fields: [
      { key: "mgdl", label: "Kan şekeri", unit: "mg/dL", type: "number", min: 20, max: 800, step: 1 },
      {
        key: "context",
        label: "Ne zaman ölçtün?",
        type: "select",
        options: GLUCOSE_CONTEXTS.map((c) => ({ value: c, label: GLUCOSE_CONTEXT_LABEL[c] })),
      },
    ],
    series: [{ key: "mgdl", label: "Kan şekeri", decimals: 0 }],
    reference: "Açlıkta 70–99 mg/dL, yemekten 2 saat sonra 140 altı normal kabul edilir (ADA). Diyabet tanın varsa hedefini doktorunla belirle.",
  },
  weight: {
    label: "Kilo",
    unit: "kg",
    schema: z.strictObject({ kg: num(20, 400), body_fat_pct: num(2, 70).optional() }),
    fields: [
      { key: "kg", label: "Kilo", unit: "kg", type: "number", min: 20, max: 400, step: 0.1 },
      { key: "body_fat_pct", label: "Yağ oranı", unit: "%", type: "number", min: 2, max: 70, step: 0.1, optional: true },
    ],
    series: [{ key: "kg", label: "Kilo", decimals: 1 }],
    reference: "Vücut kitle indeksi (VKİ) için boyunu gir: 18,5–24,9 normal kabul edilir (DSÖ).",
  },
  heart: {
    label: "Kalp Sağlığı",
    unit: "bpm",
    schema: z.strictObject({ bpm: int(25, 220), hrv_ms: num(1, 300).optional() }),
    fields: [
      { key: "bpm", label: "Dinlenik nabız", unit: "bpm", type: "number", min: 25, max: 220, step: 1 },
      { key: "hrv_ms", label: "Kalp atış değişkenliği (HRV)", unit: "ms", type: "number", min: 1, max: 300, step: 1, optional: true },
    ],
    series: [{ key: "bpm", label: "Nabız", decimals: 0 }],
    reference: "Yetişkinlerde dinlenik nabız genelde 60–100; düzenli spor yapanlarda daha düşük olabilir. HRV kişiden kişiye çok değişir, yorumlanmaz.",
  },
  spo2: {
    label: "Kan Oksijeni",
    unit: "%",
    schema: z.strictObject({ spo2: int(50, 100) }),
    fields: [{ key: "spo2", label: "Oksijen doygunluğu (SpO₂)", unit: "%", type: "number", min: 50, max: 100, step: 1 }],
    series: [{ key: "spo2", label: "SpO₂", decimals: 0 }],
    reference: "95 ve üzeri normal kabul edilir. Kronik akciğer hastalığın varsa hedefini doktorunla belirle.",
  },
  respiration: {
    label: "Solunum Hızı",
    unit: "/dk",
    schema: z.strictObject({ rpm: int(4, 60) }),
    fields: [{ key: "rpm", label: "Dinlenikte nefes sayısı", unit: "/dk", type: "number", min: 4, max: 60, step: 1 }],
    series: [{ key: "rpm", label: "Nefes / dk", decimals: 0 }],
    reference: "Yetişkinde dinlenikte dakikada 12–20 nefes normal kabul edilir.",
  },
};

export function metricDef(metric: EnabledMetric): MetricDef {
  return ENABLED_DEFS[metric];
}

export function metricLabel(metric: string): string {
  return isEnabledMetric(metric) ? ENABLED_DEFS[metric].label : (COMING_METRICS.find((m) => m.metric === metric)?.label ?? metric);
}

export type ParsedValues = { ok: true; data: Record<string, unknown> } | { ok: false; message: string };

/** Validates the fields a metric needs; ignores anything else in `raw`. Messages are Turkish. */
export function parseValues(metric: EnabledMetric, raw: Record<string, unknown>): ParsedValues {
  const def = ENABLED_DEFS[metric];
  const pick: Record<string, unknown> = {};
  for (const f of def.fields) {
    const v = raw[f.key];
    if (v !== undefined && v !== null && v !== "") pick[f.key] = v;
  }
  const parsed = def.schema.safeParse(pick);
  if (parsed.success) return { ok: true, data: parsed.data };

  const issue = parsed.error.issues[0];
  const key = String(issue?.path[0] ?? "");
  const field = def.fields.find((f) => f.key === key);
  if (!field) return { ok: false, message: issue?.message ?? "Geçersiz değer." };
  if (pick[key] === undefined) return { ok: false, message: `${field.label} gerekli.` };
  if (field.type === "number") {
    const range = field.min !== undefined && field.max !== undefined ? ` (${field.min}–${field.max}${field.unit ? " " + field.unit : ""})` : "";
    return { ok: false, message: `${field.label} geçerli bir sayı olmalı${range}.` };
  }
  return { ok: false, message: `${field.label} geçersiz.` };
}

const nf = (digits: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** The value as shown to the user, e.g. "120/80 mmHg" or "98 mg/dL (açlık)". */
export function formatHeadline(metric: EnabledMetric, data: Record<string, unknown>): string {
  const n = (k: string, digits = 0) => (typeof data[k] === "number" ? nf(digits).format(data[k] as number) : "?");
  switch (metric) {
    case "blood_pressure":
      return `${n("systolic")}/${n("diastolic")} mmHg`;
    case "blood_sugar": {
      const ctx = GLUCOSE_CONTEXT_LABEL[data.context as GlucoseContext];
      return `${n("mgdl")} mg/dL${ctx ? ` (${ctx.toLowerCase()})` : ""}`;
    }
    case "weight":
      return `${n("kg", 1)} kg`;
    case "heart":
      return `${n("bpm")} bpm`;
    case "spo2":
      return `%${n("spo2")}`;
    case "respiration":
      return `${n("rpm")} /dk`;
  }
}

/** "2026-12-06" + "08:30" (Türkiye) -> ISO instant. */
export function localToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+03:00`).toISOString();
}
