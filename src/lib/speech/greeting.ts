/**
 * Welcome when the user opens Yaver, with their first name when known:
 * "Merhaba, Ayşe! Ben asistanın Yâver! Bugün ne yapmak istersin?"
 */
export function greetingText(firstName?: string | null): string {
  const name = firstName?.trim().split(/\s+/)[0]?.replace(/[^\p{L}\p{M}'-]/gu, "");
  return `${name ? `Merhaba, ${name}!` : "Merhaba!"} Ben asistanın Yâver! Bugün ne yapmak istersin?`;
}

/**
 * How speech synthesis should say the name: long and soft, "Yaaver".
 * Browser TTS has no reliable SSML, so the length is spelled out; Turkish
 * voices read a double "a" as one long vowel.
 */
export const SPOKEN_NAME = "Yaaver";

/** Greeting slightly slower than replies (1.05) for a warmer welcome. */
export const GREETING_RATE = 0.95;

/** The text handed to speech synthesis. */
export function spokenGreeting(firstName?: string | null): string {
  return greetingText(firstName).replace("Yâver", SPOKEN_NAME);
}
