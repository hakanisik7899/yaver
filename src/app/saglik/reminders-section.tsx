import Link from "next/link";
import { metricLabel } from "@/lib/health/metrics";
import { hhmm } from "@/lib/health/reminders";
import { listReminders } from "@/lib/health/store";
import { ReminderForm, RemoveReminderButton } from "./reminder-controls";

/** Measurement reminders (Pro). Free users see what it is and where to get it. */
export async function RemindersSection({ userId, pro }: { userId: string; pro: boolean }) {
  if (!pro) {
    return (
      <section className="glass rise space-y-1 rounded-3xl p-5">
        <h2 className="font-display text-base font-semibold">Ölçüm hatırlatmaları</h2>
        <p className="text-sm text-[var(--muted)]">
          Seçtiğin saatlerde &quot;tansiyonunu ölç&quot; gibi bir bildirim alırsın; o gün zaten kaydettiysen hatırlatmaz. Pro planda.{" "}
          <Link href="/plan" className="text-[var(--accent-2)] hover:underline">
            Planım →
          </Link>
        </p>
      </section>
    );
  }
  const reminders = await listReminders(userId);
  return (
    <section className="glass rise space-y-3 rounded-3xl p-5">
      <h2 className="font-display text-base font-semibold">Ölçüm hatırlatmaları</h2>
      <p className="text-xs text-[var(--muted)]">
        Seçtiğin saatte bildirim gelir; o gün o ölçümü zaten kaydettiysen hatırlatılmaz. Bildirimleri Güven Merkezi&apos;nden açıp kapatabilirsin.
      </p>
      {reminders.length > 0 && (
        <ul className="divide-y divide-[var(--border)]">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <span className="font-medium tabular-nums">{hhmm(r.remind_time)}</span> · {metricLabel(r.metric)}
              </span>
              <RemoveReminderButton id={r.id} label={`${hhmm(r.remind_time)} ${metricLabel(r.metric)}`} />
            </li>
          ))}
        </ul>
      )}
      <ReminderForm />
    </section>
  );
}
