"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CYCLE_SYMPTOMS, FLOW_LEVELS, metricDef, STANDARD_METRICS } from "@/lib/health/metrics";
import {
  addHealthEntry,
  endCycleEntry,
  grantHealthConsent,
  hasHealthConsent,
  revokeHealthConsent,
  saveHealthProfile,
} from "@/lib/health/store";
import { createClient } from "@/lib/supabase/server";
import { DATE_REGEX, TIME_REGEX, todayLocal } from "@/lib/time";

// Direct user actions from the health pages (not the agent, so no audit entry).
// Every write checks consent; deleting uses the user's own session under RLS.

async function currentUserId(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) throw new Error("unauthorized");
  return id;
}

function refresh() {
  revalidatePath("/saglik", "layout");
  revalidatePath("/trust");
}

export async function giveHealthConsent() {
  await grantHealthConsent(await currentUserId());
  refresh();
  return { ok: true as const };
}

/** Withdraws consent and deletes all health data. */
export async function withdrawHealthConsent() {
  await revokeHealthConsent(await currentUserId());
  refresh();
  return { ok: true as const };
}

const NewEntry = z.object({
  metric: z.enum(STANDARD_METRICS),
  values: z.record(z.string(), z.union([z.string(), z.number()])),
  date: z.string().regex(DATE_REGEX).optional(),
  time: z.string().regex(TIME_REGEX).optional(),
  note: z.string().max(200).optional(),
});

export async function addHealthEntryAction(input: unknown) {
  const parsed = NewEntry.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "Ölçüm bilgileri geçersiz." };
  const userId = await currentUserId();
  if (!(await hasHealthConsent(userId))) return { ok: false as const, message: "Önce sağlık verileri için onay vermelisin." };

  // The form sends strings; numeric fields become numbers, empty ones are dropped.
  const values: Record<string, unknown> = {};
  for (const f of metricDef(parsed.data.metric).fields) {
    const raw = parsed.data.values[f.key];
    if (raw === undefined || raw === "") continue;
    values[f.key] = f.type === "number" ? Number(String(raw).replace(",", ".")) : raw;
  }

  const result = await addHealthEntry(userId, {
    metric: parsed.data.metric,
    values,
    date: parsed.data.date,
    time: parsed.data.time,
    note: parsed.data.note,
    source: "manual",
  });
  if (!result.ok) return { ok: false as const, message: result.message };
  refresh();
  return { ok: true as const, entry: result.entry };
}

const NewPeriod = z.object({
  start: z.string().regex(DATE_REGEX),
  end: z.string().regex(DATE_REGEX).optional(),
  flow: z.enum(FLOW_LEVELS).optional(),
  symptoms: z.array(z.enum(CYCLE_SYMPTOMS)).optional(),
});

/** Cycle entries come only from the cycle page: they have their own form, never the chat. */
export async function addPeriodAction(input: unknown) {
  const parsed = NewPeriod.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "Adet bilgileri geçersiz." };
  const userId = await currentUserId();
  if (!(await hasHealthConsent(userId))) return { ok: false as const, message: "Önce sağlık verileri için onay vermelisin." };
  const result = await addHealthEntry(userId, { metric: "cycle", values: parsed.data, source: "manual" });
  if (!result.ok) return { ok: false as const, message: result.message };
  refresh();
  return { ok: true as const, entry: result.entry };
}

/** "Adet bitti": sets today as the last day of an open period. */
export async function endPeriodAction(entryId: string) {
  if (!z.uuid().safeParse(entryId).success) return { ok: false as const, message: "Kayıt bulunamadı." };
  const userId = await currentUserId();
  if (!(await hasHealthConsent(userId))) return { ok: false as const, message: "Önce sağlık verileri için onay vermelisin." };
  const result = await endCycleEntry(userId, entryId, todayLocal());
  if (result.ok) refresh();
  return result;
}

export async function deleteHealthEntryAction(entryId: string) {
  if (!z.uuid().safeParse(entryId).success) return { ok: false as const };
  await currentUserId();
  const supabase = await createClient();
  // RLS limits the delete to the signed-in user's own rows.
  const { error } = await supabase.from("health_entries").delete().eq("id", entryId);
  refresh();
  return { ok: !error };
}

const Profile = z.object({
  height_cm: z.number().min(100).max(230).nullable(),
  goal_weight_kg: z.number().min(20).max(400).nullable(),
});

export async function saveHealthProfileAction(input: { height_cm: number | null; goal_weight_kg: number | null }) {
  const parsed = Profile.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "Boy 100–230 cm, hedef kilo 20–400 kg arasında olmalı." };
  const userId = await currentUserId();
  if (!(await hasHealthConsent(userId))) return { ok: false as const, message: "Önce sağlık verileri için onay vermelisin." };
  await saveHealthProfile(userId, parsed.data);
  refresh();
  return { ok: true as const };
}
