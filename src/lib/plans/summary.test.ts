import { describe, expect, it } from "vitest";
import { summarizeUsage } from "./summary";

describe("summarizeUsage", () => {
  const today = "2026-12-05";
  it("is all zeros without usage", () => {
    const s = summarizeUsage([], today);
    expect(s).toMatchObject({ messages: 0, webSearches: 0, activeDays: 0 });
    expect(s.perDay).toHaveLength(30);
    expect(s.perDay[0].day).toBe("2026-11-06");
    expect(s.perDay[29]).toEqual({ day: today, messages: 0 });
  });
  it("sums the window and ignores rows outside it", () => {
    const s = summarizeUsage(
      [
        { day: "2026-11-05", messages: 9, web_searches: 9 }, // 31 days ago
        { day: "2026-11-06", messages: 3, web_searches: 1 },
        { day: "2026-12-01", messages: 0, web_searches: 0 }, // row left by a given-back message
        { day: "2026-12-05", messages: 7, web_searches: 2 },
        { day: "2026-12-06", messages: 5, web_searches: 5 }, // future
      ],
      today,
    );
    expect(s).toMatchObject({ messages: 10, webSearches: 3, activeDays: 2 });
    expect(s.perDay[0].messages).toBe(3);
    expect(s.perDay[29].messages).toBe(7);
  });
  it("supports a shorter window", () => {
    const s = summarizeUsage([{ day: "2026-11-28", messages: 4, web_searches: 0 }], today, 7);
    expect(s.perDay).toHaveLength(7);
    expect(s.messages).toBe(0);
  });
});
