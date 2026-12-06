import { describe, expect, it } from "vitest";
import { HEALTH_CONSENT_VERSION, isConsentCurrent } from "./consent";

describe("isConsentCurrent", () => {
  it("needs a consent row at the current text version", () => {
    expect(isConsentCurrent(null)).toBe(false);
    expect(isConsentCurrent(undefined)).toBe(false);
    expect(isConsentCurrent({ version: HEALTH_CONSENT_VERSION })).toBe(true);
    expect(isConsentCurrent({ version: HEALTH_CONSENT_VERSION + 1 })).toBe(true);
  });
  it("does not count a consent given for an older text", () => {
    expect(isConsentCurrent({ version: HEALTH_CONSENT_VERSION - 1 })).toBe(false);
  });
});
