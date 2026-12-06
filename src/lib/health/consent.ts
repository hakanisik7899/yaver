/**
 * Version of the consent text on /saglik. Bump it when the text changes (e.g. new kinds of data):
 * an older consent then stops counting until the user agrees to the new text. The data stays, but
 * is not readable or writable meanwhile.
 *  1: blood pressure, blood sugar, weight, pulse, SpO2, respiratory rate
 *  2: + sleep, active minutes and steps, workouts
 *  3: + menstrual cycle (same consent, not a separate one; never used in chat)
 *  4: + burnout self-assessment, reminder times, calendar load for the burnout indicator (Pro)
 */
export const HEALTH_CONSENT_VERSION = 4;

export function isConsentCurrent(row: { version: number } | null | undefined): boolean {
  return !!row && row.version >= HEALTH_CONSENT_VERSION;
}
