/**
 * Welcome when the user opens Yaver, with their first name when known:
 * "Merhaba, Ayşe! Ben asistanın Yâver! Bugün ne yapmak istersin?"
 */
export function greetingText(firstName?: string | null): string {
  const name = firstName?.trim().split(/\s+/)[0]?.replace(/[^\p{L}\p{M}'-]/gu, "");
  return `${name ? `Merhaba, ${name}!` : "Merhaba!"} Ben asistanın Yâver! Bugün ne yapmak istersin?`;
}

/**
 * How speech synthesis should say the name: long and soft. Browser TTS has
 * no reliable SSML, so it is done with spelling, which voices treat
 * differently:
 * - Desktop (Windows voices, checked by the user): "Yaaver" reads letter by
 *   letter as a long "a".
 * - Phones (Google TTS on Android, Apple voices on iOS): "Yaaver" is not a
 *   Turkish word, so it is read as English ("yevır", reported by the user).
 *   "Yâver" is the dictionary spelling; the circumflex is the long, soft a.
 */
export const SPOKEN_NAME = { desktop: "Yaaver", mobile: "Yâver" } as const;

/** Greeting slightly slower than replies (1.05) for a warmer welcome. */
export const GREETING_RATE = 0.95;

/** Phones and tablets (iPadOS reports a Mac, so it is told apart by touch). */
export function isMobileDevice(userAgent: string, maxTouchPoints = 0): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** The text handed to speech synthesis on this device. */
export function spokenGreeting(firstName?: string | null, device: "desktop" | "mobile" = "desktop"): string {
  return greetingText(firstName).replace("Yâver", SPOKEN_NAME[device]);
}
