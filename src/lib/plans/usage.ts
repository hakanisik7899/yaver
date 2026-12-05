import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { addDays, todayLocal } from "@/lib/time";
import { effectivePlan, PLAN_LIMITS, type Plan } from "./plans";
import { SUMMARY_DAYS, summarizeUsage, type UsageRow, type UsageSummary } from "./summary";

export async function getPlan(userId: string): Promise<Plan> {
  return (await getPlanDetails(userId)).plan;
}

/** The plan plus when Pro ends (null = no end date, or not Pro). */
export async function getPlanDetails(userId: string): Promise<{ plan: Plan; proUntil: string | null }> {
  const { data, error } = await createAdminClient()
    .from("user_plans")
    .select("plan, pro_until")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("getPlan failed", error);
  const plan = effectivePlan(data);
  return { plan, proUntil: plan === "pro" ? ((data?.pro_until as string | null) ?? null) : null };
}

export interface Usage {
  messages: number;
  webSearches: number;
}

export async function getUsageToday(userId: string): Promise<Usage> {
  const { data } = await createAdminClient()
    .from("usage_daily")
    .select("messages, web_searches")
    .eq("user_id", userId)
    .eq("day", todayLocal())
    .maybeSingle();
  return { messages: data?.messages ?? 0, webSearches: data?.web_searches ?? 0 };
}

/** Takes one chat message from today's allowance; false when the limit is reached. */
export async function consumeMessage(userId: string, plan: Plan): Promise<{ ok: boolean; used: number }> {
  const { data, error } = await createAdminClient().rpc("consume_message", {
    p_user: userId,
    p_day: todayLocal(),
    p_limit: PLAN_LIMITS[plan].messages,
  });
  if (error) {
    // Fail open: a counter outage (or migration 0009 not run yet) must not
    // lock everyone out of chat. Logged so it gets noticed.
    console.error("consumeMessage failed; allowing the message", error);
    return { ok: true, used: 0 };
  }
  const n = data as number;
  return n < 0 ? { ok: false, used: PLAN_LIMITS[plan].messages } : { ok: true, used: n };
}

/** Records usage; negative values give it back (e.g. a failed turn). */
export async function addUsage(userId: string, delta: { messages?: number; webSearches?: number }) {
  const { error } = await createAdminClient().rpc("add_usage", {
    p_user: userId,
    p_day: todayLocal(),
    p_messages: delta.messages ?? 0,
    p_web_searches: delta.webSearches ?? 0,
  });
  if (error) console.error("addUsage failed", error);
}

/** The last SUMMARY_DAYS days of usage (at most one row per day). */
export async function getUsageSummary(userId: string): Promise<UsageSummary> {
  const today = todayLocal();
  const { data, error } = await createAdminClient()
    .from("usage_daily")
    .select("day, messages, web_searches")
    .eq("user_id", userId)
    .gte("day", addDays(today, -(SUMMARY_DAYS - 1)))
    .lte("day", today);
  if (error) console.error("getUsageSummary failed", error);
  return summarizeUsage((data ?? []) as UsageRow[], today);
}
