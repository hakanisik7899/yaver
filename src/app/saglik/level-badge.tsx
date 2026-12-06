import { LEVEL_LABEL, type Assessment, type HealthLevel } from "@/lib/health/ranges";

// Colour is never the only signal: every badge also has an icon and its text.
const STYLE: Record<HealthLevel, { icon: string; className: string }> = {
  ok: { icon: "✓", className: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" },
  info: { icon: "i", className: "border-sky-400/40 bg-sky-400/10 text-sky-200" },
  watch: { icon: "◔", className: "border-amber-400/40 bg-amber-400/10 text-amber-200" },
  consult: { icon: "!", className: "border-orange-400/50 bg-orange-400/10 text-orange-200" },
  emergency: { icon: "▲", className: "border-red-400/60 bg-red-500/15 text-red-200" },
};

export function LevelBadge({ assessment }: { assessment: Assessment }) {
  const s = STYLE[assessment.level];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.className}`}>
      <span aria-hidden="true">{s.icon}</span>
      {assessment.label}
      <span className="sr-only"> ({LEVEL_LABEL[assessment.level]})</span>
    </span>
  );
}

/** Badge plus the advice sentence, as a block under the latest reading. */
export function AssessmentNote({ assessment }: { assessment: Assessment }) {
  const s = STYLE[assessment.level];
  return (
    <div role={assessment.level === "emergency" ? "alert" : "status"} className={`space-y-1 rounded-2xl border px-4 py-3 text-sm ${s.className}`}>
      <p className="font-medium">
        <span aria-hidden="true">{s.icon}</span> {assessment.label}
        <span className="sr-only"> ({LEVEL_LABEL[assessment.level]})</span>
      </p>
      {assessment.advice && <p className="text-[var(--fg)]">{assessment.advice}</p>}
    </div>
  );
}
