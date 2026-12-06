import { describe, expect, it } from "vitest";
import { ENABLED_METRICS, STANDARD_METRICS, formatDuration, formatHeadline, isEnabledMetric, localToIso, metricLabel, parseValues } from "./metrics";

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
    expect(ENABLED_METRICS).toHaveLength(10);
    expect(STANDARD_METRICS).toHaveLength(9);
    expect(STANDARD_METRICS).not.toContain("cycle");
    expect(ENABLED_METRICS).toContain("cycle");
    expect(isEnabledMetric("heart")).toBe(true);
    expect(isEnabledMetric("sleep")).toBe(true);
    expect(isEnabledMetric("cycle")).toBe(true);
    expect(isEnabledMetric("burnout")).toBe(false);
    expect(metricLabel("blood_pressure")).toBe("Tansiyon");
    expect(metricLabel("sleep")).toBe("Uyku Takibi");
    expect(metricLabel("burnout")).toBe("Tükenmişlik");
  });
  it("converts a Türkiye local date and time to an instant", () => {
    expect(localToIso("2026-12-06", "08:30")).toBe("2026-12-06T05:30:00.000Z");
  });
});

describe("sleep", () => {
  it("computes the duration from bed and wake time, across midnight", () => {
    expect(parseValues("sleep", { bed: "23:30", wake: "07:00" })).toEqual({ ok: true, data: { bed: "23:30", wake: "07:00", minutes: 450 } });
    expect(parseValues("sleep", { bed: "01:15", wake: "08:45", quality: 4, awakenings: 2 })).toEqual({
      ok: true,
      data: { bed: "01:15", wake: "08:45", minutes: 450, quality: 4, awakenings: 2 },
    });
  });
  it("ignores a minutes value the caller makes up", () => {
    const r = parseValues("sleep", { bed: "23:00", wake: "07:00", minutes: 999 });
    expect(r).toMatchObject({ ok: true, data: { minutes: 480 } });
  });
  it("rejects a naps below 30 minutes, a missing time and an equal bed and wake time", () => {
    expect(parseValues("sleep", { bed: "14:00", wake: "14:10" }).ok).toBe(false);
    expect(parseValues("sleep", { bed: "23:00" })).toEqual({ ok: false, message: "Kalkış saati gerekli." });
    expect(parseValues("sleep", { bed: "23:00", wake: "23:00" }).ok).toBe(false);
    expect(parseValues("sleep", { bed: "25:00", wake: "07:00" }).ok).toBe(false);
  });
  it("formats the headline", () => {
    expect(formatHeadline("sleep", { bed: "23:30", wake: "07:00", minutes: 450 })).toBe("7 sa 30 dk (23:30–07:00)");
  });
});

describe("activity and sport", () => {
  it("validates active minutes with optional steps", () => {
    expect(parseValues("activity", { active_min: 45, steps: 8200 })).toEqual({ ok: true, data: { active_min: 45, steps: 8200 } });
    expect(parseValues("activity", { active_min: 0 }).ok).toBe(false);
    expect(formatHeadline("activity", { active_min: 45, steps: 8200 })).toBe("45 dk hareket · 8.200 adım");
    expect(formatHeadline("activity", { active_min: 30 })).toBe("30 dk hareket");
  });
  it("needs a sport type and a duration", () => {
    expect(parseValues("sport", { type: "run", minutes: 32, km: 5.2 })).toEqual({ ok: true, data: { type: "run", minutes: 32, km: 5.2 } });
    expect(parseValues("sport", { minutes: 32 })).toEqual({ ok: false, message: "Spor türü gerekli." });
    expect(parseValues("sport", { type: "darts", minutes: 32 }).ok).toBe(false);
    expect(formatHeadline("sport", { type: "run", minutes: 32, km: 5.2 })).toBe("Koşu · 5,2 km · 32 dk");
    expect(formatHeadline("sport", { type: "gym", minutes: 75 })).toBe("Spor salonu · 1 sa 15 dk");
  });
});

describe("cycle", () => {
  it("needs a start day; end, flow and symptoms are optional", () => {
    expect(parseValues("cycle", { start: "2026-12-01" })).toEqual({ ok: true, data: { start: "2026-12-01" } });
    expect(parseValues("cycle", { start: "2026-12-01", end: "2026-12-05", flow: "medium", symptoms: ["cramps", "mood"] })).toEqual({
      ok: true,
      data: { start: "2026-12-01", end: "2026-12-05", flow: "medium", symptoms: ["cramps", "mood"] },
    });
    expect(parseValues("cycle", {})).toEqual({ ok: false, message: "Başlangıç günü gerekli." });
    expect(parseValues("cycle", { start: "2026-12-01", symptoms: [] })).toEqual({ ok: true, data: { start: "2026-12-01" } });
  });
  it("rejects an end before the start, a period longer than 14 days and unknown values", () => {
    expect(parseValues("cycle", { start: "2026-12-05", end: "2026-12-01" }).ok).toBe(false);
    expect(parseValues("cycle", { start: "2026-12-01", end: "2026-12-14" }).ok).toBe(true); // 14 days
    expect(parseValues("cycle", { start: "2026-12-01", end: "2026-12-15" }).ok).toBe(false); // 15 days
    expect(parseValues("cycle", { start: "2026-12-01", flow: "extreme" }).ok).toBe(false);
    expect(parseValues("cycle", { start: "2026-12-01", symptoms: ["fever"] }).ok).toBe(false);
    expect(parseValues("cycle", { start: "01.12.2026" }).ok).toBe(false);
  });
  it("formats the headline with the period length, or says it is ongoing", () => {
    expect(formatHeadline("cycle", { start: "2026-12-01", end: "2026-12-05" })).toBe("1 Aralık · 5 gün");
    expect(formatHeadline("cycle", { start: "2026-12-01" })).toBe("1 Aralık · devam ediyor");
  });
});

describe("formatDuration", () => {
  it("writes hours and minutes", () => {
    expect(formatDuration(450)).toBe("7 sa 30 dk");
    expect(formatDuration(60)).toBe("1 sa");
    expect(formatDuration(45)).toBe("45 dk");
  });
});
