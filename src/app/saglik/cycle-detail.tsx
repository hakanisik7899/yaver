import { connection } from "next/server";
import Link from "next/link";
import { cycleStats, type CycleData } from "@/lib/health/cycle";
import { CYCLE_SYMPTOM_LABEL, FLOW_LABEL, formatHeadline, localToIso, metricDef, type CycleSymptom } from "@/lib/health/metrics";
import { listHealthEntries } from "@/lib/health/store";
import { nowMs, todayLocal } from "@/lib/time";
import { CycleForm } from "./cycle-form";
import { DeleteEntryButton } from "./delete-entry-button";
import { EndPeriodButton } from "./end-period-button";
import { HealthChart } from "./health-chart";
import { AssessmentNote } from "./level-badge";

const dayFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "long" });
const fmtDay = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

/** When the next period is expected, in words. */
function untilText(days: number): string {
  if (days > 0) return `${days} gün sonra`;
  if (days === 0) return "bugün";
  return `${-days} gün geçti`;
}

/** The cycle page. Cycle data is never used in the chat; this page is the only place it appears. */
export async function CycleDetail({ userId }: { userId: string }) {
  await connection(); // today and the estimate depend on the current date
  const today = todayLocal();
  const entries = await listHealthEntries(userId, "cycle", 730, 100);
  const s = cycleStats(
    entries.map((e) => ({ id: e.id, data: e.data as unknown as CycleData })),
    today,
  );
  const byId = new Map(entries.map((e) => [e.id, e.data as unknown as CycleData]));
  const def = metricDef("cycle");

  const points = s.periods
    .filter((p) => p.cycleLength !== null && p.cycleLength >= 15 && p.cycleLength <= 60)
    .map((p) => ({ t: localToIso(p.start, "00:00"), v: [p.cycleLength as number] }))
    .reverse();
  const now = nowMs();

  return (
    <>
      <div className="space-y-1">
        <Link href="/saglik" className="text-xs text-[var(--accent-2)] hover:underline">
          ← Sağlık Verileri
        </Link>
        <h1 className="font-display text-3xl font-semibold">{def.label}</h1>
      </div>

      <section className="glass rise space-y-3 rounded-3xl p-5">
        {s.ongoing ? (
          <>
            <div>
              <p className="font-display text-3xl font-semibold">Adet günü {s.ongoing.day}</p>
              <p className="text-xs text-[var(--muted)]">{fmtDay(s.ongoing.start)} tarihinde başladı</p>
            </div>
            {s.ongoing.id && <EndPeriodButton id={s.ongoing.id} />}
          </>
        ) : s.lastStart ? (
          <div>
            <p className="font-display text-3xl font-semibold">{s.cycleDay ? `Döngü günü ${s.cycleDay}` : "Son adet"}</p>
            <p className="text-xs text-[var(--muted)]">Son adet başlangıcı: {fmtDay(s.lastStart)}</p>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">Henüz kayıt yok. Aşağıdan ilk adet başlangıcını ekleyebilirsin.</p>
        )}

        {s.nextStart && s.daysUntilNext !== null && (
          <p className="text-sm">
            Bir sonraki adet tahminen <strong>{fmtDay(s.nextStart)}</strong> civarı ({untilText(s.daysUntilNext)}).
            <span className="block text-xs text-[var(--muted)]">
              Bu, geçmiş döngülerinin ortalamasından çıkan yaklaşık bir tahmindir; doğurganlık ya da korunma için kullanılmamalıdır.
            </span>
          </p>
        )}
        {s.assessment && <AssessmentNote assessment={s.assessment} />}

        {s.periods.length > 0 && (
          <dl className="grid grid-cols-3 gap-2.5">
            {[
              ["Ortalama döngü", s.avgCycle === null ? "–" : `${s.avgCycle} gün`],
              ["Ortalama adet süresi", s.avgPeriod === null ? "–" : `${nf.format(s.avgPeriod)} gün`],
              ["Kayıtlı adet", String(s.periods.length)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-[var(--border)] px-3 py-2.5">
                <dt className="text-xs text-[var(--muted)]">{k}</dt>
                <dd className="mt-0.5 font-display text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {points.length >= 2 && (
        <section className="glass rise space-y-2 rounded-3xl p-5" style={{ animationDelay: "40ms" }}>
          <h2 className="font-display text-base font-semibold">Döngü uzunluğu</h2>
          <HealthChart
            points={points}
            series={["Döngü uzunluğu"]}
            unit="gün"
            from={new Date(now - 365 * 86_400_000).toISOString()}
            to={new Date(now).toISOString()}
            label="Döngü uzunluğu, son bir yıl"
          />
          <p className="text-xs text-[var(--muted)]">{def.reference}</p>
        </section>
      )}

      <section className="glass rise space-y-3 rounded-3xl p-5" style={{ animationDelay: "80ms" }}>
        <h2 className="font-display text-base font-semibold">Adet ekle</h2>
        <CycleForm today={today} />
      </section>

      {s.periods.length > 0 && (
        <section className="glass rise space-y-2 rounded-3xl p-5" style={{ animationDelay: "120ms" }}>
          <h2 className="font-display text-base font-semibold">Kayıtlar</h2>
          <ul className="divide-y divide-[var(--border)]">
            {s.periods.slice(0, 12).map((p) => {
              const data = p.id ? byId.get(p.id) : undefined;
              const headline = formatHeadline("cycle", { start: p.start, ...(p.end ? { end: p.end } : {}) });
              const details = [
                data?.flow ? `${FLOW_LABEL[data.flow as keyof typeof FLOW_LABEL] ?? data.flow} akış` : null,
                data?.symptoms?.length ? data.symptoms.map((x) => CYCLE_SYMPTOM_LABEL[x as CycleSymptom] ?? x).join(", ") : null,
              ].filter(Boolean);
              return (
                <li key={p.start} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-sm">
                    <span className="font-medium">{headline}</span>
                    {details.length > 0 && <span className="block text-xs text-[var(--muted)]">{details.join(" · ")}</span>}
                  </span>
                  {p.id && <DeleteEntryButton id={p.id} label={headline} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-[var(--muted)]">
        Adet verilerin sohbette hiç kullanılmaz ve yapay zekâ modeline gönderilmez; yalnızca bu sayfada görünür. Bilgi amaçlıdır, tıbbi tavsiye
        değildir; endişen varsa doktoruna danış.
      </p>
    </>
  );
}
