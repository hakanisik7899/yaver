import { proExpiry } from "@/lib/plans/expiry";
import { getPlanDetails } from "@/lib/plans/usage";
import { createClient } from "@/lib/supabase/server";
import { DismissibleNotice } from "./dismissible-notice";

/**
 * Floating notice in the last 3 days of Pro, so it never lapses unnoticed.
 * Dismissing hides it for the day; it returns the next day.
 */
export async function PlanExpiryBanner() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const { proUntil } = await getPlanDetails(userId);
  const expiry = proExpiry(proUntil);
  if (!expiry) return null;

  return (
    <DismissibleNotice
      storageKey={`yaver:plan-expiry:${proUntil}:${expiry.daysLeft}`}
      text={expiry.text}
      detail="Sonrasında Ücretsiz plana geçersin."
      href="/plan"
      linkLabel="Planım →"
    />
  );
}
