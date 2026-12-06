import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));
const store = vi.hoisted(() => ({
  hasHealthConsent: vi.fn(),
  addHealthEntry: vi.fn(),
  listHealthEntries: vi.fn(),
  getHealthProfile: vi.fn(),
  deleteHealthEntry: vi.fn(),
  CONSENT_REQUIRED: { consent_required: true, message: "rıza gerekli", url: "/saglik" },
}));
vi.mock("@/lib/health/store", () => store);
import { deleteHealthEntryTool, getHealthSummary, listHealthEntriesTool, logHealthEntry } from "./health";

const ctx = { userId: "u1", agent: "core" };
const saved = { id: "e1", recorded_at: "2026-12-06T07:00:00.000Z", headline: "130/85 mmHg", assessment: { level: "watch", label: "Yüksek-normal" } };

beforeEach(() => {
  Object.values(store).forEach((f) => typeof f === "function" && "mockReset" in f && f.mockReset());
  store.hasHealthConsent.mockResolvedValue(true);
  store.addHealthEntry.mockResolvedValue({ ok: true, entry: saved });
  store.getHealthProfile.mockResolvedValue({ height_cm: null, goal_weight_kg: null });
  store.listHealthEntries.mockResolvedValue([]);
});

describe("health tools", () => {
  it("never touch data before consent", async () => {
    store.hasHealthConsent.mockResolvedValue(false);
    const input = logHealthEntry.input.parse({ metric: "blood_pressure", systolic: 130, diastolic: 85 });
    expect(await logHealthEntry.execute(ctx, input)).toMatchObject({ consent_required: true });
    expect(await listHealthEntriesTool.execute(ctx, { metric: "heart", days: 30 })).toMatchObject({ consent_required: true });
    expect(await getHealthSummary.execute(ctx, { metric: "heart" })).toMatchObject({ consent_required: true });
    expect(store.addHealthEntry).not.toHaveBeenCalled();
    expect(store.listHealthEntries).not.toHaveBeenCalled();
  });

  it("maps the flat tool fields to each metric's stored values and marks the source as chat", async () => {
    await logHealthEntry.execute(ctx, logHealthEntry.input.parse({ metric: "blood_sugar", glucose_mgdl: 98, glucose_context: "fasting" }));
    expect(store.addHealthEntry).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ metric: "blood_sugar", source: "chat", values: expect.objectContaining({ mgdl: 98, context: "fasting" }) }),
    );
    await logHealthEntry.execute(ctx, logHealthEntry.input.parse({ metric: "spo2", spo2_pct: 97, date: "2026-12-05", time: "08:30" }));
    expect(store.addHealthEntry).toHaveBeenLastCalledWith(
      "u1",
      expect.objectContaining({ metric: "spo2", date: "2026-12-05", time: "08:30", values: expect.objectContaining({ spo2: 97 }) }),
    );
  });

  it("returns the stored value with its assessment, and the validation error when the values are bad", async () => {
    const ok = await logHealthEntry.execute(ctx, logHealthEntry.input.parse({ metric: "blood_pressure", systolic: 130, diastolic: 85 }));
    expect(ok).toMatchObject({ saved: true, entry_id: "e1", value: "130/85 mmHg", assessment: { label: "Yüksek-normal" } });

    store.addHealthEntry.mockResolvedValue({ ok: false, message: "Büyük tansiyon geçerli bir sayı olmalı (60–260 mmHg)." });
    const bad = await logHealthEntry.execute(ctx, logHealthEntry.input.parse({ metric: "blood_pressure", systolic: 13, diastolic: 8 }));
    expect(bad).toEqual({ saved: false, error: "Büyük tansiyon geçerli bir sayı olmalı (60–260 mmHg)." });
  });

  it("hints at the missing height when a weight cannot be judged", async () => {
    store.addHealthEntry.mockResolvedValue({ ok: true, entry: { ...saved, headline: "74,5 kg", assessment: null } });
    const out = (await logHealthEntry.execute(ctx, logHealthEntry.input.parse({ metric: "weight", weight_kg: 74.5 }))) as { assessment: { note: string } };
    expect(out.assessment.note).toContain("boy");
  });

  it("rejects unknown fields and metrics that are not enabled yet", () => {
    expect(logHealthEntry.input.safeParse({ metric: "heart", bpm: 70, extra: 1 }).success).toBe(false);
    expect(logHealthEntry.input.safeParse({ metric: "sleep" }).success).toBe(false);
  });

  it("keep health values out of every summary line and audit input", () => {
    const input = logHealthEntry.input.parse({ metric: "blood_pressure", systolic: 131, diastolic: 87 });
    expect(logHealthEntry.summarize(input)).toBe("Sağlık kaydı eklendi (Tansiyon)");
    expect(logHealthEntry.summarize(input)).not.toMatch(/131|87/);
    for (const t of [logHealthEntry, listHealthEntriesTool, getHealthSummary, deleteHealthEntryTool]) expect(t.redactAuditInput).toBe(true);
  });

  it("delete always goes to approval and is not auto by default", () => {
    expect(deleteHealthEntryTool).toMatchObject({ kind: "write" });
    expect(deleteHealthEntryTool.autoByDefault).toBeUndefined();
    expect(logHealthEntry.autoByDefault).toBe(true);
  });
});
