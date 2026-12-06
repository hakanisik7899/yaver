import { formatDuration, type EnabledMetric } from "@/lib/health/metrics";
import type { MetricSummary } from "@/lib/health/summary";
import { USER_TZ } from "@/lib/time";

const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const whenFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: USER_TZ, day: "numeric", month: "long", year: "numeric" });

/** Metric-specific blocks on the detail page: sleep regularity, weekly activity goal, workout records. */
export function Extras({ metric, s }: { metric: EnabledMetric; s: MetricSummary }) {
  const { bedtime, weekly, sport } = s.extras;

  if (metric === "sleep" && bedtime) {
    const regular = bedtime.spreadMin <= 30 ? "düzenli" : bedtime.spreadMin <= 60 ? "biraz değişken" : "düzensiz";
    return (
      <section className="glass rise space-y-1 rounded-3xl p-5">
        <h2 className="font-display text-base font-semibold">Uyku düzeni</h2>
        <p className="text-sm">
          Son {bedtime.nights} gecede ortalama yatış saatin <strong>{bedtime.avg}</strong>; yatış saatin <strong>{regular}</strong> (±{bedtime.spreadMin} dk).
        </p>
        <p className="text-xs text-[var(--muted)]">Her gün aynı saatte yatmak, uykunun süresi kadar önemlidir.</p>
      </section>
    );
  }

  if (metric === "activity" && weekly) {
    const pct = Math.min(100, Math.round((weekly.activeMin / weekly.goalMin) * 100));
    return (
      <section className="glass rise space-y-2 rounded-3xl p-5">
        <h2 className="font-display text-base font-semibold">Haftalık hedef</h2>
        <div className="flex items-baseline justify-between text-sm">
          <span>Son 7 gün</span>
          <span className="text-[var(--muted)]">
            <span className="font-medium text-[var(--fg)]">{nf.format(weekly.activeMin)}</span> / {weekly.goalMin} dk
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={weekly.goalMin}
          aria-valuenow={Math.min(weekly.activeMin, weekly.goalMin)}
          aria-label="Haftalık hareket hedefi"
          className="h-2 overflow-hidden rounded-full bg-[var(--chip)]"
        >
          <div className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)]" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-xs text-[var(--muted)]">
          {weekly.assessment.label}
          {weekly.avgSteps !== null && ` · günlük ortalama ${nf.format(weekly.avgSteps)} adım`}
        </p>
      </section>
    );
  }

  if (metric === "sport" && sport) {
    return (
      <section className="glass rise space-y-3 rounded-3xl p-5">
        <h2 className="font-display text-base font-semibold">Rekorların</h2>
        <p className="text-sm text-[var(--muted)]">
          Son 7 gün: <strong className="text-[var(--fg)]">{sport.week.count}</strong> antrenman,{" "}
          <strong className="text-[var(--fg)]">{formatDuration(sport.week.minutes)}</strong>
        </p>
        {sport.records.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">İlk antrenmanını kaydedince rekorların burada görünür.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {sport.records.map((r) => (
              <li key={`${r.type}-${r.kind}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <span>
                  {r.label}
                  <span className="block text-xs text-[var(--muted)]">{whenFmt.format(new Date(r.recorded_at))}</span>
                </span>
                <span className="font-display text-base font-semibold">{r.value}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }
  return null;
}
