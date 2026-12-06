import { describe, expect, it } from "vitest";
import { summarize } from "./summary";

const now = Date.parse("2026-12-06T12:00:00Z");
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
const bp = (d: number, systolic: number, diastolic: number) => ({ recorded_at: daysAgo(d), data: { systolic, diastolic } });
const kg = (d: number, v: number) => ({ recorded_at: daysAgo(d), data: { kg: v } });

describe("summarize", () => {
  it("is empty without entries", () => {
    const s = summarize("blood_pressure", [], now);
    expect(s).toMatchObject({ count30: 0, latest: null, trend: null, sustained: false, sustainedAssessment: null });
    expect(s.series[0]).toMatchObject({ avg7: null, avg30: null });
  });

  it("finds the latest reading regardless of input order and assesses it", () => {
    const s = summarize("blood_pressure", [bp(5, 150, 95), bp(1, 118, 76), bp(3, 130, 82)], now);
    expect(s.latest).toMatchObject({ headline: "118/76 mmHg" });
    expect(s.latest?.assessment?.label).toBe("Optimal");
  });

  it("averages both series over 7 and 30 days", () => {
    const s = summarize("blood_pressure", [bp(1, 120, 80), bp(2, 130, 90), bp(10, 140, 100)], now);
    const [sys, dia] = s.series;
    expect(sys).toMatchObject({ key: "systolic", avg7: 125, avg30: 130, min30: 120, max30: 140 });
    expect(dia).toMatchObject({ key: "diastolic", avg7: 85, avg30: 90 });
    expect(s.count30).toBe(3);
  });

  it("ignores entries older than 30 days in the stats", () => {
    const s = summarize("weight", [kg(40, 90), kg(2, 80)], now);
    expect(s.count30).toBe(1);
    expect(s.series[0].avg30).toBe(80);
  });

  it("compares the last 7 days with the 7 before", () => {
    expect(summarize("weight", [kg(1, 79), kg(9, 82)], now).trend).toEqual({ direction: "down", delta: -3 });
    expect(summarize("weight", [kg(1, 83), kg(9, 80)], now).trend).toEqual({ direction: "up", delta: 3 });
    expect(summarize("weight", [kg(1, 80.1), kg(9, 80)], now).trend?.direction).toBe("flat");
    expect(summarize("weight", [kg(1, 80)], now).trend).toBeNull();
  });

  it("detects readings that stay outside the normal range", () => {
    const high = summarize("blood_pressure", [bp(1, 135, 86), bp(2, 132, 85), bp(3, 138, 88)], now);
    expect(high.sustained).toBe(true);
    expect(high.sustainedAssessment).toMatchObject({ level: "consult", label: "Sürekli aralık dışında" });
  });

  it("does not raise the level when the readings are already at consult or above", () => {
    const s = summarize("blood_pressure", [bp(1, 150, 95), bp(2, 152, 96), bp(3, 148, 94)], now);
    expect(s.sustained).toBe(true);
    expect(s.sustainedAssessment).toBeNull();
  });

  it("needs three recent readings, all abnormal", () => {
    expect(summarize("blood_pressure", [bp(1, 135, 86), bp(2, 132, 85)], now).sustained).toBe(false);
    expect(summarize("blood_pressure", [bp(1, 135, 86), bp(2, 118, 76), bp(3, 138, 88)], now).sustained).toBe(false);
    expect(summarize("blood_pressure", [bp(1, 135, 86), bp(2, 132, 85), bp(20, 138, 88)], now).sustained).toBe(false);
  });

  it("uses the height for the weight assessment", () => {
    const s = summarize("weight", [kg(1, 70)], now, { heightCm: 175 });
    expect(s.latest?.assessment?.label).toBe("Normal kilo");
    expect(summarize("weight", [kg(1, 70)], now).latest?.assessment).toBeNull();
  });
});
