"use client";

import { useRef, useState, useTransition } from "react";
import { CYCLE_SYMPTOMS, CYCLE_SYMPTOM_LABEL, FLOW_LABEL, FLOW_LEVELS } from "@/lib/health/metrics";
import { addPeriodAction } from "./actions";

const inputClass =
  "w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-base outline-none focus:border-[var(--accent)] sm:text-sm";

/** Logs a period: first day (default today), optional last day, flow and symptoms. */
export function CycleForm({ today }: { today: string }) {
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
        const end = String(data.get("end") ?? "");
        const flow = String(data.get("flow") ?? "");
        const symptoms = data.getAll("symptoms").map(String);
        setMessage(null);
        startTransition(async () => {
          const res = await addPeriodAction({
            start: String(data.get("start") ?? ""),
            end: end || undefined,
            flow: flow || undefined,
            symptoms: symptoms.length ? symptoms : undefined,
          });
          if (res.ok) {
            form.current?.reset();
            setMessage({ ok: true, text: `Kaydedildi: ${res.entry.headline}` });
          } else setMessage({ ok: false, text: res.message });
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="text-xs text-[var(--muted)]">Başlangıç günü</span>
          <input name="start" type="date" required defaultValue={today} max={today} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-xs text-[var(--muted)]">Bitiş günü · henüz bitmediyse boş bırak</span>
          <input name="end" type="date" max={today} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-xs text-[var(--muted)]">Akış · isteğe bağlı</span>
          <select name="flow" defaultValue="" className={inputClass}>
            <option value="">Seçme</option>
            {FLOW_LEVELS.map((f) => (
              <option key={f} value={f}>
                {FLOW_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-xs text-[var(--muted)]">Belirtiler · isteğe bağlı</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {CYCLE_SYMPTOMS.map((s) => (
            <label key={s} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="symptoms" value={s} className="h-4 w-4 accent-[var(--accent)]" />
              {CYCLE_SYMPTOM_LABEL[s]}
            </label>
          ))}
        </div>
      </fieldset>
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
