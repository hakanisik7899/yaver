"use client";

import { useState, useTransition } from "react";
import { STANDARD_METRICS, metricLabel } from "@/lib/health/metrics";
import { addReminderAction, removeReminderAction } from "./actions";

const inputClass = "rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-base outline-none focus:border-[var(--accent)] sm:text-sm";

export function ReminderForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        setError(null);
        startTransition(async () => {
          const res = await addReminderAction({ metric: String(data.get("metric") ?? ""), time: String(data.get("time") ?? "") });
          if (res.ok) form.reset();
          else setError(res.message);
        });
      }}
    >
      <label className="space-y-1 text-sm">
        <span className="block text-xs text-[var(--muted)]">Ne için</span>
        <select name="metric" required defaultValue="" className={inputClass}>
          <option value="" disabled>
            Seç…
          </option>
          {STANDARD_METRICS.map((m) => (
            <option key={m} value={m}>
              {metricLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-sm">
        <span className="block text-xs text-[var(--muted)]">Saat</span>
        <input name="time" type="time" required className={inputClass} />
      </label>
      <button disabled={pending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50">
        {pending ? "Ekleniyor…" : "Ekle"}
      </button>
      {error && <span className="w-full text-xs text-red-400">{error}</span>}
    </form>
  );
}

export function RemoveReminderButton({ id, label }: { id: string; label: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`${label} hatırlatmasını sil`}
      onClick={() => startTransition(async () => void (await removeReminderAction(id)))}
      className="shrink-0 rounded-md px-2 py-1 text-xs text-[var(--muted)] hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
    >
      {pending ? "…" : "Sil"}
    </button>
  );
}
