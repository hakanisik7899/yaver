import { Suspense } from "react";
import { PLAN_LABEL, PLAN_LIMITS, type Plan } from "@/lib/plans/plans";
import { SUMMARY_DAYS, type UsageSummary } from "@/lib/plans/summary";
import { getPlanDetails, getUsageSummary, getUsageToday } from "@/lib/plans/usage";
import { USER_TZ } from "@/lib/time";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "../app-shell";

export const metadata = { title: "Planım · Yaver" };

const FEATURES: { name: string; free: boolean }[] = [
  { name: "Sohbet, takvim okuma ve onaylı etkinlik ekleme", free: true },
  { name: "Sabah özeti, görevler, hava durumu", free: true },
  { name: "Sesli komut ve sesli sohbet", free: true },
  { name: "Web araştırması ve hafta sonu planı", free: true },
  { name: "Gmail: e-posta arama ve okuma", free: false },
  { name: "Fatura takibi (e-posta ve PDF)", free: false },
  { name: "E-postaya yanıt taslağı", free: false },
  { name: "Proaktif bildirimler", free: false },
];

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="text-[var(--muted)]">
          <span className="font-medium text-[var(--fg)]">{Math.min(used, limit)}</span> / {limit}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--chip)]">
        <div
          className={`h-full rounded-full ${pct >= 100 ? "bg-red-400" : "bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)]"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const nf = new Intl.NumberFormat("tr-TR");
const dayLabel = (day: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${day}T00:00:00Z`));

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] px-3.5 py-3">
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold">{nf.format(value)}</p>
    </div>
  );
}

/** Last 30 days: totals plus one column per day (messages); only real counts. */
function RecentUsage({ summary }: { summary: UsageSummary }) {
  const max = Math.max(...summary.perDay.map((d) => d.messages));
  return (
    <section className="glass rise space-y-4 rounded-3xl p-5" style={{ animationDelay: "40ms" }}>
      <h2 className="font-display text-lg font-semibold">Son {SUMMARY_DAYS} gün</h2>
      {summary.activeDays === 0 ? (
        <p className="text-sm text-[var(--muted)]">Son {SUMMARY_DAYS} günde henüz kullanım yok.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            <StatTile label="Mesaj" value={summary.messages} />
            <StatTile label="Web araştırması" value={summary.webSearches} />
            <StatTile label="Aktif gün" value={summary.activeDays} />
          </div>
          <div>
            <p className="mb-2 text-xs text-[var(--muted)]">Günlük mesaj</p>
            <ol
              aria-label={`Son ${SUMMARY_DAYS} günün günlük mesaj sayıları`}
              className="flex h-24 items-end gap-[2px] border-b border-[var(--border)]"
            >
              {summary.perDay.map((d, i) => {
                const today = i === summary.perDay.length - 1;
                const label = `${today ? "Bugün" : dayLabel(d.day)}: ${nf.format(d.messages)} mesaj`;
                return (
                  // The whole column is the hover/focus target, larger than the bar itself.
                  <li key={d.day} tabIndex={0} aria-label={label} className="group relative flex h-full flex-1 items-end outline-none">
                    {d.messages > 0 && (
                      <span
                        className={`block w-full rounded-t-[4px] ${today ? "bg-[var(--accent-2)]" : "bg-[var(--accent)]"} group-hover:opacity-80`}
                        style={{ height: `${Math.max(4, (d.messages / max) * 100)}%` }}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-full z-10 mb-1.5 hidden whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2 py-1 text-xs shadow-lg group-hover:block group-focus-visible:block ${
                        i < 4 ? "left-0" : i > summary.perDay.length - 5 ? "right-0" : "left-1/2 -translate-x-1/2"
                      }`}
                    >
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="mt-1.5 flex justify-between text-xs text-[var(--muted)]">
              <span>{dayLabel(summary.perDay[0].day)}</span>
              <span>Bugün</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

async function CurrentPlan() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const [{ plan, proUntil }, usage, summary] = await Promise.all([
    getPlanDetails(userId),
    getUsageToday(userId),
    getUsageSummary(userId),
  ]);
  const limits = PLAN_LIMITS[plan];

  return (
    <>
      <section className="glass rise space-y-4 rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-xl font-semibold">Planım</h1>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              plan === "pro"
                ? "bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] text-white"
                : "border border-[var(--border-strong)]"
            }`}
          >
            {PLAN_LABEL[plan]}
          </span>
        </div>
        {proUntil && (
          <p className="text-sm text-[var(--muted)]">
            Pro süren{" "}
            <span className="font-medium text-[var(--fg)]">
              {new Intl.DateTimeFormat("tr-TR", { timeZone: USER_TZ, day: "numeric", month: "long" }).format(new Date(proUntil))}
            </span>{" "}
            tarihinde bitiyor; sonra Ücretsiz plana geçersin.
          </p>
        )}
        <div className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">Bugünkü kullanım</h2>
          <Meter label="Mesaj" used={usage.messages} limit={limits.messages} />
          <Meter label="Web araştırması" used={usage.webSearches} limit={limits.webSearches} />
          <p className="text-xs text-[var(--muted)]">Haklar her gece 00:00&apos;da (Türkiye saati) yenilenir.</p>
        </div>
      </section>

      <RecentUsage summary={summary} />

      <section className="glass rise space-y-4 rounded-3xl p-5" style={{ animationDelay: "80ms" }}>
        <h2 className="font-display text-lg font-semibold">Planlar</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["free", "pro"] as Plan[]).map((p) => (
            <div
              key={p}
              className={`space-y-3 rounded-2xl border p-4 ${
                p === plan ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--border)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold">{PLAN_LABEL[p]}</h3>
                {p === plan && <span className="text-xs text-[var(--accent-2)]">Şu anki planın</span>}
              </div>
              <p className="text-sm text-[var(--muted)]">
                Günde {PLAN_LIMITS[p].messages} mesaj · {PLAN_LIMITS[p].webSearches} web araştırması
              </p>
              <ul className="space-y-1.5 text-sm">
                {FEATURES.map((f) => {
                  const included = p === "pro" || f.free;
                  return (
                    <li key={f.name} className={`flex gap-2 ${included ? "" : "text-[var(--muted)] line-through opacity-60"}`}>
                      <span aria-hidden="true">{included ? "✓" : "–"}</span>
                      <span>{f.name}</span>
                      <span className="sr-only">{included ? "dahil" : "dahil değil"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        {plan === "free" && (
          <p className="text-sm text-[var(--muted)]">
            Online ödeme yakında açılacak. Şimdilik Pro plan, beta kullanıcılarına Yaver ekibi tarafından tanımlanıyor.
          </p>
        )}
      </section>
    </>
  );
}

export default function PlanPage() {
  return (
    <AppShell active="plan">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <Suspense fallback={<p className="glass rounded-3xl p-5 text-sm text-[var(--muted)]">Yükleniyor…</p>}>
          <CurrentPlan />
        </Suspense>
      </div>
    </AppShell>
  );
}
