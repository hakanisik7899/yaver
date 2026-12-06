import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { bmi } from "@/lib/health/ranges";
import { ENABLED_METRICS, formatHeadline, isEnabledMetric, metricDef, PRO_METRICS, type EnabledMetric } from "@/lib/health/metrics";
import { getPlan } from "@/lib/plans/usage";
import { getHealthProfile, hasHealthConsent, listHealthEntries } from "@/lib/health/store";
import { summarize } from "@/lib/health/summary";
import { createClient } from "@/lib/supabase/server";
import { nowMs, USER_TZ } from "@/lib/time";
import { AppShell } from "../../app-shell";
import { BurnoutSection } from "../burnout-section";
import { CycleDetail } from "../cycle-detail";
import { DeleteEntryButton } from "../delete-entry-button";
import { EntryForm } from "../entry-form";
import { Extras } from "../extras";
import { HealthChart } from "../health-chart";
import { AssessmentNote } from "../level-badge";
import { ProfileForm } from "../profile-form";

const whenFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: USER_TZ, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const DAY = 86_400_000;

// Known metrics are prerendered shells (the app shell reads the pathname); the data itself streams in.
export function generateStaticParams() {
  return ENABLED_METRICS.map((metric) => ({ metric }));
}

export async function generateMetadata(props: PageProps<"/saglik/[metric]">) {
  const { metric } = await props.params;
  return { title: `${isEnabledMetric(metric) ? metricDef(metric).label : "Sağlık"} · Yaver` };
}

const TREND_TEXT = { up: "yükseldi", down: "düştü", flat: "aynı kaldı" } as const;

async function MetricDetail({ params }: { params: PageProps<"/saglik/[metric]">["params"] }) {
  const { metric: raw } = await params;
  if (!isEnabledMetric(raw)) notFound();
  const metric: EnabledMetric = raw;
  const def = metricDef(metric);

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  if (!(await hasHealthConsent(userId))) redirect("/saglik");
  // The cycle has its own page: it is never read by the chat, so it shares nothing with the generic flow.
  if (metric === "cycle") return <CycleDetail userId={userId} />;
  // Pro-only metrics (the burnout self-assessment and load indicator).
  if ((PRO_METRICS as readonly string[]).includes(metric) && (await getPlan(userId)) !== "pro") {
    return (
      <>
        <Link href="/saglik" className="text-xs text-[var(--accent-2)] hover:underline">
          ← Sağlık Verileri
        </Link>
        <section className="glass rise space-y-2 rounded-3xl p-5">
          <h1 className="font-display text-2xl font-semibold">{def.label}</h1>
          <p className="text-sm text-[var(--muted)]">
            Haftalık öz değerlendirme; uyku ve takvim yükünle birlikte bir yük göstergesi çıkarır. Pro planda.{" "}
            <Link href="/plan" className="text-[var(--accent-2)] hover:underline">
              Planım →
            </Link>
          </p>
        </section>
      </>
    );
  }
  await connection(); // everything below depends on the current time

  const now = nowMs();
  // Workout records need the whole history; everything else works from the last 90 days.
  const [entries, profile] = await Promise.all([
    metric === "sport" ? listHealthEntries(userId, metric, 366, 500) : listHealthEntries(userId, metric, 90),
    getHealthProfile(userId),
  ]);
  const s = summarize(metric, entries, now, { heightCm: profile.height_cm });
  const assessment = s.assessment;
  const charted = def.series.filter((x) => x.chart !== false);

  const windowFrom = new Date(now - 30 * DAY).toISOString();
  const points = entries
    .filter((e) => Date.parse(e.recorded_at) >= now - 30 * DAY)
    .map((e) => ({
      t: e.recorded_at,
      v: charted.map((sd) => (typeof e.data[sd.key] === "number" ? (e.data[sd.key] as number) / (sd.divisor ?? 1) : null)),
    }))
    .sort((a, b) => Date.parse(a.t) - Date.parse(b.t));

  // datetime-local max, in Türkiye time (+03:00), so a future measurement cannot be picked.
  const maxLocal = new Date(now + 3 * 3_600_000).toISOString().slice(0, 16);

  const lastBmi = metric === "weight" && s.latest && profile.height_cm ? bmi(s.latest.data.kg as number, profile.height_cm) : null;
  const goalLeft =
    metric === "weight" && s.latest && profile.goal_weight_kg ? Math.round(((s.latest.data.kg as number) - profile.goal_weight_kg) * 10) / 10 : null;
  const primary = s.series[0];

  return (
    <>
      <div className="space-y-1">
        <Link href="/saglik" className="text-xs text-[var(--accent-2)] hover:underline">
          ← Sağlık Verileri
        </Link>
        <h1 className="font-display text-3xl font-semibold">{def.label}</h1>
      </div>

      <section className="glass rise space-y-3 rounded-3xl p-5">
        {s.latest ? (
          <>
            <div>
              <p className="font-display text-3xl font-semibold">{s.latest.headline}</p>
              <p className="text-xs text-[var(--muted)]">Son ölçüm · {whenFmt.format(new Date(s.latest.recorded_at))}</p>
            </div>
            {assessment ? (
              <AssessmentNote assessment={assessment} />
            ) : (
              metric === "weight" && <p className="text-sm text-[var(--muted)]">Vücut kitle indeksini görmek için aşağıdan boyunu gir.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-[var(--muted)]">Henüz kayıt yok. Aşağıdan ilk ölçümünü ekleyebilir ya da Yaver&apos;e söyleyebilirsin.</p>
        )}
        {s.count30 > 0 && (
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ["7 gün ortalaması", charted.map((c) => s.series.find((x) => x.key === c.key)?.avg7).map((v) => (v == null ? "–" : nf.format(v))).join(" / ")],
              ["30 gün ortalaması", charted.map((c) => s.series.find((x) => x.key === c.key)?.avg30).map((v) => (v == null ? "–" : nf.format(v))).join(" / ")],
              ["30 günde en düşük–en yüksek", primary.min30 === null ? "–" : `${nf.format(primary.min30)}–${nf.format(primary.max30 ?? primary.min30)}`],
              ["Ölçüm sayısı (30 gün)", String(s.count30)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-[var(--border)] px-3 py-2.5">
                <dt className="text-xs text-[var(--muted)]">{k}</dt>
                <dd className="mt-0.5 font-display text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {s.trend && (
          <p className="text-xs text-[var(--muted)]">
            Son 7 günün ortalaması önceki haftaya göre <strong className="text-[var(--fg)]">{TREND_TEXT[s.trend.direction]}</strong>
            {s.trend.direction !== "flat" && ` (${s.trend.delta > 0 ? "+" : ""}${nf.format(s.trend.delta)} ${def.unit})`}.
          </p>
        )}
        {lastBmi !== null && (
          <p className="text-sm">
            VKİ: <strong>{nf.format(lastBmi)}</strong>
            {goalLeft !== null && (
              <>
                {" · "}Hedefe {goalLeft === 0 ? "ulaştın" : `${nf.format(Math.abs(goalLeft))} kg ${goalLeft > 0 ? "kaldı" : "fazla verdin"}`}
              </>
            )}
          </p>
        )}
      </section>

      {metric === "burnout" && (
        <Suspense fallback={null}>
          <BurnoutSection userId={userId} />
        </Suspense>
      )}
      <Extras metric={metric} s={s} />

      {points.length > 0 && (
        <section className="glass rise space-y-2 rounded-3xl p-5" style={{ animationDelay: "40ms" }}>
          <h2 className="font-display text-base font-semibold">Son 30 gün</h2>
          <HealthChart
            points={points}
            series={charted.map((x) => x.label)}
            unit={def.unit}
            from={windowFrom}
            to={new Date(now).toISOString()}
            label={`${def.label}, son 30 günün ölçümleri`}
          />
          <p className="text-xs text-[var(--muted)]">{def.reference}</p>
        </section>
      )}

      <section className="glass rise space-y-3 rounded-3xl p-5" style={{ animationDelay: "80ms" }}>
        <h2 className="font-display text-base font-semibold">Ölçüm ekle</h2>
        <EntryForm metric={metric} maxLocal={maxLocal} />
      </section>

      {metric === "weight" && (
        <section className="glass rise space-y-3 rounded-3xl p-5" style={{ animationDelay: "100ms" }}>
          <h2 className="font-display text-base font-semibold">Boy ve hedef</h2>
          <ProfileForm heightCm={profile.height_cm} goalKg={profile.goal_weight_kg} />
        </section>
      )}

      {entries.length > 0 && (
        <section className="glass rise space-y-2 rounded-3xl p-5" style={{ animationDelay: "120ms" }}>
          <h2 className="font-display text-base font-semibold">Kayıtlar</h2>
          <ul className="divide-y divide-[var(--border)]">
            {entries.slice(0, 20).map((e) => {
              const headline = formatHeadline(metric, e.data);
              return (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-sm">
                    <span className="font-medium">{headline}</span>
                    <span className="block text-xs text-[var(--muted)]">
                      {whenFmt.format(new Date(e.recorded_at))}
                      {e.source === "chat" ? " · sohbetten" : ""}
                      {e.note ? ` · ${e.note}` : ""}
                    </span>
                  </span>
                  <DeleteEntryButton id={e.id} label={`${headline}, ${whenFmt.format(new Date(e.recorded_at))}`} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-[var(--muted)]">Bilgi amaçlıdır, tıbbi teşhis ya da tedavi tavsiyesi değildir. Endişen varsa doktoruna danış; acil durumda 112&apos;yi ara.</p>
    </>
  );
}

export default function MetricPage(props: PageProps<"/saglik/[metric]">) {
  return (
    <AppShell active="health">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <Suspense fallback={<p className="glass rounded-3xl p-5 text-sm text-[var(--muted)]">Yükleniyor…</p>}>
          <MetricDetail params={props.params} />
        </Suspense>
      </div>
    </AppShell>
  );
}
