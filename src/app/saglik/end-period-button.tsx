"use client";

import { useState, useTransition } from "react";
import { endPeriodAction } from "./actions";

/** "Adet bitti": sets today as the last day of the open period. */
export function EndPeriodButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const res = await endPeriodAction(id);
            if (!res.ok) setError(res.message);
          });
        }}
        className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-sm font-medium disabled:opacity-50"
      >
        {pending ? "Kaydediliyor…" : "Adet bitti"}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
