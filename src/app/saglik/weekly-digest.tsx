import { connection } from "next/server";
import { weeklyDigest } from "@/lib/health/digest";
import { loadWeekEntries } from "@/lib/health/store";
import { nowMs } from "@/lib/time";

/** Last 7 days at a glance (Pro). Plain sums and averages, no model involved. */
export async function WeeklyDigest({ userId }: { userId: string }) {
  await connection();
  const now = nowMs();
  const digest = weeklyDigest(await loadWeekEntries(userId, now), now);

  return (
    <section className="glass rise space-y-2 rounded-3xl p-5">
      <h2 className="font-display text-base font-semibold">Son 7 gün</h2>
      {digest.hasData ? (
        <ul className="space-y-1.5 text-sm">
          {digest.lines.map((l) => (
            <li key={l.metric} className="flex justify-between gap-3">
              <span className="text-[var(--muted)]">{l.label}</span>
              <span className="text-right">{l.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--muted)]">Bu hafta henüz kayıt yok.</p>
      )}
      <p className="text-xs text-[var(--muted)]">Pazartesi günleri aynı özet bildirim olarak da gelir (kilit ekranında ölçüm değerleri görünmez).</p>
    </section>
  );
}
