/** Heads-up before Pro ends (pure; shared by the banner and the push check). */
import { daySpan, localDate, USER_TZ } from "../time";

/** Warn from this many calendar days before Pro ends. */
export const PRO_EXPIRY_WARN_DAYS = 3;

export interface ProExpiry {
  /** Calendar days left in Türkiye: 0 = ends today, 1 = tomorrow. */
  daysLeft: number;
  /** Push stage: one push 3 days before, one on the last day. */
  stage: "early" | "last";
  /** e.g. "Pro üyeliğin yarın bitiyor (8 Aralık)." */
  text: string;
}

/** Null while Pro has no end date, has ended, or ends more than 3 days later. */
export function proExpiry(proUntil: string | null, now = new Date()): ProExpiry | null {
  if (!proUntil || Date.parse(proUntil) <= now.getTime()) return null;
  const daysLeft = daySpan(localDate(now.toISOString()), localDate(proUntil)) - 1;
  if (daysLeft > PRO_EXPIRY_WARN_DAYS) return null;
  const when = daysLeft === 0 ? "bugün" : daysLeft === 1 ? "yarın" : `${daysLeft} gün sonra`;
  const date = new Intl.DateTimeFormat("tr-TR", { timeZone: USER_TZ, day: "numeric", month: "long" }).format(
    new Date(proUntil),
  );
  return { daysLeft, stage: daysLeft <= 1 ? "last" : "early", text: `Pro üyeliğin ${when} bitiyor (${date}).` };
}

/** Dedupe key: one push per stage per end date (a renewed Pro is warned again). */
export function proExpiryRefKey(proUntil: string, stage: ProExpiry["stage"]): string {
  return `${proUntil}:${stage}`;
}
