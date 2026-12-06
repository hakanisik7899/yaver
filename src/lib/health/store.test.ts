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
import { addHealthEntry, deleteHealthEntry, endCycleEntry, hasHealthConsent } from "./store";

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
