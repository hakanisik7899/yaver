import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { HealthEntryLike } from "./summary";
import { localToIso, metricDef, parseValues, type EnabledMetric } from "./metrics";
import { assess, type Assessment } from "./ranges";
import { formatHeadline } from "./metrics";

/** Bump when the consent text on /saglik changes. */
export const HEALTH_CONSENT_VERSION = 1;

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
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return !!data;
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
  for (const table of ["health_entries", "health_profile", "health_consents"]) {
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
  if (input.date || input.time) {
    const date = input.date ?? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(now);
    recordedAt = localToIso(date, input.time ?? "12:00");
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

export async function deleteHealthEntry(userId: string, entryId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("health_entries")
    .delete()
    .eq("id", entryId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
