import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ addReminderAction: vi.fn(), removeReminderAction: vi.fn() }));
import { ReminderForm, RemoveReminderButton } from "./reminder-controls";

describe("ReminderForm", () => {
  const html = renderToStaticMarkup(<ReminderForm />);
  it("offers every standard metric and a time, but never the menstrual cycle", () => {
    for (const label of ["Tansiyon", "Kan Şekeri", "Kilo", "Uyku Takibi", "Tükenmişlik"]) expect(html).toContain(label);
    expect(html).not.toContain("Adet");
    expect(html).not.toContain('value="cycle"');
    expect(html).toContain('type="time"');
  });
});

describe("RemoveReminderButton", () => {
  it("has an accessible name that says which reminder", () => {
    expect(renderToStaticMarkup(<RemoveReminderButton id="r1" label="08:00 Tansiyon" />)).toContain('aria-label="08:00 Tansiyon hatırlatmasını sil"');
  });
});
