import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));
const store = vi.hoisted(() => ({
  hasHealthConsent: vi.fn(),
  addHealthEntry: vi.fn(),
  listHealthEntries: vi.fn(),
  getHealthProfile: vi.fn(),
  deleteHealthEntry: vi.fn(),
  newSportRecords: vi.fn(),
  CONSENT_REQUIRED: { consent_required: true, message: "rıza gerekli", url: "/saglik" },
}));
vi.mock("@/lib/health/store", () => store);
import { deleteHealthEntryTool, getHealthSummary, listHealthEntriesTool, logHealthEntry, logLifestyleEntry } from "./health";

const ctx = { userId: "u1", agent: "core" };
const saved = { id: "e1", recorded_at: "2026-12-06T07:00:00.000Z", headline: "130/85 mmHg", assessment: { level: "watch", label: "Yüksek-normal" } };

beforeEach(() => {
  Object.values(store).forEach((f) => typeof f === "function" && "mockReset" in f && f.mockReset());
  store.hasHealthConsent.mockResolvedValue(true);
  store.addHealthEntry.mockResolvedValue({ ok: true, entry: saved });
  store.getHealthProfile.mockResolvedValue({ height_cm: null, goal_weight_kg: null });
  store.listHealthEntries.mockResolvedValue([]);
  store.newSportRecords.mockResolvedValue([]);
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

  it("lifestyle tool: maps sleep, activity and workout fields and needs consent", async () => {
    await logLifestyleEntry.execute(ctx, logLifestyleEntry.input.parse({ metric: "sleep", sleep_bed: "23:30", sleep_wake: "07:00", sleep_quality: 4 }));
    expect(store.addHealthEntry).toHaveBeenLastCalledWith(
      "u1",
      expect.objectContaining({ metric: "sleep", source: "chat", values: expect.objectContaining({ bed: "23:30", wake: "07:00", quality: 4 }) }),
    );
    await logLifestyleEntry.execute(ctx, logLifestyleEntry.input.parse({ metric: "activity", active_minutes: 45, steps: 8200 }));
    expect(store.addHealthEntry).toHaveBeenLastCalledWith("u1", expect.objectContaining({ values: expect.objectContaining({ active_min: 45, steps: 8200 }) }));
    await logLifestyleEntry.execute(ctx, logLifestyleEntry.input.parse({ metric: "sport", sport_type: "run", sport_minutes: 28, sport_km: 5 }));
    expect(store.addHealthEntry).toHaveBeenLastCalledWith("u1", expect.objectContaining({ values: expect.objectContaining({ type: "run", minutes: 28, km: 5 }) }));

    store.hasHealthConsent.mockResolvedValue(false);
    store.addHealthEntry.mockClear();
    expect(await logLifestyleEntry.execute(ctx, logLifestyleEntry.input.parse({ metric: "sleep", sleep_bed: "23:00", sleep_wake: "07:00" }))).toMatchObject({ consent_required: true });
    expect(store.addHealthEntry).not.toHaveBeenCalled();
  });

  it("lifestyle tool: reports broken workout records, and only for workouts", async () => {
    store.newSportRecords.mockResolvedValue([{ label: "Koşu · en uzun mesafe", value: "10 km" }]);
    const run = await logLifestyleEntry.execute(ctx, logLifestyleEntry.input.parse({ metric: "sport", sport_type: "run", sport_minutes: 50, sport_km: 10 }));
    expect(run).toMatchObject({ saved: true, new_records: ["Koşu · en uzun mesafe: 10 km"] });
    expect(store.newSportRecords).toHaveBeenCalledWith("u1", "e1");

    store.newSportRecords.mockClear();
    const sleep = await logLifestyleEntry.execute(ctx, logLifestyleEntry.input.parse({ metric: "sleep", sleep_bed: "23:00", sleep_wake: "07:00" }));
    expect(sleep).not.toHaveProperty("new_records");
    expect(store.newSportRecords).not.toHaveBeenCalled();
  });

  it("the two logging tools split the metrics between them", () => {
    expect(logHealthEntry.input.safeParse({ metric: "sleep" }).success).toBe(false);
    expect(logLifestyleEntry.input.safeParse({ metric: "heart" }).success).toBe(false);
    expect(logLifestyleEntry.redactAuditInput).toBe(true);
    expect(logLifestyleEntry.autoByDefault).toBe(true);
    expect(logLifestyleEntry.summarize(logLifestyleEntry.input.parse({ metric: "sleep", sleep_bed: "23:00", sleep_wake: "07:00" }))).toBe("Sağlık kaydı eklendi (Uyku Takibi)");
  });

  it("delete always goes to approval and is not auto by default", () => {
    expect(deleteHealthEntryTool).toMatchObject({ kind: "write" });
    expect(deleteHealthEntryTool.autoByDefault).toBeUndefined();
    expect(logHealthEntry.autoByDefault).toBe(true);
  });
});
