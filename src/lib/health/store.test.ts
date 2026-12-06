import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A fake Supabase client: every method records its call and returns the chain; awaiting the
// chain takes the next queued result.
const db = vi.hoisted(() => {
  const state = { calls: [] as unknown[][], queue: [] as { data: unknown; error: unknown }[] };
  const chain: unknown = new Proxy(() => undefined, {
    get(_t, prop) {
      if (prop === "then") {
        return (resolve: (v: unknown) => unknown) => Promise.resolve(state.queue.shift() ?? { data: null, error: null }).then(resolve);
      }
      return (...args: unknown[]) => {
        state.calls.push([String(prop), ...args]);
        return chain;
      };
    },
  });
  return { state, chain };
});
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.chain, createClient: async () => db.chain }));

import { addDays, todayLocal } from "@/lib/time";
import { HEALTH_CONSENT_VERSION } from "./consent";
import { localToIso } from "./metrics";
import { addHealthEntry, addReminder, deleteHealthEntry, endCycleEntry, hasHealthConsent, loadWeekEntries, revokeHealthConsent } from "./store";

const today = todayLocal();
const day = (n: number) => addDays(today, n);
const called = (name: string) => db.state.calls.filter((c) => c[0] === name);
const queue = (...results: { data?: unknown; error?: unknown }[]) => db.state.queue.push(...results.map((r) => ({ data: r.data ?? null, error: r.error ?? null })));

beforeEach(() => {
  db.state.calls.length = 0;
  db.state.queue.length = 0;
});

describe("consent version", () => {
  it("counts only a consent given for the current text", async () => {
    queue({ data: { version: HEALTH_CONSENT_VERSION } });
    expect(await hasHealthConsent("u1")).toBe(true);
    queue({ data: { version: HEALTH_CONSENT_VERSION - 1 } });
    expect(await hasHealthConsent("u1")).toBe(false);
    queue({ data: null });
    expect(await hasHealthConsent("u1")).toBe(false);
  });
});

describe("deleteHealthEntry (the chat tool's delete)", () => {
  it("never deletes a cycle entry", async () => {
    queue({ data: [{ id: "e1" }] });
    expect(await deleteHealthEntry("u1", "e1")).toBe(true);
    expect(called("neq")).toEqual([["neq", "metric", "cycle"]]);
    expect(called("eq")).toEqual([["eq", "id", "e1"], ["eq", "user_id", "u1"]]);
  });
  it("reports false when nothing was deleted", async () => {
    queue({ data: [] });
    expect(await deleteHealthEntry("u1", "e1")).toBe(false);
  });
});

describe("addHealthEntry for the cycle", () => {
  const add = (values: Record<string, unknown>) => addHealthEntry("u1", { metric: "cycle", values, source: "manual" });

  it("dates the period by its first day and stores it", async () => {
    queue({ data: [] }, { data: { id: "new" } });
    const r = await add({ start: day(-3), end: day(-1), flow: "medium", symptoms: ["cramps"] });
    expect(r).toMatchObject({ ok: true, entry: { id: "new", headline: expect.stringContaining("3 gün") } });
    const [, row] = called("insert")[0] as [string, Record<string, unknown>];
    expect(row).toMatchObject({ user_id: "u1", metric: "cycle", source: "manual", recorded_at: localToIso(day(-3), "00:00"), data: { start: day(-3), end: day(-1), flow: "medium", symptoms: ["cramps"] } });
  });

  it("refuses a start or end day in the future, and writes nothing", async () => {
    expect(await add({ start: day(1) })).toEqual({ ok: false, message: "Başlangıç günü gelecekte olamaz." });
    expect(await add({ start: day(-1), end: day(1) })).toEqual({ ok: false, message: "Bitiş günü gelecekte olamaz." });
    expect(called("insert")).toHaveLength(0);
  });

  it("refuses a second period within two days of an existing one", async () => {
    queue({ data: [{ id: "x" }] });
    expect(await add({ start: day(-5) })).toEqual({ ok: false, message: "Bu tarihe yakın bir adet kaydın zaten var." });
    expect(called("insert")).toHaveLength(0);
    // The look-around window is two days each side of the start.
    const [lo, hi] = [called("gte")[0], called("lte")[0]];
    const start = Date.parse(localToIso(day(-5), "00:00"));
    expect(Date.parse(lo[2] as string)).toBe(start - 2 * 86_400_000);
    expect(Date.parse(hi[2] as string)).toBe(start + 2 * 86_400_000);
  });

  it("validates the values before touching the database", async () => {
    expect(await add({ start: day(-5), end: day(-9) })).toMatchObject({ ok: false });
    expect(called("select")).toHaveLength(0);
  });
});

describe("endCycleEntry", () => {
  it("only reads and updates cycle entries of the user, and writes the end day", async () => {
    queue({ data: { data: { start: day(-4), flow: "light" } } }, { data: null });
    expect(await endCycleEntry("u1", "e1", day(0))).toEqual({ ok: true });
    expect(called("eq")).toEqual(expect.arrayContaining([["eq", "metric", "cycle"], ["eq", "user_id", "u1"], ["eq", "id", "e1"]]));
    expect(called("update")).toEqual([["update", { data: { start: day(-4), end: day(0), flow: "light" } }]]);
  });
  it("says so when the entry is missing, the end is in the future, or before the start", async () => {
    queue({ data: null });
    expect(await endCycleEntry("u1", "e1", day(0))).toEqual({ ok: false, message: "Kayıt bulunamadı." });
    queue({ data: { data: { start: day(-4) } } });
    expect(await endCycleEntry("u1", "e1", day(1))).toEqual({ ok: false, message: "Bitiş günü gelecekte olamaz." });
    queue({ data: { data: { start: day(-4) } } });
    expect(await endCycleEntry("u1", "e1", day(-6))).toMatchObject({ ok: false });
    expect(called("update")).toHaveLength(0);
  });
});

describe("reminders", () => {
  it("can never be set for the menstrual cycle or an unknown metric, and writes nothing", async () => {
    expect(await addReminder("u1", "cycle", "08:00")).toEqual({ ok: false, message: "Bu başlık için hatırlatma kurulamaz." });
    expect(await addReminder("u1", "mood", "08:00")).toMatchObject({ ok: false });
    expect(called("insert")).toHaveLength(0);
    expect(called("from")).toHaveLength(0);
  });
  it("needs a valid time", async () => {
    expect(await addReminder("u1", "weight", "25:00")).toEqual({ ok: false, message: "Saat geçersiz." });
  });
  it("is capped per user and rejects a duplicate", async () => {
    queue({ data: Array.from({ length: 8 }, (_, i) => ({ id: String(i), metric: "weight", remind_time: "08:00" })) });
    expect(await addReminder("u1", "weight", "09:00")).toEqual({ ok: false, message: "En fazla 8 hatırlatma kurabilirsin." });
    queue({ data: [] }, { error: { code: "23505" } });
    expect(await addReminder("u1", "weight", "08:00")).toEqual({ ok: false, message: "Bu hatırlatma zaten var." });
  });
  it("saves a valid reminder", async () => {
    queue({ data: [] }, {});
    expect(await addReminder("u1", "blood_pressure", "08:30")).toEqual({ ok: true });
    expect(called("insert")).toEqual([["insert", { user_id: "u1", metric: "blood_pressure", remind_time: "08:30" }]]);
  });
});

describe("loadWeekEntries", () => {
  it("never reads the cycle or the burnout answers, and groups rows by metric", async () => {
    queue({ data: [
      { id: "1", metric: "sleep", recorded_at: "2026-12-05T06:00:00Z", data: { minutes: 450 } },
      { id: "2", metric: "sleep", recorded_at: "2026-12-04T06:00:00Z", data: { minutes: 400 } },
      { id: "3", metric: "weight", recorded_at: "2026-12-05T06:00:00Z", data: { kg: 75 } },
    ] });
    const out = await loadWeekEntries("u1", Date.parse("2026-12-06T12:00:00Z"));
    expect(called("neq")).toEqual([["neq", "metric", "cycle"], ["neq", "metric", "burnout"]]);
    expect(out.sleep).toHaveLength(2);
    expect(out.weight).toHaveLength(1);
    expect(out).not.toHaveProperty("cycle");
  });
});

describe("revokeHealthConsent", () => {
  it("deletes the entries, reminders, profile and the consent itself, data before consent", async () => {
    await revokeHealthConsent("u1");
    const tables = db.state.calls.filter((c) => c[0] === "from").map((c) => c[1]);
    expect(tables).toEqual(["health_entries", "health_reminders", "health_profile", "health_consents"]);
  });
});

