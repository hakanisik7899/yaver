"use client";

import { useState, useTransition } from "react";
import { saveHealthProfileAction } from "./actions";

const inputClass =
  "w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-base outline-none focus:border-[var(--accent)] sm:text-sm";

/** Height (for BMI) and goal weight; both optional. */
export function ProfileForm({ heightCm, goalKg }: { heightCm: number | null; goalKg: number | null }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const num = (k: string) => {
          const v = String(data.get(k) ?? "").trim().replace(",", ".");
          return v ? Number(v) : null;
        };
        setMessage(null);
        startTransition(async () => {
          const res = await saveHealthProfileAction({ height_cm: num("height_cm"), goal_weight_kg: num("goal_weight_kg") });
          setMessage(res.ok ? { ok: true, text: "Kaydedildi." } : { ok: false, text: res.message });
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-xs text-[var(--muted)]">Boy (cm)</span>
          <input name="height_cm" type="number" inputMode="decimal" min={100} max={230} step={0.1} defaultValue={heightCm ?? ""} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-xs text-[var(--muted)]">Hedef kilo (kg)</span>
          <input name="goal_weight_kg" type="number" inputMode="decimal" min={20} max={400} step={0.1} defaultValue={goalKg ?? ""} className={inputClass} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-lg border border-[var(--border-strong)] px-4 py-2 text-sm font-medium disabled:opacity-50">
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
