import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HealthChart } from "./health-chart";
import { LevelBadge } from "./level-badge";

const from = "2026-11-06T12:00:00.000Z";
const to = "2026-12-06T12:00:00.000Z";

describe("HealthChart", () => {
  it("draws one line per series with a legend for two series, and an accessible name for each point", () => {
    const html = renderToStaticMarkup(
      <HealthChart
        points={[
          { t: "2026-11-20T08:00:00.000Z", v: [120, 80] },
          { t: "2026-12-01T08:00:00.000Z", v: [132, 86] },
        ]}
        series={["Büyük", "Küçük"]}
        unit="mmHg"
        from={from}
        to={to}
        label="Tansiyon, son 30 günün ölçümleri"
      />,
    );
    expect(html.match(/<polyline/g)).toHaveLength(2);
    expect(html).toContain("Büyük");
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-label="[^"]*Büyük 132[^"]*mmHg"/);
  });

  it("shows no legend for one series and no line for a single reading", () => {
    const html = renderToStaticMarkup(
      <HealthChart points={[{ t: "2026-12-01T08:00:00.000Z", v: [72] }]} series={["Nabız"]} unit="bpm" from={from} to={to} label="Kalp" />,
    );
    expect(html).not.toContain("<figcaption");
    expect(html).not.toContain("<polyline");
    expect(html).toContain("<circle");
  });

  it("renders nothing without values", () => {
    expect(renderToStaticMarkup(<HealthChart points={[]} series={["x"]} unit="" from={from} to={to} label="x" />)).toBe("");
  });
});

describe("LevelBadge", () => {
  it("never relies on colour alone: icon plus text for every level", () => {
    for (const level of ["ok", "info", "watch", "consult", "emergency"] as const) {
      const html = renderToStaticMarkup(<LevelBadge assessment={{ level, label: "Etiket" }} />);
      expect(html).toContain("Etiket");
      expect(html).toContain('aria-hidden="true"');
    }
  });
});
