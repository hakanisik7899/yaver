import { describe, expect, it } from "vitest";
import { bedtimeStats, newRecords, sportRecords, weeklyActivity, weeklySport } from "./lifestyle";

const now = Date.parse("2026-12-06T12:00:00Z");
const daysAgo = (d: number, hour = 0) => new Date(now - d * 86_400_000 + hour * 3_600_000).toISOString();

describe("bedtimeStats", () => {
  const night = (d: number, bed: string) => ({ recorded_at: daysAgo(d), data: { bed } });
  it("needs three nights", () => {
    expect(bedtimeStats([night(1, "23:00"), night(2, "23:00")], now)).toBeNull();
  });
  it("averages bedtimes across midnight and measures how irregular they are", () => {
    // 23:30 and 00:30 average to 00:00, one hour apart (not 23 hours).
    const s = bedtimeStats([night(1, "23:30"), night(2, "00:30"), night(3, "23:30"), night(4, "00:30")], now)!;
    expect(s.avg).toBe("00:00");
    expect(s.spreadMin).toBe(30);
    expect(s.nights).toBe(4);
  });
  it("is zero for a perfectly regular sleeper and ignores nights older than 14 days", () => {
    const s = bedtimeStats([night(1, "23:00"), night(2, "23:00"), night(3, "23:00"), night(20, "04:00")], now)!;
    expect(s).toMatchObject({ avg: "23:00", spreadMin: 0, nights: 3 });
  });
});

describe("weeklyActivity", () => {
  const act = (d: number, active_min: number, steps?: number) => ({ recorded_at: daysAgo(d), data: { active_min, ...(steps ? { steps } : {}) } });
  it("sums the last 7 days against the 150 minute goal", () => {
    const w = weeklyActivity([act(1, 60), act(3, 50), act(6, 20), act(9, 200)], now);
    expect(w).toMatchObject({ activeMin: 130, goalMin: 150 });
    expect(w.assessment).toEqual({ level: "info", label: "Haftalık hedefe 20 dk kaldı" });
  });
  it("reaches the goal at 150 and never raises an alarm below it", () => {
    expect(weeklyActivity([act(1, 100), act(2, 50)], now).assessment.level).toBe("ok");
    expect(weeklyActivity([], now).assessment.level).toBe("info");
  });
  it("averages steps per day, taking one total per day", () => {
    const w = weeklyActivity([act(1, 30, 8000), act(1, 20, 9000), act(2, 30, 6000)], now);
    expect(w.avgSteps).toBe(7500); // day 1 counts once (the larger total: 9000), day 2: 6000
    expect(weeklyActivity([act(1, 30)], now).avgSteps).toBeNull();
  });
});

describe("sport records", () => {
  const run = (id: string, d: number, minutes: number, km?: number) => ({ id, recorded_at: daysAgo(d), data: { type: "run", minutes, ...(km ? { km } : {}) } });

  it("finds the longest time, longest distance and best pace per type", () => {
    const rec = sportRecords([run("a", 10, 30, 5), run("b", 5, 60, 8), run("c", 2, 25, 5)]);
    const by = (kind: string) => rec.find((r) => r.kind === kind)!;
    expect(by("duration")).toMatchObject({ label: "Koşu · en uzun süre", value: "1 sa", entry_id: "b" });
    expect(by("distance")).toMatchObject({ value: "8 km", entry_id: "b" });
    expect(by("pace")).toMatchObject({ value: "5:00 /km", entry_id: "c" });
  });
  it("keeps records apart per type and judges cycling by speed", () => {
    const rec = sportRecords([run("a", 3, 30, 5), { id: "w", recorded_at: daysAgo(2), data: { type: "walk", minutes: 90, km: 7 } }, { id: "c", recorded_at: daysAgo(1), data: { type: "cycle", minutes: 60, km: 24 } }]);
    expect(rec.filter((r) => r.type === "walk").map((r) => r.kind).sort()).toEqual(["distance", "duration", "pace"]);
    expect(rec.find((r) => r.type === "cycle" && r.kind === "speed")?.value).toBe("24 km/sa");
    expect(rec.find((r) => r.type === "cycle" && r.kind === "pace")).toBeUndefined();
  });
  it("needs a distance (and at least 1 km) for pace, and gives a tie to the earlier workout", () => {
    expect(sportRecords([run("a", 3, 30)]).map((r) => r.kind)).toEqual(["duration"]);
    expect(sportRecords([run("a", 3, 5, 0.5)]).map((r) => r.kind).sort()).toEqual(["distance", "duration"]);
    expect(sportRecords([run("a", 9, 30, 5), run("b", 2, 30, 5)]).find((r) => r.kind === "duration")?.entry_id).toBe("a");
  });
  it("ignores entries with an unknown type or no time", () => {
    expect(sportRecords([{ id: "x", recorded_at: daysAgo(1), data: { type: "darts", minutes: 30 } }, run("y", 1, 0)])).toEqual([]);
  });
});

describe("newRecords", () => {
  const run = (id: string, d: number, minutes: number, km?: number) => ({ id, recorded_at: daysAgo(d), data: { type: "run", minutes, ...(km ? { km } : {}) } });
  it("reports only records that beat an existing one", () => {
    const prev = [run("a", 10, 30, 5), run("b", 5, 40, 6)];
    const fresh = newRecords(run("n", 0, 50, 10), prev);
    // 10 km in 50 min is 5:00 /km: faster than 6:00 and 6:40, so the pace record falls too.
    expect(fresh.map((r) => r.kind).sort()).toEqual(["distance", "duration", "pace"]);
    expect(fresh.find((r) => r.kind === "distance")?.value).toBe("10 km");
    expect(newRecords(run("m", 0, 70, 9), prev).map((r) => r.kind).sort()).toEqual(["distance", "duration"]); // 7:47 /km is slower
  });
  it("treats the first workout of a type as a starting point, not a record", () => {
    expect(newRecords(run("n", 0, 50, 10), [])).toEqual([]);
    expect(newRecords({ id: "s", recorded_at: daysAgo(0), data: { type: "swim", minutes: 30 } }, [run("a", 5, 30, 5)])).toEqual([]);
  });
  it("reports nothing when the workout is not better", () => {
    expect(newRecords(run("n", 0, 20, 3), [run("a", 5, 30, 5)])).toEqual([]);
  });
  it("only counts a category the earlier workouts also had (no distance before = no distance record)", () => {
    expect(newRecords(run("n", 0, 20, 3), [run("a", 5, 30)]).map((r) => r.kind)).toEqual([]);
  });
});

describe("weeklySport", () => {
  it("counts workouts and minutes in the last 7 days", () => {
    const w = [
      { id: "1", recorded_at: daysAgo(1), data: { type: "run", minutes: 30 } },
      { id: "2", recorded_at: daysAgo(4), data: { type: "gym", minutes: 45 } },
      { id: "3", recorded_at: daysAgo(10), data: { type: "run", minutes: 60 } },
    ];
    expect(weeklySport(w, now)).toEqual({ count: 2, minutes: 75 });
  });
});
