import { describe, expect, it } from "vitest";
import { cycleStats, daysBetween } from "./cycle";

const p = (start: string, end?: string) => ({ id: start, data: { start, ...(end ? { end } : {}) } });

describe("daysBetween", () => {
  it("counts calendar days", () => {
    expect(daysBetween("2026-11-01", "2026-11-29")).toBe(28);
    expect(daysBetween("2026-12-31", "2027-01-02")).toBe(2);
    expect(daysBetween("2026-12-05", "2026-12-01")).toBe(-4);
  });
});

describe("cycleStats", () => {
  const today = "2026-12-06";

  it("is empty without entries", () => {
    expect(cycleStats([], today)).toMatchObject({ periods: [], avgCycle: null, nextStart: null, lastStart: null, ongoing: null, assessment: null });
  });

  it("needs two periods before it can estimate", () => {
    const s = cycleStats([p("2026-11-20", "2026-11-24")], today);
    expect(s).toMatchObject({ avgCycle: null, nextStart: null, lastStart: "2026-11-20", cycleDay: 17, avgPeriod: 5 });
    expect(s.assessment).toEqual({ level: "info", label: "Tahmin için en az 2 adet kaydı gerekir" });
  });

  it("averages the gaps between starts and predicts the next one", () => {
    // gaps: 28, 30, 28 -> average 29
    const s = cycleStats([p("2026-08-01", "2026-08-05"), p("2026-08-29", "2026-09-02"), p("2026-09-28", "2026-10-02"), p("2026-10-26", "2026-10-30")], today);
    expect(s.avgCycle).toBe(29);
    expect(s.avgPeriod).toBe(5);
    expect(s.spread).toBe(2);
    expect(s.nextStart).toBe("2026-11-24");
    expect(s.daysUntilNext).toBe(-12); // estimate passed twelve days ago
    expect(s.periods.map((x) => x.start)).toEqual(["2026-10-26", "2026-09-28", "2026-08-29", "2026-08-01"]);
    expect(s.periods[1].cycleLength).toBe(28);
    expect(s.periods[0].cycleLength).toBeNull();
  });

  it("counts days until the estimate", () => {
    const s = cycleStats([p("2026-10-10", "2026-10-14"), p("2026-11-07", "2026-11-11")], today);
    expect(s).toMatchObject({ avgCycle: 28, nextStart: "2026-12-05", daysUntilNext: -1 });
    expect(cycleStats([p("2026-10-20", "2026-10-24"), p("2026-11-18", "2026-11-22")], today).daysUntilNext).toBe(11);
  });

  it("treats a long gap as a missed log, not as a cycle", () => {
    const s = cycleStats([p("2026-05-01", "2026-05-05"), p("2026-08-01", "2026-08-05"), p("2026-08-29", "2026-09-02")], today);
    expect(s.avgCycle).toBe(28); // the 92-day gap is ignored
    expect(s.periods.find((x) => x.start === "2026-05-01")?.cycleLength).toBe(92);
  });

  it("does not depend on the order the entries come in, and shows an open period", () => {
    const s = cycleStats([p("2026-12-04"), p("2026-11-06", "2026-11-10")], today);
    expect(s.ongoing).toEqual({ id: "2026-12-04", start: "2026-12-04", day: 3 });
    expect(s.lastStart).toBe("2026-12-04");
    expect(s.avgCycle).toBe(28);
  });

  it("is not ongoing when it has an end day or started long ago", () => {
    expect(cycleStats([p("2026-12-04", "2026-12-06")], today).ongoing).toBeNull();
    expect(cycleStats([p("2026-11-01")], today).ongoing).toBeNull();
  });

  it("judges the cycle: regular, variable, out of range, long periods, long gap", () => {
    const regular = cycleStats([p("2026-09-01", "2026-09-05"), p("2026-09-29", "2026-10-03"), p("2026-10-27", "2026-10-31")], today);
    expect(regular.assessment).toEqual({ level: "ok", label: "Döngün düzenli" });

    const variable = cycleStats([p("2026-08-01", "2026-08-05"), p("2026-08-26", "2026-08-30"), p("2026-09-28", "2026-10-02"), p("2026-10-24", "2026-10-28")], today);
    expect(variable.spread).toBe(8);
    expect(variable.assessment?.level).toBe("info");

    const short = cycleStats([p("2026-09-01", "2026-09-05"), p("2026-09-19", "2026-09-23"), p("2026-10-07", "2026-10-11")], today);
    expect(short.assessment).toMatchObject({ level: "watch", label: "Ortalama döngün 18 gün (21–35 aralığının dışında)" });

    const longPeriods = cycleStats([p("2026-09-01", "2026-09-09"), p("2026-09-29", "2026-10-07"), p("2026-10-27", "2026-11-04")], today);
    expect(longPeriods.assessment).toMatchObject({ level: "watch", label: "Adetlerin uzun sürüyor (ortalama 9 gün)" });

    const gap = cycleStats([p("2026-07-01", "2026-07-05"), p("2026-07-29", "2026-08-02")], today);
    expect(gap.assessment).toMatchObject({ level: "watch", label: "Son adetinden bu yana 90 günden fazla geçti" });
  });

  it("never mentions fertility, ovulation or contraception", () => {
    const s = cycleStats([p("2026-09-01", "2026-09-05"), p("2026-09-29", "2026-10-03"), p("2026-10-27", "2026-10-31")], today);
    expect(JSON.stringify(s)).not.toMatch(/doğurgan|yumurtla|ovülasyon|korunma|hamile/i);
  });
});
