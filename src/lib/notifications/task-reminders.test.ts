import { describe, expect, it } from "vitest";
import { dueAt, taskRefKey, taskReminders, type DueTask } from "./task-reminders";

const today = "2026-12-05";
// 14:30 in Türkiye (UTC+3) is 11:30 UTC.
const at = (hhmmUtc: string) => Date.parse(`${today}T${hhmmUtc}:00Z`);
const task = (over: Partial<DueTask>): DueTask => ({
  id: "t1",
  title: "Ahmet'i ara",
  due_date: today,
  due_time: null,
  priority: "normal",
  ...over,
});

describe("dueAt", () => {
  it("reads the task's time as Türkiye time, also in Postgres format", () => {
    expect(dueAt(task({ due_time: "14:30" }))).toBe(at("11:30"));
    expect(dueAt(task({ due_time: "14:30:00" }))).toBe(at("11:30"));
    expect(dueAt(task({}))).toBeNull();
  });
});

describe("taskReminders", () => {
  it("reminds a timed task once its time has come, not before", () => {
    const t = task({ due_time: "14:30" });
    expect(taskReminders([t], at("11:29"), today, "14:29", new Set())).toEqual([]);
    const [r] = taskReminders([t], at("11:31"), today, "14:31", new Set());
    expect(r.title).toBe("Görev zamanı: Ahmet'i ara");
    expect(r.body).toMatch(/^Saat 14:30\./);
    expect(r.refKeys).toEqual(["t1@2026-12-05T14:30"]);
  });

  it("gives up on a timed reminder an hour after its time", () => {
    expect(taskReminders([task({ due_time: "14:30" })], at("12:31"), today, "15:31", new Set())).toEqual([]);
  });

  it("announces date-only tasks due today from 09:00, listing several in one push", () => {
    const tasks = [task({ id: "a", title: "Rapor" }), task({ id: "b", title: "Fatura öde", priority: "high" })];
    expect(taskReminders(tasks, at("05:00"), today, "08:00", new Set())).toEqual([]);
    const [r] = taskReminders(tasks, at("06:30"), today, "09:30", new Set());
    expect(r.title).toBe("Bugün yapılacak 2 görevin var");
    expect(r.body.split("\n")).toEqual(["❗ Fatura öde", "• Rapor"]);
    expect(r.refKeys).toEqual(["b@2026-12-05", "a@2026-12-05"]);
  });

  it("skips tasks already reminded, and reminds again after a reschedule", () => {
    const t = task({ due_time: "14:30" });
    expect(taskReminders([t], at("11:31"), today, "14:31", new Set([taskRefKey(t)]))).toEqual([]);
    const moved = { ...t, due_time: "15:00" };
    expect(taskReminders([moved], at("12:01"), today, "15:01", new Set([taskRefKey(t)]))).toHaveLength(1);
  });
});
