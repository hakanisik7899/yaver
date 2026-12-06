import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { todayLocal } from "@/lib/time";
import { newRecords, type SportRecord } from "./lifestyle";
import type { HealthEntryLike } from "./summary";
import { formatDuration, localToIso, metricDef, parseValues, STANDARD_METRICS, type EnabledMetric, type StandardMetric } from "./metrics";
import { MAX_REMINDERS, type Reminder } from "./reminders";
import { TIME_REGEX } from "@/lib/time";
import { HEALTH_CONSENT_VERSION, isConsentCurrent } from "./consent";
import { assess, type Assessment } from "./ranges";
import { formatHeadline } from "./metrics";

/** Shown to the model (and the user) while the module is off. */
export const CONSENT_REQUIRED = {
  consent_required: true,
  message:
    "Sağlık verilerini kaydetmek için önce açık rızan gerekiyor. Menüdeki Sağlık sayfasını aç ve rıza ver; sonra tekrar söyle.",
  url: "/saglik",
} as const;

export interface HealthProfile {
  height_cm: number | null;
  goal_weight_kg: number | null;
}

export async function hasHealthConsent(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("health_consents")
    .select("version")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  // A consent given for an older text does not count (see consent.ts).
  return isConsentCurrent(data as { version: number } | null);
}

export async function grantHealthConsent(userId: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("health_consents")
    .upsert({ user_id: userId, general_at: new Date().toISOString(), version: HEALTH_CONSENT_VERSION });
  if (error) throw error;
}

/** Withdraws consent and deletes every health row of the user. */
export async function revokeHealthConsent(userId: string): Promise<void> {
  const db = createAdminClient();
  // Data first: if the consent row went first and a later delete failed,
  // rows would be left behind without consent.
  for (const table of ["health_entries", "health_reminders", "health_profile", "health_consents"]) {
    const { error } = await db.from(table).delete().eq("user_id", userId);
    if (error) throw error;
  }
}

export async function getHealthProfile(userId: string): Promise<HealthProfile> {
  const { data, error } = await createAdminClient()
    .from("health_profile")
    .select("height_cm, goal_weight_kg")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  // numeric columns come back as numbers or strings depending on the driver.
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return { height_cm: num(data?.height_cm), goal_weight_kg: num(data?.goal_weight_kg) };
}

export async function saveHealthProfile(userId: string, p: HealthProfile): Promise<void> {
  const { error } = await createAdminClient()
    .from("health_profile")
    .upsert({ user_id: userId, ...p, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export type SavedEntry = { id: string; recorded_at: string; headline: string; assessment: Assessment | null };

export type AddEntryResult = { ok: true; entry: SavedEntry } | { ok: false; message: string };

/** Fields a caller may pass; each metric reads the ones it needs. */
export interface EntryInput {
  metric: EnabledMetric;
  values: Record<string, unknown>;
  /** YYYY-MM-DD and HH:MM in Türkiye time; default now. */
  date?: string;
  time?: string;
  note?: string;
  source: "manual" | "chat";
}

/** Validates and stores one measurement. Caller must have checked consent. */
export async function addHealthEntry(userId: string, input: EntryInput, now = new Date()): Promise<AddEntryResult> {
  const parsed = parseValues(input.metric, input.values);
  if (!parsed.ok) return { ok: false, message: parsed.message };

  let recordedAt = now.toISOString();
  if (input.metric === "cycle") {
    // A period is dated by its first day (start of that day, Türkiye time).
    const start = parsed.data.start as string;
    const end = parsed.data.end as string | undefined;
    if (start > todayLocal()) return { ok: false, message: "Başlangıç günü gelecekte olamaz." };
    if (end && end > todayLocal()) return { ok: false, message: "Bitiş günü gelecekte olamaz." };
    recordedAt = localToIso(start, "00:00");
    // Guard against logging the same period twice.
    const around = Date.parse(recordedAt);
    const { data: near, error: nearError } = await createAdminClient()
      .from("health_entries")
      .select("id")
      .eq("user_id", userId)
      .eq("metric", "cycle")
      .gte("recorded_at", new Date(around - 2 * 86_400_000).toISOString())
      .lte("recorded_at", new Date(around + 2 * 86_400_000).toISOString())
      .limit(1);
    if (nearError) throw nearError;
    if (near?.length) return { ok: false, message: "Bu tarihe yakın bir adet kaydın zaten var." };
  } else if (input.metric === "sleep") {
    // A night is dated by the wake-up: `date` is the wake-up day (default today).
    recordedAt = localToIso(input.date ?? todayLocal(), parsed.data.wake as string);
  } else if (input.date || input.time) {
    recordedAt = localToIso(input.date ?? todayLocal(), input.time ?? "12:00");
  }
  const t = Date.parse(recordedAt);
  if (Number.isNaN(t)) return { ok: false, message: "Tarih ya da saat geçersiz." };
  if (t > now.getTime() + 5 * 60_000) return { ok: false, message: "Gelecekteki bir ölçüm kaydedilemez." };
  if (t < now.getTime() - 366 * 86_400_000) return { ok: false, message: "Bir yıldan eski ölçümler kaydedilmez." };

  const { data, error } = await createAdminClient()
    .from("health_entries")
    .insert({
      user_id: userId,
      metric: input.metric,
      recorded_at: recordedAt,
      data: parsed.data,
      source: input.source,
      note: input.note?.trim().slice(0, 200) || null,
    })
    .select("id")
    .single();
  if (error) throw error;

  const profile = input.metric === "weight" ? await getHealthProfile(userId) : null;
  return {
    ok: true,
    entry: {
      id: data.id as string,
      recorded_at: recordedAt,
      headline: formatHeadline(input.metric, parsed.data),
      assessment: assess(input.metric, parsed.data, { heightCm: profile?.height_cm }),
    },
  };
}

export type StoredEntry = HealthEntryLike & { id: string; note: string | null; source: string };

/** Newest first. `days` limits how far back; the row cap keeps one request bounded. */
export async function listHealthEntries(userId: string, metric: EnabledMetric, days: number, limit = 200): Promise<StoredEntry[]> {
  metricDef(metric); // throws for an unknown metric
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await createAdminClient()
    .from("health_entries")
    .select("id, recorded_at, data, note, source")
    .eq("user_id", userId)
    .eq("metric", metric)
    .gte("recorded_at", since)
    .order("recorded_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as StoredEntry[];
}

/** Records a just-saved workout broke (it must beat an earlier one of the same kind). */
export async function newSportRecords(userId: string, entryId: string): Promise<SportRecord[]> {
  const all = await listHealthEntries(userId, "sport", 366, 500);
  const entry = all.find((e) => e.id === entryId);
  if (!entry) return [];
  return newRecords({ id: entry.id, recorded_at: entry.recorded_at, data: entry.data }, all.filter((e) => e.id !== entryId));
}

/** Closes a period that was logged with only its first day. Cycle entries only. */
export async function endCycleEntry(userId: string, entryId: string, end: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("health_entries")
    .select("data")
    .eq("id", entryId)
    .eq("user_id", userId)
    .eq("metric", "cycle")
    .maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, message: "Kayıt bulunamadı." };
  if (end > todayLocal()) return { ok: false, message: "Bitiş günü gelecekte olamaz." };

  const parsed = parseValues("cycle", { ...(data.data as Record<string, unknown>), end });
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const { error: updateError } = await db.from("health_entries").update({ data: parsed.data }).eq("id", entryId).eq("user_id", userId);
  if (updateError) throw updateError;
  return { ok: true };
}

/**
 * Deletes one entry for the chat tool. Cycle entries are excluded on purpose: the assistant
 * never touches them (the user deletes them on the cycle page, under RLS).
 */
export async function deleteHealthEntry(userId: string, entryId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("health_entries")
    .delete()
    .eq("id", entryId)
    .eq("user_id", userId)
    .neq("metric", "cycle")
    .select("id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

// ---- measurement reminders (Pro) ------------------------------------------------

export async function listReminders(userId: string): Promise<Reminder[]> {
  const { data, error } = await createAdminClient()
    .from("health_reminders")
    .select("id, metric, remind_time")
    .eq("user_id", userId)
    .order("remind_time", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Reminder[];
}

export async function addReminder(userId: string, metric: string, time: string): Promise<{ ok: true } | { ok: false; message: string }> {
  // The menstrual cycle is not in STANDARD_METRICS, so it can never get a reminder.
  if (!(STANDARD_METRICS as readonly string[]).includes(metric)) return { ok: false, message: "Bu başlık için hatırlatma kurulamaz." };
  if (!TIME_REGEX.test(time)) return { ok: false, message: "Saat geçersiz." };
  if ((await listReminders(userId)).length >= MAX_REMINDERS) return { ok: false, message: `En fazla ${MAX_REMINDERS} hatırlatma kurabilirsin.` };
  const { error } = await createAdminClient().from("health_reminders").insert({ user_id: userId, metric, remind_time: time });
  if (error?.code === "23505") return { ok: false, message: "Bu hatırlatma zaten var." };
  if (error) throw error;
  return { ok: true };
}

// ---- weekly digest and the morning line -----------------------------------------

/**
 * The last 7 days of every metric except the cycle (never read here) and the burnout answers
 * (not for the digest), in one query.
 */
export async function loadWeekEntries(userId: string, now = Date.now()): Promise<Partial<Record<StandardMetric, StoredEntry[]>>> {
  const { data, error } = await createAdminClient()
    .from("health_entries")
    .select("id, metric, recorded_at, data, note, source")
    .eq("user_id", userId)
    .neq("metric", "cycle")
    .neq("metric", "burnout")
    .gte("recorded_at", new Date(now - 7 * 86_400_000).toISOString())
    .order("recorded_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const out: Partial<Record<StandardMetric, StoredEntry[]>> = {};
  for (const row of (data ?? []) as (StoredEntry & { metric: StandardMetric })[]) (out[row.metric] ??= []).push(row);
  return out;
}

/**
 * One line for the morning card: last night's sleep and the 7-day blood pressure average. Built
 * here from stored numbers, never by the model, so none of it is sent to the AI provider.
 */
export async function healthBriefingLine(userId: string, now = Date.now()): Promise<string | null> {
  const [sleep, bp] = await Promise.all([listHealthEntries(userId, "sleep", 2, 5), listHealthEntries(userId, "blood_pressure", 7, 30)]);
  const parts: string[] = [];
  const night = sleep.find((e) => now - Date.parse(e.recorded_at) < 36 * 3_600_000 && typeof e.data.minutes === "number");
  if (night) parts.push(`Dün gece ${formatDuration(night.data.minutes as number)} uyudun`);
  const sys = bp.map((e) => e.data.systolic).filter((v): v is number => typeof v === "number");
  const dia = bp.map((e) => e.data.diastolic).filter((v): v is number => typeof v === "number");
  if (sys.length >= 2 && dia.length >= 2) {
    const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
    parts.push(`tansiyon ortalaman ${mean(sys)}/${mean(dia)} (7 gün)`);
  }
  return parts.length ? parts.join(" · ") : null;
}
