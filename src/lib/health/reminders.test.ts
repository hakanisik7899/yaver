import { describe, expect, it } from "vitest";
import { dueReminders, MAX_REMINDERS, reminderMessage, reminderRefKey } from "./reminders";

const r = (id: string, metric: string, time: string) => ({ id, metric, remind_time: time });
const today = "2026-12-07";
const none = new Set<string>();

describe("dueReminders", () => {
  const list = [r("a", "blood_pressure", "08:00:00"), r("b", "weight", "07:30"), r("c", "blood_sugar", "21:00")];

  it("is due from its time for one hour, not before or after", () => {
    expect(dueReminders(list, "07:29", today, none, none)).toEqual([]);
    expect(dueReminders(list, "07:30", today, none, none).map((x) => x.id)).toEqual(["b"]);
    expect(dueReminders(list, "08:20", today, none, none).map((x) => x.id)).toEqual(["b", "a"]); // b (07:30) is 50 min old, still inside its hour
    expect(dueReminders(list, "08:30", today, none, none).map((x) => x.id)).toEqual(["a"]); // b is now exactly an hour old: over
    expect(dueReminders(list, "09:05", today, none, none)).toEqual([]);
  });
  it("lists several in order of time", () => {
    expect(dueReminders(list, "08:10", today, none, none).map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("skips what was already sent today, and a metric already logged today", () => {
    const sent = new Set([reminderRefKey(list[0], today)]);
    expect(dueReminders(list, "08:10", today, sent, none).map((x) => x.id)).toEqual(["b"]);
    expect(dueReminders(list, "08:10", today, none, new Set(["weight"])).map((x) => x.id)).toEqual(["a"]);
  });
  it("is sent again the next day", () => {
    const sent = new Set([reminderRefKey(list[0], today)]);
    expect(dueReminders(list, "08:10", "2026-12-08", sent, none).map((x) => x.id)).toContain("a");
  });
  it("has a sane cap", () => {
    expect(MAX_REMINDERS).toBeLessThanOrEqual(10);
  });
});

describe("reminderMessage", () => {
  it("names the one metric, or lists several", () => {
    expect(reminderMessage([r("a", "blood_pressure", "08:00")])).toEqual({ title: "Ölçüm zamanı: Tansiyon", body: "Ölçümünü Yaver'e kaydetmeyi unutma." });
    expect(reminderMessage([r("a", "weight", "08:00"), r("b", "sleep", "08:00")])).toEqual({ title: "Ölçüm zamanı", body: "• Kilo\n• Uyku Takibi" });
  });
});
