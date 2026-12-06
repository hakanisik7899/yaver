import "server-only";
import { getPlan } from "@/lib/plans/usage";
import { hasHealthConsent, healthBriefingLine } from "./store";

/**
 * The health line on the morning card: Pro users with consent only. It is computed from stored
 * numbers and shown on screen; it is not part of the briefing the model writes. Any failure
 * just hides the line (the home screen must never break because of it).
 */
export async function briefingHealthLine(userId: string): Promise<string | null> {
  try {
    if ((await getPlan(userId)) !== "pro" || !(await hasHealthConsent(userId))) return null;
    return await healthBriefingLine(userId);
  } catch (err) {
    console.error("briefing health line failed", err);
    return null;
  }
}
