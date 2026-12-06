/**
 * Version of the consent text on /saglik. Bump it when the text changes (e.g. new kinds of data):
 * an older consent then stops counting until the user agrees to the new text. The data stays, but
 * is not readable or writable meanwhile.
 *  1: blood pressure, blood sugar, weight, pulse, SpO2, respiratory rate
 *  2: + sleep, active minutes and steps, workouts
 */
export const HEALTH_CONSENT_VERSION = 2;

export function isConsentCurrent(row: { version: number } | null | undefined): boolean {
  return !!row && row.version >= HEALTH_CONSENT_VERSION;
}
