import { describe, expect, it } from "vitest";
import { weeklyDigest } from "./digest";

const now = Date.parse("2026-12-07T09:00:00Z");
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();

describe("weeklyDigest", () => {
  it("has nothing to say without entries from the last 7 days", () => {
    expect(weeklyDigest({}, now)).toEqual({ lines: [], pushBody: null, hasData: false });
    expect(weeklyDigest({ heart: [{ recorded_at: ago(8), data: { bpm: 70 } }] }, now).hasData).toBe(false);
  });

  it("writes detail lines with values for the app", () => {
    const d = weeklyDigest(
      {
        sleep: [{ recorded_at: ago(1), data: { minutes: 420 } }, { recorded_at: ago(2), data: { minutes: 480 } }],
        activity: [{ recorded_at: ago(1), data: { active_min: 60 } }, { recorded_at: ago(3), data: { active_min: 90 } }],
        sport: [{ recorded_at: ago(2), data: { type: "run", minutes: 30 } }],
        blood_pressure: [{ recorded_at: ago(1), data: { systolic: 120, diastolic: 80 } }, { recorded_at: ago(2), data: { systolic: 130, diastolic: 86 } }],
        weight: [{ recorded_at: ago(6), data: { kg: 75 } }, { recorded_at: ago(1), data: { kg: 74.2 } }],
      },
      now,
    );
    const text = Object.fromEntries(d.lines.map((l) => [l.metric, l.text]));
    expect(text.sleep).toBe("2 gece, ortalama 7 sa 30 dk");
    expect(text.activity).toBe("150 dk hareket (haftalık hedef 150 dk)");
    expect(text.sport).toBe("1 antrenman, 30 dk");
    expect(text.blood_pressure).toBe("2 ölçüm, ortalama 125/83 mmHg");
    expect(text.weight).toBe("75 → 74,2 kg (-0,8 kg)");
  });

  it("keeps vital-sign values out of the push text (it can show on a lock screen)", () => {
    const d = weeklyDigest(
      {
        sleep: [{ recorded_at: ago(1), data: { minutes: 450 } }],
        activity: [{ recorded_at: ago(1), data: { active_min: 45 } }],
        blood_pressure: [{ recorded_at: ago(1), data: { systolic: 152, diastolic: 97 } }],
        blood_sugar: [{ recorded_at: ago(2), data: { mgdl: 231, context: "random" } }],
        weight: [{ recorded_at: ago(2), data: { kg: 91.4 } }],
        heart: [{ recorded_at: ago(2), data: { bpm: 111 } }],
      },
      now,
    );
    expect(d.pushBody).toBe("Bu hafta: ort. 7 sa 30 dk uyku · 45 dk hareket · 4 ölçüm kaydı. Ayrıntılar Yaver'de.");
    for (const secret of ["152", "97", "231", "91", "111", "mmHg", "mg/dL"]) expect(d.pushBody).not.toContain(secret);
  });

  it("can have a push with only vital counts", () => {
    expect(weeklyDigest({ spo2: [{ recorded_at: ago(1), data: { spo2: 97 } }] }, now).pushBody).toBe("Bu hafta: 1 ölçüm kaydı. Ayrıntılar Yaver'de.");
  });
});
