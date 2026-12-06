"use client";

import { useState } from "react";

export interface ChartPoint {
  /** ISO instant */
  t: string;
  /** One value per series, in series order; null when the entry has none. */
  v: (number | null)[];
}

// Validated for the dark surface (dataviz validate_palette: lightness band, CVD and contrast pass).
const COLORS = ["#4d8bff", "#cf8a24"];
const W = 640;
const H = 200;
const PAD = { l: 38, r: 12, t: 12, b: 24 };

const dayFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" });
const fullFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

/**
 * Line chart over a fixed time window. One or two series; markers carry the
 * hover/keyboard tooltip. The entry table under the chart is the text alternative.
 */
export function HealthChart({
  points,
  series,
  unit,
  from,
  to,
  label,
}: {
  points: ChartPoint[];
  series: string[];
  unit: string;
  /** Window start and end (ISO), passed from the server so rendering stays pure. */
  from: string;
  to: string;
  label: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const t0 = Date.parse(from);
  const t1 = Date.parse(to);
  const all = points.flatMap((p) => p.v).filter((v): v is number => v !== null);
  if (all.length === 0) return null;

  let lo = Math.min(...all);
  let hi = Math.max(...all);
  const pad = Math.max((hi - lo) * 0.15, hi * 0.02, 1);
  lo -= pad;
  hi += pad;

  const x = (iso: string) => PAD.l + ((Date.parse(iso) - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];

  const tip = active !== null ? points[active] : null;
  const tipX = tip ? x(tip.t) : 0;

  return (
    <figure className="space-y-2">
      {series.length > 1 && (
        <figcaption className="flex flex-wrap gap-4 text-xs">
          {series.map((name, i) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ background: COLORS[i] }} />
              {name}
            </span>
          ))}
        </figcaption>
      )}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
          {ticks.map((tk) => (
            <g key={tk}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(tk)} y2={y(tk)} stroke="var(--border)" strokeWidth="1" />
              <text x={PAD.l - 6} y={y(tk) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">
                {nf.format(tk)}
              </text>
            </g>
          ))}
          <text x={PAD.l} y={H - 6} fontSize="11" fill="var(--muted)">
            {dayFmt.format(t0)}
          </text>
          <text x={W - PAD.r} y={H - 6} textAnchor="end" fontSize="11" fill="var(--muted)">
            Bugün
          </text>
          {series.map((name, si) => {
            const pts = points.map((p, i) => ({ i, p, v: p.v[si] })).filter((d): d is { i: number; p: ChartPoint; v: number } => d.v !== null);
            return (
              <g key={name}>
                {pts.length > 1 && (
                  <polyline
                    points={pts.map((d) => `${x(d.p.t).toFixed(1)},${y(d.v).toFixed(1)}`).join(" ")}
                    fill="none"
                    stroke={COLORS[si]}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {pts.map((d) => (
                  <g key={d.i}>
                    <circle cx={x(d.p.t)} cy={y(d.v)} r="4" fill={COLORS[si]} stroke="var(--surface-solid)" strokeWidth="2" />
                    {/* Larger invisible hit target than the 8px marker. */}
                    <circle
                      cx={x(d.p.t)}
                      cy={y(d.v)}
                      r="12"
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`${fullFmt.format(Date.parse(d.p.t))}: ${d.p.v.map((v, k) => (v === null ? "" : `${series[k]} ${nf.format(v)}`)).filter(Boolean).join(", ")} ${unit}`}
                      onMouseEnter={() => setActive(d.i)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(d.i)}
                      onBlur={() => setActive(null)}
                      className="outline-none focus-visible:stroke-white"
                      strokeWidth="1.5"
                    />
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
        {tip && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs shadow-lg"
            style={{ left: `${Math.min(Math.max((tipX / W) * 100, 14), 86)}%` }}
          >
            <p className="text-[var(--muted)]">{fullFmt.format(Date.parse(tip.t))}</p>
            {tip.v.map((v, k) =>
              v === null ? null : (
                <p key={k} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: COLORS[k] }} />
                  {series.length > 1 && <span>{series[k]}:</span>}
                  <span className="font-medium">{nf.format(v)}</span> {unit}
                </p>
              ),
            )}
          </div>
        )}
      </div>
    </figure>
  );
}
