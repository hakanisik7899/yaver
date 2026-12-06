import { describe, expect, it } from "vitest";
import { assess, bmi } from "./ranges";

const bp = (systolic: number, diastolic: number) => assess("blood_pressure", { systolic, diastolic });

describe("blood pressure (ESC/ESH)", () => {
  it("classifies the usual categories", () => {
    expect(bp(115, 75)?.label).toBe("Optimal");
    expect(bp(125, 82)?.label).toBe("Normal");
    expect(bp(135, 80)?.level).toBe("watch");
    expect(bp(120, 87)?.level).toBe("watch");
    expect(bp(145, 85)).toMatchObject({ level: "consult", label: "Yüksek (evre 1 aralığı)" });
    expect(bp(130, 95)?.level).toBe("consult");
    expect(bp(165, 90)?.label).toBe("Yüksek (evre 2 aralığı)");
  });
  it("takes the worse of the two numbers", () => {
    expect(bp(118, 101)?.label).toBe("Yüksek (evre 2 aralığı)");
  });
  it("is an emergency from 180 systolic or 120 diastolic, and mentions 112", () => {
    expect(bp(180, 100)?.level).toBe("emergency");
    expect(bp(150, 120)?.level).toBe("emergency");
    expect(bp(185, 110)?.advice).toContain("112");
    expect(bp(179, 109)?.level).toBe("consult");
  });
  it("flags low pressure", () => {
    expect(bp(85, 55)).toMatchObject({ level: "watch", label: "Düşük" });
  });
});

describe("pulse", () => {
  const hr = (bpm: number) => assess("heart", { bpm });
  it("covers the ranges", () => {
    expect(hr(72)?.level).toBe("ok");
    expect(hr(55)?.level).toBe("ok");
    expect(hr(45)?.level).toBe("watch");
    expect(hr(35)?.level).toBe("consult");
    expect(hr(105)?.level).toBe("watch");
    expect(hr(130)?.level).toBe("consult");
  });
});

describe("SpO2", () => {
  const s = (spo2: number) => assess("spo2", { spo2 });
  it("covers the ranges", () => {
    expect(s(98)?.level).toBe("ok");
    expect(s(95)?.level).toBe("ok");
    expect(s(94)?.level).toBe("watch");
    expect(s(92)?.level).toBe("consult");
    expect(s(90)?.level).toBe("consult");
    expect(s(89)?.level).toBe("emergency");
    expect(s(89)?.advice).toContain("112");
  });
});

describe("respiratory rate", () => {
  const r = (rpm: number) => assess("respiration", { rpm });
  it("covers the ranges", () => {
    expect(r(16)?.level).toBe("ok");
    expect(r(21)?.level).toBe("watch");
    expect(r(25)?.level).toBe("consult");
    expect(r(9)?.level).toBe("consult");
    expect(r(31)?.level).toBe("emergency");
    expect(r(7)?.level).toBe("emergency");
  });
});

describe("blood sugar (ADA)", () => {
  const g = (mgdl: number, context: "fasting" | "post_meal" | "random" | "bedtime") => assess("blood_sugar", { mgdl, context });
  it("judges fasting values", () => {
    expect(g(90, "fasting")?.level).toBe("ok");
    expect(g(110, "fasting")?.level).toBe("watch");
    expect(g(130, "fasting")).toMatchObject({ level: "consult", label: "Diyabet aralığı" });
  });
  it("judges post-meal and random values", () => {
    expect(g(120, "post_meal")?.level).toBe("ok");
    expect(g(150, "post_meal")?.level).toBe("watch");
    expect(g(210, "random")?.level).toBe("consult");
    expect(g(260, "bedtime")?.label).toBe("Çok yüksek");
  });
  it("treats lows the same in every context, severe low as an emergency", () => {
    expect(g(65, "post_meal")?.level).toBe("consult");
    expect(g(50, "fasting")?.level).toBe("emergency");
    expect(g(50, "fasting")?.advice).toContain("112");
  });
});

describe("weight", () => {
  it("cannot be judged without a height", () => {
    expect(assess("weight", { kg: 80 })).toBeNull();
    expect(assess("weight", { kg: 80 }, { heightCm: null })).toBeNull();
  });
  it("uses BMI (WHO)", () => {
    expect(bmi(70, 175)).toBeCloseTo(22.86, 2);
    expect(assess("weight", { kg: 70 }, { heightCm: 175 })?.level).toBe("ok");
    expect(assess("weight", { kg: 52 }, { heightCm: 175 })?.level).toBe("watch");
    expect(assess("weight", { kg: 85 }, { heightCm: 175 })?.level).toBe("info");
    expect(assess("weight", { kg: 100 }, { heightCm: 175 })?.level).toBe("watch");
  });
});

describe("sleep", () => {
  const night = (hours: number) => assess("sleep", { minutes: hours * 60 });
  it("judges the duration against 7-9 hours", () => {
    expect(night(8)?.level).toBe("ok");
    expect(night(7)?.level).toBe("ok");
    expect(night(9.5)?.level).toBe("info");
    expect(night(11)?.level).toBe("watch");
    expect(night(6.5)?.label).toBe("Biraz kısa");
    expect(night(5)?.label).toBe("Kısa");
    expect(night(3)?.label).toBe("Çok kısa");
  });
  it("never escalates a single night beyond watch", () => {
    expect([2, 3, 5, 6, 11, 14].every((h) => night(h)?.level === "watch")).toBe(true);
  });
});

describe("burnout load", () => {
  const b = (score: number) => assess("burnout", { score });
  it("grades the weekly load, never beyond a hint to talk to a professional", () => {
    expect(b(20)?.level).toBe("ok");
    expect(b(34)?.level).toBe("ok");
    expect(b(40)?.level).toBe("info");
    expect(b(60)?.level).toBe("watch");
    expect(b(75)).toMatchObject({ level: "consult", label: "Çok yüksek yük" });
    expect(b(75)?.advice).toContain("112");
    expect(JSON.stringify(b(90))).not.toMatch(/tükenmişlik sendromu|teşhis|depresyon/i);
  });
});

it("does not judge single activity or workout entries", () => {
  expect(assess("activity", { active_min: 30 })).toBeNull();
  expect(assess("sport", { type: "run", minutes: 30 })).toBeNull();
});

it("returns null when the data is incomplete", () => {
  expect(assess("blood_pressure", { systolic: 120 })).toBeNull();
  expect(assess("blood_sugar", { mgdl: 90 })).toBeNull();
});
