import { describe, expect, it } from "vitest";
import { ENABLED_METRICS, formatHeadline, isEnabledMetric, localToIso, metricLabel, parseValues } from "./metrics";

describe("parseValues", () => {
  it("accepts a blood pressure reading and drops fields it does not use", () => {
    const r = parseValues("blood_pressure", { systolic: 120, diastolic: 80, bpm: 70, note: "x" });
    expect(r).toEqual({ ok: true, data: { systolic: 120, diastolic: 80 } });
  });
  it("keeps optional fields when given", () => {
    expect(parseValues("blood_pressure", { systolic: 130, diastolic: 85, pulse: 72, arm: "left" })).toEqual({
      ok: true,
      data: { systolic: 130, diastolic: 85, pulse: 72, arm: "left" },
    });
  });
  it("asks for a missing required field in Turkish", () => {
    expect(parseValues("blood_pressure", { systolic: 120 })).toEqual({ ok: false, message: "Küçük tansiyon gerekli." });
  });
  it("rejects values outside the plausible range and names the range", () => {
    const r = parseValues("blood_pressure", { systolic: 13, diastolic: 8 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("60–260 mmHg");
  });
  it("rejects diastolic above systolic", () => {
    const r = parseValues("blood_pressure", { systolic: 80, diastolic: 120 });
    expect(r.ok).toBe(false);
  });
  it("requires the glucose context", () => {
    expect(parseValues("blood_sugar", { mgdl: 95 })).toEqual({ ok: false, message: "Ne zaman ölçtün? gerekli." });
    expect(parseValues("blood_sugar", { mgdl: 95, context: "fasting" }).ok).toBe(true);
    expect(parseValues("blood_sugar", { mgdl: 95, context: "dinner" }).ok).toBe(false);
  });
  it("accepts decimals for weight but not for whole-number metrics", () => {
    expect(parseValues("weight", { kg: 74.5 }).ok).toBe(true);
    expect(parseValues("heart", { bpm: 72.5 }).ok).toBe(false);
    expect(parseValues("spo2", { spo2: 101 }).ok).toBe(false);
  });
  it("ignores empty strings from the form", () => {
    expect(parseValues("weight", { kg: 80, body_fat_pct: "" })).toEqual({ ok: true, data: { kg: 80 } });
  });
});

describe("formatHeadline", () => {
  it("formats each metric the way people say it", () => {
    expect(formatHeadline("blood_pressure", { systolic: 120, diastolic: 80 })).toBe("120/80 mmHg");
    expect(formatHeadline("blood_sugar", { mgdl: 98, context: "fasting" })).toBe("98 mg/dL (açlık)");
    expect(formatHeadline("weight", { kg: 74.5 })).toBe("74,5 kg");
    expect(formatHeadline("heart", { bpm: 64 })).toBe("64 bpm");
    expect(formatHeadline("spo2", { spo2: 97 })).toBe("%97");
    expect(formatHeadline("respiration", { rpm: 16 })).toBe("16 /dk");
  });
});

describe("metrics", () => {
  it("knows which metrics are enabled and their labels", () => {
    expect(ENABLED_METRICS).toHaveLength(6);
    expect(isEnabledMetric("heart")).toBe(true);
    expect(isEnabledMetric("sleep")).toBe(false);
    expect(metricLabel("blood_pressure")).toBe("Tansiyon");
    expect(metricLabel("sleep")).toBe("Uyku Takibi");
  });
  it("converts a Türkiye local date and time to an instant", () => {
    expect(localToIso("2026-12-06", "08:30")).toBe("2026-12-06T05:30:00.000Z");
  });
});
