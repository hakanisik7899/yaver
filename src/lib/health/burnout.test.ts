import { describe, expect, it } from "vitest";
import { burnoutOverview, calendarLoad, type BurnoutInputs } from "./burnout";

const ev = (start: string, end: string, extra: object = {}) => ({ start, end, allDay: false, busy: true, ...extra });

describe("calendarLoad", () => {
  it("sums busy timed events, finds the busiest day and counts evenings and weekends (Türkiye time)", () => {
    const c = calendarLoad([
      ev("2026-12-02T07:00:00Z", "2026-12-02T09:00:00Z"), // Wed 10:00-12:00
      ev("2026-12-02T10:00:00Z", "2026-12-02T11:30:00Z"), // Wed 13:00-14:30
      ev("2026-12-03T16:30:00Z", "2026-12-03T18:00:00Z"), // Thu 19:30-21:00 evening
      ev("2026-12-06T08:00:00Z", "2026-12-06T09:00:00Z"), // Sun 11:00 weekend
    ]);
    expect(c).toEqual({ events: 4, meetingHours: 6, eveningCount: 1, weekendCount: 1, busiestDayHours: 3.5 });
  });
  it("ignores all-day and free events, and caps a very long block", () => {
    const c = calendarLoad([
      ev("2026-12-02", "2026-12-03", { allDay: true }),
      ev("2026-12-02T07:00:00Z", "2026-12-02T09:00:00Z", { busy: false }),
      ev("2026-12-02T05:00:00Z", "2026-12-02T20:00:00Z"), // 15 h block counts as 10
    ]);
    expect(c).toMatchObject({ events: 1, meetingHours: 10 });
  });
  it("is empty without events", () => {
    expect(calendarLoad([])).toEqual({ events: 0, meetingHours: 0, eveningCount: 0, weekendCount: 0, busiestDayHours: 0 });
  });
  it("counts an event at 19:00 sharp as evening, one at 18:59 not", () => {
    expect(calendarLoad([ev("2026-12-02T16:00:00Z", "2026-12-02T17:00:00Z")]).eveningCount).toBe(1); // 19:00 local
    expect(calendarLoad([ev("2026-12-02T15:59:00Z", "2026-12-02T17:00:00Z")]).eveningCount).toBe(0);
  });
});

describe("burnoutOverview", () => {
  const calm = { events: 10, meetingHours: 12, eveningCount: 0, weekendCount: 0, busiestDayHours: 3 };
  const base: BurnoutInputs = { selfScore: null, selfAgeDays: null, sleepAvgHours: null, bedtimeSpreadMin: null, calendar: null };

  it("has no level without any data, and says what is missing", () => {
    const o = burnoutOverview(base);
    expect(o.level).toBeNull();
    expect(o.missing).toHaveLength(3);
  });
  it("takes the level from a fresh self-assessment, ignores a stale one", () => {
    expect(burnoutOverview({ ...base, selfScore: 80, selfAgeDays: 3 })).toMatchObject({ level: "consult", selfScore: 80, selfLabel: "Çok yüksek yük" });
    const stale = burnoutOverview({ ...base, selfScore: 80, selfAgeDays: 20 });
    expect(stale.level).toBeNull();
    expect(stale.selfScore).toBeNull();
    expect(stale.missing).toContain("Son iki haftada öz değerlendirme yok");
  });
  it("lists each pressure as a factor with advice", () => {
    const o = burnoutOverview({ ...base, sleepAvgHours: 5.8, bedtimeSpreadMin: 75, calendar: { events: 20, meetingHours: 31, eveningCount: 3, weekendCount: 2, busiestDayHours: 8 } });
    expect(o.factors.map((f) => f.key)).toEqual(["sleep_short", "sleep_irregular", "heavy_meetings", "evening_work", "weekend_work"]);
    expect(o.factors[0].label).toBe("Uykun kısa (ortalama 5,8 saat)");
    expect(o.factors.every((f) => f.advice.length > 10)).toBe(true);
  });
  it("is calm with healthy sleep and a light calendar", () => {
    expect(burnoutOverview({ ...base, sleepAvgHours: 7.5, bedtimeSpreadMin: 20, calendar: calm })).toMatchObject({ level: "ok", factors: [] });
  });
  it("rises with the number of factors, and several pressures lift a calm self-assessment to watch", () => {
    expect(burnoutOverview({ ...base, sleepAvgHours: 6, calendar: calm }).level).toBe("info");
    const heavy = { events: 20, meetingHours: 30, eveningCount: 4, weekendCount: 0, busiestDayHours: 9 };
    expect(burnoutOverview({ ...base, selfScore: 20, selfAgeDays: 2, sleepAvgHours: 6, calendar: heavy }).level).toBe("watch");
    expect(burnoutOverview({ ...base, selfScore: 20, selfAgeDays: 2, sleepAvgHours: 6.5, calendar: calm }).level).toBe("ok");
  });
  it("never claims a diagnosis", () => {
    const o = burnoutOverview({ ...base, selfScore: 90, selfAgeDays: 1, sleepAvgHours: 5, bedtimeSpreadMin: 90, calendar: { events: 30, meetingHours: 40, eveningCount: 5, weekendCount: 4, busiestDayHours: 10 } });
    expect(JSON.stringify(o)).not.toMatch(/tükenmişlik sendromu|teşhis|depresyon/i);
  });
});
