/** Health metrics: what is stored for each, how it is validated and shown (pure). */
import { z } from "zod";
import { DATE_REGEX, TIME_REGEX } from "../time";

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

/**
 * Every enabled metric except the menstrual cycle. Chat tools and the generic entry form accept only
 * these: cycle data has its own page and is never part of the chat, so the model can neither log,
 * read nor delete it (enforced by tests on the tool schemas).
 */
export const STANDARD_METRICS = ["blood_pressure", "blood_sugar", "weight", "heart", "spo2", "respiration", "sleep", "activity", "sport", "burnout"] as const;
export type StandardMetric = (typeof STANDARD_METRICS)[number];

/** Every metric the module can track today. */
export const ENABLED_METRICS = [...STANDARD_METRICS, "cycle"] as const;
export type EnabledMetric = (typeof ENABLED_METRICS)[number];

/** Measurements taken with a device or by hand: logged with log_health_entry. */
export const VITAL_METRICS = ["blood_pressure", "blood_sugar", "weight", "heart", "spo2", "respiration"] as const;
/** Sleep, activity and workouts: logged with log_lifestyle_entry. */
export const LIFESTYLE_METRICS = ["sleep", "activity", "sport"] as const;

export function isEnabledMetric(m: string): m is EnabledMetric {
  return (ENABLED_METRICS as readonly string[]).includes(m);
}

/** Planned metrics, shown as "coming soon" on the health page. */
export const COMING_METRICS: { metric: HealthMetric; label: string }[] = [];

/** Pro only: the self-assessment and the load indicator built on it. */
export const PRO_METRICS: readonly EnabledMetric[] = ["burnout"];

export const GLUCOSE_CONTEXTS = ["fasting", "post_meal", "random", "bedtime"] as const;
export type GlucoseContext = (typeof GLUCOSE_CONTEXTS)[number];
export const GLUCOSE_CONTEXT_LABEL: Record<GlucoseContext, string> = {
  fasting: "Açlık",
  post_meal: "Tokluk (2 saat)",
  random: "Rastgele",
  bedtime: "Yatmadan önce",
};

export const ARM_LABEL = { left: "Sol kol", right: "Sağ kol" } as const;

export const SPORT_TYPES = ["run", "walk", "cycle", "swim", "gym", "yoga", "other"] as const;
export type SportType = (typeof SPORT_TYPES)[number];
export const SPORT_TYPE_LABEL: Record<SportType, string> = {
  run: "Koşu",
  walk: "Yürüyüş",
  cycle: "Bisiklet",
  swim: "Yüzme",
  gym: "Spor salonu",
  yoga: "Yoga / Pilates",
  other: "Diğer",
};

export const FLOW_LEVELS = ["light", "medium", "heavy"] as const;
export const FLOW_LABEL: Record<(typeof FLOW_LEVELS)[number], string> = { light: "Hafif", medium: "Orta", heavy: "Yoğun" };

export const CYCLE_SYMPTOMS = ["cramps", "headache", "mood", "bloating", "fatigue", "backache", "nausea", "tender", "acne"] as const;
export type CycleSymptom = (typeof CYCLE_SYMPTOMS)[number];
export const CYCLE_SYMPTOM_LABEL: Record<CycleSymptom, string> = {
  cramps: "Kramp",
  headache: "Baş ağrısı",
  mood: "Ruh hali değişimi",
  bloating: "Şişkinlik",
  fatigue: "Yorgunluk",
  backache: "Bel ağrısı",
  nausea: "Bulantı",
  tender: "Göğüs hassasiyeti",
  acne: "Akne",
};

/** The five weekly burnout questions. `good`: a high answer means less load. */
export const BURNOUT_QUESTIONS = [
  { key: "energy", label: "Bu hafta enerjim", low: "Çok düşük", high: "Çok yüksek", good: true },
  { key: "motivation", label: "Motivasyonum", low: "Çok düşük", high: "Çok yüksek", good: true },
  { key: "fatigue", label: "Zihinsel yorgunluğum", low: "Hiç", high: "Çok fazla", good: false },
  { key: "detachment", label: "İşten uzaklaşma, bıkkınlık hissim", low: "Hiç", high: "Çok fazla", good: false },
  { key: "rest", label: "Uykum dinlendirici", low: "Hiç", high: "Çok", good: true },
] as const;

/** 0 (no load) to 100, from the five answers (1 to 5 each). Own scale, not a clinical instrument. */
export function burnoutScore(a: Record<string, unknown>): number | null {
  let total = 0;
  for (const q of BURNOUT_QUESTIONS) {
    const v = a[q.key];
    if (typeof v !== "number" || v < 1 || v > 5) return null;
    total += q.good ? 5 - v : v - 1;
  }
  return Math.round((total / (BURNOUT_QUESTIONS.length * 4)) * 100);
}

export const SLEEP_QUALITY_LABEL: Record<number, string> = { 1: "Çok kötü", 2: "Kötü", 3: "Orta", 4: "İyi", 5: "Çok iyi" };

/** One input in the entry form. */
export interface FieldDef {
  key: string;
  label: string;
  unit?: string;
  type: "number" | "select" | "time" | "date" | "multi";
  /** Derived from the other fields (see MetricDef.derive): validated and stored, not asked in the form. */
  hidden?: boolean;
  /** A select whose option values are numbers ("4" in the form, 4 when stored). */
  numeric?: boolean;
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
  /** Stored value divided by this for display and charts (sleep: minutes stored, hours shown). */
  divisor?: number;
  /** false: averaged but not drawn (a second scale such as steps never shares an axis). */
  chart?: boolean;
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
  /** Adds values computed from the input (e.g. sleep minutes from bed and wake time) before validation. */
  derive?: (raw: Record<string, unknown>) => Record<string, unknown>;
}

/** Days of a period from its first to its last day, both counted. */
function periodDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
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
  sleep: {
    label: "Uyku Takibi",
    unit: "saat",
    schema: z.strictObject({
      bed: z.string().regex(TIME_REGEX),
      wake: z.string().regex(TIME_REGEX),
      minutes: int(30, 960),
      quality: int(1, 5).optional(),
      awakenings: int(0, 20).optional(),
    }),
    fields: [
      { key: "bed", label: "Yatış saati", type: "time" },
      { key: "wake", label: "Kalkış saati", type: "time" },
      { key: "minutes", label: "Uyku süresi", unit: "dk", type: "number", min: 30, max: 960, step: 1, hidden: true },
      {
        key: "quality",
        label: "Uyku kalitesi",
        type: "select",
        numeric: true,
        optional: true,
        options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} · ${SLEEP_QUALITY_LABEL[n]}` })),
      },
      { key: "awakenings", label: "Gece uyanma sayısı", type: "number", min: 0, max: 20, step: 1, optional: true },
    ],
    series: [{ key: "minutes", label: "Uyku süresi", decimals: 1, divisor: 60 }],
    reference: "Yetişkinler için önerilen uyku süresi gecede 7–9 saattir. Düzenli yatış saati de süre kadar önemlidir.",
    // Bed and wake times are asked; the duration (across midnight) is computed.
    derive: (raw) => {
      const mins = (v: unknown) => (typeof v === "string" && TIME_REGEX.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : null);
      const bed = mins(raw.bed);
      const wake = mins(raw.wake);
      return bed === null || wake === null ? raw : { ...raw, minutes: (wake - bed + 1440) % 1440 };
    },
  },
  activity: {
    label: "Etkili Aktivite",
    unit: "dk",
    schema: z.strictObject({ active_min: int(1, 1440), steps: int(0, 100000).optional() }),
    fields: [
      { key: "active_min", label: "Orta/yüksek tempolu hareket", unit: "dk", type: "number", min: 1, max: 1440, step: 1 },
      { key: "steps", label: "Adım sayısı (günün toplamı)", type: "number", min: 0, max: 100000, step: 1, optional: true },
    ],
    series: [
      { key: "active_min", label: "Hareket (dk)", decimals: 0 },
      { key: "steps", label: "Adım", decimals: 0, chart: false },
    ],
    reference: "DSÖ, yetişkinler için haftada en az 150 dakika orta tempolu (ya da 75 dakika yüksek tempolu) hareket önerir; tempolu yürüyüş orta tempoya girer.",
  },
  sport: {
    label: "Spor Rekoru",
    unit: "dk",
    schema: z.strictObject({
      type: z.enum(SPORT_TYPES),
      minutes: int(1, 1440),
      km: num(0.1, 1000).optional(),
      kcal: int(1, 10000).optional(),
    }),
    fields: [
      {
        key: "type",
        label: "Spor türü",
        type: "select",
        options: SPORT_TYPES.map((t) => ({ value: t, label: SPORT_TYPE_LABEL[t] })),
      },
      { key: "minutes", label: "Süre", unit: "dk", type: "number", min: 1, max: 1440, step: 1 },
      { key: "km", label: "Mesafe", unit: "km", type: "number", min: 0.1, max: 1000, step: 0.1, optional: true },
      { key: "kcal", label: "Kalori", unit: "kcal", type: "number", min: 1, max: 10000, step: 1, optional: true },
    ],
    series: [{ key: "minutes", label: "Süre (dk)", decimals: 0 }],
    reference: "Rekorlar, her spor türü için kaydettiğin en uzun süre, en uzun mesafe ve en iyi tempodan hesaplanır.",
  },
  cycle: {
    label: "Adet Döngüsü",
    unit: "gün",
    schema: z
      .strictObject({
        start: z.string().regex(DATE_REGEX),
        end: z.string().regex(DATE_REGEX).optional(),
        flow: z.enum(FLOW_LEVELS).optional(),
        symptoms: z.array(z.enum(CYCLE_SYMPTOMS)).max(CYCLE_SYMPTOMS.length).optional(),
      })
      .refine((v) => !v.end || v.end >= v.start, { message: "Bitiş günü başlangıçtan önce olamaz." })
      .refine((v) => !v.end || periodDays(v.start, v.end) <= 14, { message: "Adet süresi en fazla 14 gün olabilir." }),
    fields: [
      { key: "start", label: "Başlangıç günü", type: "date" },
      { key: "end", label: "Bitiş günü", type: "date", optional: true },
      {
        key: "flow",
        label: "Akış",
        type: "select",
        optional: true,
        options: FLOW_LEVELS.map((f) => ({ value: f, label: FLOW_LABEL[f] })),
      },
      {
        key: "symptoms",
        label: "Belirtiler",
        type: "multi",
        optional: true,
        options: CYCLE_SYMPTOMS.map((x) => ({ value: x, label: CYCLE_SYMPTOM_LABEL[x] })),
      },
    ],
    // No numeric series: cycle lengths come from the gaps between starts (see cycle.ts).
    series: [],
    reference: "Yetişkinlerde döngü genelde 21–35 gün, adet 2–7 gün sürer. Tahminler yaklaşıktır; doğurganlık ya da korunma amacıyla kullanılmamalıdır.",
  },
  burnout: {
    label: "Tükenmişlik",
    unit: "puan",
    schema: z.strictObject({
      energy: int(1, 5),
      motivation: int(1, 5),
      fatigue: int(1, 5),
      detachment: int(1, 5),
      rest: int(1, 5),
      score: int(0, 100),
    }),
    fields: [
      ...BURNOUT_QUESTIONS.map((q) => ({
        key: q.key,
        label: q.label,
        type: "select" as const,
        numeric: true,
        options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: n === 1 ? `1 · ${q.low}` : n === 5 ? `5 · ${q.high}` : String(n) })),
      })),
      { key: "score", label: "Yük puanı", type: "number" as const, min: 0, max: 100, step: 1, hidden: true },
    ],
    series: [{ key: "score", label: "Yük puanı", decimals: 0 }],
    reference:
      "Yük puanı, bu hafta verdiğin beş yanıttan hesaplanır (0 = yük yok, 100 = çok yüksek). Kendi ölçeğimizdir; Maslach gibi klinik bir ölçek ya da tanı değildir.",
    derive: (raw) => {
      // The form sends strings ("4"); the chat sends numbers.
      const nums = Object.fromEntries(BURNOUT_QUESTIONS.map((q) => [q.key, Number(raw[q.key])]));
      const score = burnoutScore(nums);
      return score === null ? raw : { ...raw, ...nums, score };
    },
  },
};

export function metricDef(metric: EnabledMetric): MetricDef {
  return ENABLED_DEFS[metric];
}

export function metricLabel(metric: string): string {
  return isEnabledMetric(metric) ? ENABLED_DEFS[metric].label : (COMING_METRICS.find((m) => m.metric === metric)?.label ?? metric);
}

/**
 * Turns the strings a form sends into the types the schema expects: number inputs and numeric
 * selects become numbers (a comma is accepted as the decimal mark), empty values are dropped.
 */
export function coerceFormValues(metric: EnabledMetric, raw: Record<string, string | number>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of ENABLED_DEFS[metric].fields) {
    const v = raw[f.key];
    if (v === undefined || v === "") continue;
    out[f.key] = f.type === "number" || (f.type === "select" && f.numeric) ? Number(String(v).replace(",", ".")) : v;
  }
  return out;
}

export type ParsedValues = { ok: true; data: Record<string, unknown> } | { ok: false; message: string };

/** Validates the fields a metric needs; ignores anything else in `raw`. Messages are Turkish. */
export function parseValues(metric: EnabledMetric, raw: Record<string, unknown>): ParsedValues {
  const def = ENABLED_DEFS[metric];
  const source = def.derive ? def.derive(raw) : raw;
  const pick: Record<string, unknown> = {};
  for (const f of def.fields) {
    const v = source[f.key];
    if (v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0)) pick[f.key] = v;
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

/** 450 -> "7 sa 30 dk"; 45 -> "45 dk". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} dk`;
  return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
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
    case "sleep":
      return `${typeof data.minutes === "number" ? formatDuration(data.minutes) : "?"} (${String(data.bed)}–${String(data.wake)})`;
    case "activity":
      return `${n("active_min")} dk hareket${typeof data.steps === "number" ? ` · ${n("steps")} adım` : ""}`;
    case "burnout":
      return `Yük puanı ${n("score")}/100`;
    case "cycle": {
      const day = (d: unknown) =>
        typeof d === "string" ? new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${d}T00:00:00Z`)) : "?";
      const days = typeof data.start === "string" && typeof data.end === "string" ? ` · ${periodDays(data.start, data.end)} gün` : " · devam ediyor";
      return `${day(data.start)}${days}`;
    }
    case "sport": {
      const type = SPORT_TYPE_LABEL[data.type as SportType] ?? "Spor";
      const parts = [type, typeof data.km === "number" ? `${n("km", 1)} km` : null, typeof data.minutes === "number" ? formatDuration(data.minutes) : null];
      return parts.filter(Boolean).join(" · ");
    }
  }
}

/** "2026-12-06" + "08:30" (Türkiye) -> ISO instant. */
export function localToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+03:00`).toISOString();
}
