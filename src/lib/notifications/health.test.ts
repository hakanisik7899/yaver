import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./send", () => ({ notifyUser: vi.fn(async () => "sent") }));
const store = vi.hoisted(() => ({ hasHealthConsent: vi.fn(), listReminders: vi.fn(), loadWeekEntries: vi.fn() }));
vi.mock("@/lib/health/store", () => store);

// Fake database: each table returns the rows set for it.
const tables = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]> }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const chain: unknown = new Proxy(() => undefined, {
        get: (_t, prop) => (prop === "then" ? (res: (v: unknown) => unknown) => Promise.resolve({ data: tables.rows[table] ?? [], error: null }).then(res) : () => chain),
      });
      return chain;
    },
  }),
}));

import { DEFAULT_PREFS } from "./rules";
import { healthNotifications } from "./health";
import { notifyUser } from "./send";

const notify = vi.mocked(notifyUser);
const MONDAY = "2026-12-07";
const TUESDAY = "2026-12-08";
const now = new Date(`${MONDAY}T07:30:00Z`); // 10:30 in Türkiye
const run = (today: string, time: string) => healthNotifications("u1", now, today, time, DEFAULT_PREFS);
const rem = (id: string, metric: string, remind_time: string) => ({ id, metric, remind_time });
const week = { sleep: [{ id: "s", recorded_at: "2026-12-05T06:00:00.000Z", data: { minutes: 450 }, note: null, source: "manual" }], blood_pressure: [{ id: "b", recorded_at: "2026-12-05T06:00:00.000Z", data: { systolic: 150, diastolic: 95 }, note: null, source: "manual" }] };

beforeEach(() => {
  notify.mockClear();
  tables.rows = {};
  store.hasHealthConsent.mockResolvedValue(true);
  store.listReminders.mockResolvedValue([]);
  store.loadWeekEntries.mockResolvedValue({});
});

describe("measurement reminders", () => {
  it("does nothing without consent", async () => {
    store.hasHealthConsent.mockResolvedValue(false);
    store.listReminders.mockResolvedValue([rem("a", "weight", "08:00")]);
    expect(await run(MONDAY, "08:10")).toEqual([]);
    expect(store.listReminders).not.toHaveBeenCalled();
  });

  it("sends one push for what is due, with the reminder keys and a link to the health page", async () => {
    store.listReminders.mockResolvedValue([rem("a", "blood_pressure", "08:00:00"), rem("b", "weight", "08:05")]);
    await run(TUESDAY, "08:10");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][1]).toMatchObject({
      kind: "health_reminders",
      refKey: `a@${TUESDAY}`,
      extraRefKeys: [`b@${TUESDAY}`],
      title: "Ölçüm zamanı",
      url: "/saglik",
    });
  });

  it("is quiet before the time, after the hour, when already sent, and when the metric was logged today", async () => {
    store.listReminders.mockResolvedValue([rem("a", "weight", "08:00")]);
    await run(TUESDAY, "07:59");
    await run(TUESDAY, "09:00");
    tables.rows = { notification_log: [{ ref_key: `a@${TUESDAY}` }] };
    await run(TUESDAY, "08:10");
    tables.rows = { health_entries: [{ metric: "weight" }] };
    await run(TUESDAY, "08:10");
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("weekly summary", () => {
  it("goes out on Monday daytime with counts and sleep, never with vital-sign values", async () => {
    store.loadWeekEntries.mockResolvedValue(week);
    await run(MONDAY, "10:30");
    expect(notify).toHaveBeenCalledTimes(1);
    const msg = notify.mock.calls[0][1];
    expect(msg).toMatchObject({ kind: "health_reminders", refKey: `weekly@${MONDAY}`, title: "Haftalık sağlık özetin", url: "/saglik" });
    expect(msg.body).toBe("Bu hafta: ort. 7 sa 30 dk uyku · 1 ölçüm kaydı. Ayrıntılar Yaver'de.");
    expect(msg.body).not.toMatch(/150|95|mmHg/);
  });

  it("stays quiet on other days, before 09:00, and without data", async () => {
    store.loadWeekEntries.mockResolvedValue(week);
    await run(TUESDAY, "10:30");
    await run(MONDAY, "08:30");
    store.loadWeekEntries.mockResolvedValue({});
    await run(MONDAY, "10:30");
    expect(notify).not.toHaveBeenCalled();
  });
});
