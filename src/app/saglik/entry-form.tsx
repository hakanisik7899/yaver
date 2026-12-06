"use client";

import { useRef, useState, useTransition } from "react";
import { metricDef, type EnabledMetric } from "@/lib/health/metrics";
import { addHealthEntryAction } from "./actions";

const inputClass =
  "w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-base outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)] sm:text-sm";

/** Measurement form, generated from the metric's field list. Date and time default to now. */
export function EntryForm({ metric, maxLocal }: { metric: EnabledMetric; maxLocal: string }) {
  const def = metricDef(metric);
  const isSleep = metric === "sleep";
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={form}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const values: Record<string, string> = {};
        for (const f of def.fields) if (!f.hidden) values[f.key] = String(data.get(f.key) ?? "");
        // Sleep is dated by its wake-up day (date input). Otherwise datetime-local is
        // "YYYY-MM-DDTHH:MM", read as Türkiye time; empty means now.
        const when = String(data.get("when") ?? "");
        const wakeDay = String(data.get("date") ?? "");
        const [date, time] = isSleep ? [wakeDay || undefined, undefined] : when ? when.split("T") : [undefined, undefined];
        const note = String(data.get("note") ?? "").trim();
        setMessage(null);
        startTransition(async () => {
          const res = await addHealthEntryAction({ metric, values, date, time, note: note || undefined });
          if (res.ok) {
            form.current?.reset();
            setMessage({ ok: true, text: `Kaydedildi: ${res.entry.headline}` });
          } else setMessage({ ok: false, text: res.message });
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {def.fields.filter((f) => !f.hidden).map((f) => (
          <label key={f.key} className="space-y-1 text-sm">
            <span className="text-xs text-[var(--muted)]">
              {f.label}
              {f.unit ? ` (${f.unit})` : ""}
              {f.optional ? " · isteğe bağlı" : ""}
            </span>
            {f.type === "select" ? (
              <select name={f.key} defaultValue="" required={!f.optional} className={inputClass}>
                <option value="" disabled={!f.optional}>
                  {f.optional ? "Seçme" : "Seç…"}
                </option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === "time" ? (
              <input name={f.key} type="time" required={!f.optional} className={inputClass} />
            ) : (
              <input
                name={f.key}
                type="number"
                inputMode="decimal"
                min={f.min}
                max={f.max}
                step={f.step}
                required={!f.optional}
                className={inputClass}
              />
            )}
          </label>
        ))}
        {isSleep ? (
          <label className="space-y-1 text-sm">
            <span className="text-xs text-[var(--muted)]">Uyanış günü · boş bırakırsan bugün</span>
            <input name="date" type="date" max={maxLocal.slice(0, 10)} className={inputClass} />
          </label>
        ) : (
          <label className="space-y-1 text-sm">
            <span className="text-xs text-[var(--muted)]">{metric === "sport" ? "Başlangıç zamanı" : "Ölçüm zamanı"} · boş bırakırsan şimdi</span>
            <input name="when" type="datetime-local" max={maxLocal} className={inputClass} />
          </label>
        )}
        <label className="space-y-1 text-sm">
          <span className="text-xs text-[var(--muted)]">Not · isteğe bağlı</span>
          <input name="note" maxLength={200} className={inputClass} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50">
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </button>
        {message && (
          <span role="status" className={`text-sm ${message.ok ? "text-emerald-300" : "text-red-400"}`}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
}
