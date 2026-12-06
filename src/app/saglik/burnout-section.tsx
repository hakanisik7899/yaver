import { connection } from "next/server";
import { loadBurnoutOverview } from "@/lib/health/burnout-data";
import { LEVEL_LABEL, type Assessment } from "@/lib/health/ranges";
import { AssessmentNote } from "./level-badge";

const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

/** Work-load picture (Pro): self-assessment, last week's sleep and the calendar's load. */
export async function BurnoutSection({ userId }: { userId: string }) {
  await connection();
  const o = await loadBurnoutOverview(userId);
  const headline: Assessment | null = o.level ? { level: o.level, label: o.selfLabel ?? LEVEL_LABEL[o.level] } : null;

  return (
    <section className="glass rise space-y-3 rounded-3xl p-5">
      <h2 className="font-display text-base font-semibold">Yük göstergesi</h2>
      {headline ? <AssessmentNote assessment={headline} /> : <p className="text-sm text-[var(--muted)]">Gösterge için henüz yeterli veri yok.</p>}

      {o.factors.length > 0 && (
        <ul className="space-y-2">
          {o.factors.map((f) => (
            <li key={f.key} className="text-sm">
              {f.label}
              <span className="block text-xs text-[var(--muted)]">{f.advice}</span>
            </li>
          ))}
        </ul>
      )}
      {o.factors.length === 0 && o.level === "ok" && <p className="text-sm text-[var(--muted)]">Uyku ve takvim tarafında dikkat çeken bir şey yok.</p>}

      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          ["Öz değerlendirme", o.selfScore === null ? "–" : `${o.selfScore}/100`],
          ["Uyku (7 gün ort.)", o.sleepAvgHours === null ? "–" : `${nf.format(o.sleepAvgHours)} sa`],
          ["Toplantı (7 gün)", o.calendar ? `${nf.format(o.calendar.meetingHours)} sa` : "–"],
          ["Akşam / hafta sonu", o.calendar ? `${o.calendar.eveningCount} / ${o.calendar.weekendCount}` : "–"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-[var(--border)] px-3 py-2.5">
            <dt className="text-xs text-[var(--muted)]">{k}</dt>
            <dd className="mt-0.5 font-display text-lg font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {o.missing.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-[var(--muted)]">
          {o.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-[var(--muted)]">
        Takvimden yalnızca etkinliklerin saatleri ve sayısı kullanılır; başlıklarına bakılmaz. Bu bir yük göstergesidir, tanı değildir.
      </p>
    </section>
  );
}
