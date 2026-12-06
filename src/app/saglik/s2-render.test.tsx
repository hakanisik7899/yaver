import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ addHealthEntryAction: vi.fn() }));
import { summarize } from "@/lib/health/summary";
import { EntryForm } from "./entry-form";
import { Extras } from "./extras";

const now = Date.parse("2026-12-06T12:00:00Z");
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

describe("EntryForm", () => {
  it("sleep: asks bed and wake time and the wake-up day, but not the computed duration", () => {
    const html = renderToStaticMarkup(<EntryForm metric="sleep" maxLocal="2026-12-06T15:00" />);
    expect(html.match(/type="time"/g)).toHaveLength(2);
    expect(html).toContain('name="date"');
    expect(html).toContain('max="2026-12-06"');
    expect(html).not.toContain('name="minutes"');
    expect(html).not.toContain('name="when"');
    expect(html).toContain("Uyanış günü");
  });

  it("sport: a type list and a start time", () => {
    const html = renderToStaticMarkup(<EntryForm metric="sport" maxLocal="2026-12-06T15:00" />);
    expect(html).toContain("Koşu");
    expect(html).toContain("Yoga / Pilates");
    expect(html).toContain('name="when"');
    expect(html).toContain("Başlangıç zamanı");
  });

  it("vitals keep the date-time field", () => {
    const html = renderToStaticMarkup(<EntryForm metric="blood_pressure" maxLocal="2026-12-06T15:00" />);
    expect(html).toContain('type="datetime-local"');
    expect(html).toContain("Büyük tansiyon");
  });
});

describe("Extras", () => {
  const sleepNight = (d: number) => ({ recorded_at: daysAgo(d), data: { bed: "23:00", wake: "07:00", minutes: 480 } });

  it("sleep: bedtime regularity", () => {
    const html = renderToStaticMarkup(<Extras metric="sleep" s={summarize("sleep", [sleepNight(1), sleepNight(2), sleepNight(3)], now)} />);
    expect(html).toContain("23:00");
    expect(html).toContain("düzenli");
  });

  it("activity: progress bar with the weekly total and an accessible name", () => {
    const s = summarize("activity", [{ recorded_at: daysAgo(1), data: { active_min: 90, steps: 7000 } }], now);
    const html = renderToStaticMarkup(<Extras metric="activity" s={s} />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="90"');
    expect(html).toContain("Haftalık hedefe 60 dk kaldı");
    expect(html).toContain("7.000 adım");
  });

  it("sport: records list, and an empty state without workouts", () => {
    const s = summarize("sport", [{ id: "a", recorded_at: daysAgo(1), data: { type: "run", minutes: 30, km: 5 } }], now);
    const html = renderToStaticMarkup(<Extras metric="sport" s={s} />);
    expect(html).toContain("Koşu · en uzun mesafe");
    expect(html).toContain("5 km");
    expect(renderToStaticMarkup(<Extras metric="sport" s={summarize("sport", [], now)} />)).toContain("İlk antrenmanını");
  });

  it("renders nothing for the vitals", () => {
    expect(renderToStaticMarkup(<Extras metric="heart" s={summarize("heart", [], now)} />)).toBe("");
  });
});
