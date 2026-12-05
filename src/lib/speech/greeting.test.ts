import { describe, expect, it } from "vitest";
import { greetingText, spokenGreeting } from "./greeting";

describe("greetingText", () => {
  it("greets the signed-in user by first name", () => {
    expect(greetingText("Hakan")).toBe("Merhaba, Hakan! Ben asistanın Yâver! Bugün ne yapmak istersin?");
    expect(greetingText("  Şükrü Can ")).toBe("Merhaba, Şükrü! Ben asistanın Yâver! Bugün ne yapmak istersin?");
  });

  it("falls back to a plain hello without a usable name", () => {
    expect(greetingText(undefined)).toBe("Merhaba! Ben asistanın Yâver! Bugün ne yapmak istersin?");
    expect(greetingText("")).toBe("Merhaba! Ben asistanın Yâver! Bugün ne yapmak istersin?");
    expect(greetingText("😀")).toBe("Merhaba! Ben asistanın Yâver! Bugün ne yapmak istersin?");
  });
});

describe("spokenGreeting", () => {
  it("spells the name long for speech synthesis", () => {
    expect(spokenGreeting("Ayşe")).toBe("Merhaba, Ayşe! Ben asistanın Yaaver! Bugün ne yapmak istersin?");
  });
});
