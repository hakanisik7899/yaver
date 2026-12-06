import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { cycleStats, type CycleData } from "@/lib/health/cycle";
import { COMING_METRICS, ENABLED_METRICS, metricDef, PRO_METRICS, type StandardMetric } from "@/lib/health/metrics";
import { getPlan } from "@/lib/plans/usage";
import { getHealthProfile, hasHealthConsent, listHealthEntries } from "@/lib/health/store";
import { summarize } from "@/lib/health/summary";
import { createClient } from "@/lib/supabase/server";
import { nowMs, todayLocal, USER_TZ } from "@/lib/time";
import { AppShell } from "../app-shell";
import { ConsentCard } from "./consent-card";
import { LevelBadge } from "./level-badge";
import { RemindersSection } from "./reminders-section";
import { RevokeHealthConsent } from "./revoke-button";
import { WeeklyDigest } from "./weekly-digest";

export const metadata = { title: "Sağlık Verileri · Yaver" };

const whenFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: USER_TZ, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

async function MetricCard({ userId, metric, heightCm, pro }: { userId: string; metric: StandardMetric; heightCm: number | null; pro: boolean }) {
  const def = metricDef(metric);
  if ((PRO_METRICS as readonly string[]).includes(metric) && !pro) {
    return (
      <Link
        href="/plan"
        className="glass rise flex min-h-36 flex-col justify-between gap-3 rounded-3xl p-4 transition hover:border-[var(--border-strong)]"
      >
        <h2 className="font-display text-base font-semibold">{def.label}</h2>
        <p className="text-sm text-[var(--muted)]">Haftalık öz değerlendirme ve yük göstergesi Pro planda. Planım →</p>
      </Link>
    );
  }
  await connection(); // the summary depends on the current time
  const entries = await listHealthEntries(userId, metric, 60);
  const s = summarize(metric, entries, nowMs(), { heightCm });
  const assessment = s.assessment;

  return (
    <Link
      href={`/saglik/${metric}`}
      className="glass rise flex min-h-36 flex-col justify-between gap-3 rounded-3xl p-4 transition hover:border-[var(--border-strong)] hover:shadow-[0_0_30px_-8px_var(--accent)]"
    >
      <h2 className="font-display text-base font-semibold">{def.label}</h2>
      {s.latest ? (
        <div className="space-y-1.5">
          <p className="font-display text-2xl font-semibold">{s.latest.headline}</p>
          <p className="text-xs text-[var(--muted)]">{whenFmt.format(new Date(s.latest.recorded_at))}</p>
          {assessment && <LevelBadge assessment={assessment} />}
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Henüz kayıt yok. İlk ölçümünü ekle →</p>
      )}
    </Link>
  );
}

const dayFmt = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "long" });
const fmtDay = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));

/** The cycle card reads only the cycle page's own data and shows an estimate, never a chat summary. */
async function CycleCard({ userId }: { userId: string }) {
  await connection(); // the estimate depends on today's date
  const entries = await listHealthEntries(userId, "cycle", 730, 100);
  const s = cycleStats(entries.map((e) => ({ id: e.id, data: e.data as unknown as CycleData })), todayLocal());
  const headline = s.ongoing ? `Adet günü ${s.ongoing.day}` : s.nextStart ? `Sonraki adet ~${fmtDay(s.nextStart)}` : s.lastStart ? `Son adet: ${fmtDay(s.lastStart)}` : null;

  return (
    <Link
      href="/saglik/cycle"
      className="glass rise flex min-h-36 flex-col justify-between gap-3 rounded-3xl p-4 transition hover:border-[var(--border-strong)] hover:shadow-[0_0_30px_-8px_var(--accent)]"
    >
      <h2 className="font-display text-base font-semibold">{metricDef("cycle").label}</h2>
      {headline ? (
        <div className="space-y-1.5">
          <p className="font-display text-2xl font-semibold">{headline}</p>
          {s.assessment && <LevelBadge assessment={s.assessment} />}
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Henüz kayıt yok. İlk adet başlangıcını ekle →</p>
      )}
    </Link>
  );
}

async function HealthHome() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  if (!(await hasHealthConsent(userId))) return <ConsentCard />;
  const [profile, plan] = await Promise.all([getHealthProfile(userId), getPlan(userId)]);
  const pro = plan === "pro";

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {ENABLED_METRICS.map((m) => (
          <Suspense key={m} fallback={<div className="glass min-h-36 rounded-3xl p-4 text-sm text-[var(--muted)]">Yükleniyor…</div>}>
            {m === "cycle" ? <CycleCard userId={userId} /> : <MetricCard userId={userId} metric={m} heightCm={profile.height_cm} pro={pro} />}
          </Suspense>
        ))}
      </div>

      {pro && (
        <Suspense fallback={null}>
          <WeeklyDigest userId={userId} />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <RemindersSection userId={userId} pro={pro} />
      </Suspense>

      {COMING_METRICS.length > 0 && (
        <section className="glass rise space-y-2 rounded-3xl p-5">
          <h2 className="font-display text-base font-semibold">Yakında</h2>
          <p className="text-sm text-[var(--muted)]">{COMING_METRICS.map((m) => m.label).join(" · ")}</p>
        </section>
      )}

      <section className="glass rise space-y-3 rounded-3xl p-5">
        <h2 className="font-display text-base font-semibold">Gizlilik</h2>
        <p className="text-xs text-[var(--muted)]">
          Ölçümlerini sohbette de söyleyebilirsin: &quot;Tansiyonum 13/8, nabzım 72&quot;. Yaver tıbbi cihaz değildir ve
          teşhis koymaz; gösterilen aralıklar yalnızca genel bilgi amaçlıdır.
        </p>
        <RevokeHealthConsent />
      </section>
    </>
  );
}

export default function HealthPage() {
  return (
    <AppShell active="health">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold">Sağlık Verileri</h1>
          <p className="text-sm text-[var(--muted)]">Ölçümlerini kaydet, eğilimlerini izle, Yaver&apos;e sor.</p>
        </div>
        <Suspense fallback={<p className="glass rounded-3xl p-5 text-sm text-[var(--muted)]">Yükleniyor…</p>}>
          <HealthHome />
        </Suspense>
      </div>
    </AppShell>
  );
}
