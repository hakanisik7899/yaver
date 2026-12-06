import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ addPeriodAction: vi.fn(), endPeriodAction: vi.fn() }));
import { CycleForm } from "./cycle-form";
import { EndPeriodButton } from "./end-period-button";

describe("CycleForm", () => {
  const html = renderToStaticMarkup(<CycleForm today="2026-12-06" />);
  it("defaults the start day to today and does not allow a future day", () => {
    expect(html).toContain('name="start"');
    expect(html).toContain('value="2026-12-06"');
    expect(html.match(/max="2026-12-06"/g)).toHaveLength(2); // start and end
  });
  it("offers flow levels and every symptom as a checkbox", () => {
    for (const label of ["Hafif", "Orta", "Yoğun", "Kramp", "Baş ağrısı", "Ruh hali değişimi", "Göğüs hassasiyeti"]) expect(html).toContain(label);
    expect(html.match(/name="symptoms"/g)).toHaveLength(9);
    expect(html).toContain("henüz bitmediyse boş bırak");
  });
});

describe("EndPeriodButton", () => {
  it("renders the action", () => {
    expect(renderToStaticMarkup(<EndPeriodButton id="e1" />)).toContain("Adet bitti");
  });
});
