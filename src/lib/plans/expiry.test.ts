import { describe, expect, it } from "vitest";
import { proExpiry, proExpiryRefKey } from "./expiry";

// 2026-12-05 10:00 in Türkiye.
const now = new Date("2026-12-05T07:00:00Z");

describe("proExpiry", () => {
  it("is quiet without an end date, after it, or when it is far away", () => {
    expect(proExpiry(null, now)).toBeNull();
    expect(proExpiry("2026-12-05T06:59:59Z", now)).toBeNull();
    expect(proExpiry("2026-12-09T09:00:00Z", now)).toBeNull();
  });
  it("counts Türkiye calendar days, not 24-hour spans", () => {
    // 23:30 local today.
    expect(proExpiry("2026-12-05T20:30:00Z", now)).toMatchObject({ daysLeft: 0, stage: "last" });
    // 00:30 local tomorrow, only 14.5 hours away.
    expect(proExpiry("2026-12-05T21:30:00Z", now)).toMatchObject({ daysLeft: 1, stage: "last" });
  });
  it("warns early from 3 days before", () => {
    expect(proExpiry("2026-12-08T09:00:00Z", now)).toEqual({
      daysLeft: 3,
      stage: "early",
      text: "Pro üyeliğin 3 gün sonra bitiyor (8 Aralık).",
    });
    expect(proExpiry("2026-12-07T09:00:00Z", now)?.stage).toBe("early");
  });
  it("says today and tomorrow in words", () => {
    expect(proExpiry("2026-12-05T15:00:00Z", now)?.text).toBe("Pro üyeliğin bugün bitiyor (5 Aralık).");
    expect(proExpiry("2026-12-06T15:00:00Z", now)?.text).toBe("Pro üyeliğin yarın bitiyor (6 Aralık).");
  });
});

describe("proExpiryRefKey", () => {
  it("differs per stage and per end date", () => {
    const a = proExpiryRefKey("2026-12-08T09:00:00Z", "early");
    expect(a).not.toBe(proExpiryRefKey("2026-12-08T09:00:00Z", "last"));
    expect(a).not.toBe(proExpiryRefKey("2027-01-08T09:00:00Z", "early"));
  });
});
