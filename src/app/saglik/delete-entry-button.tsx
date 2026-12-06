"use client";

import { useTransition } from "react";
import { deleteHealthEntryAction } from "./actions";

export function DeleteEntryButton({ id, label }: { id: string; label: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`${label} kaydını sil`}
      onClick={() => startTransition(async () => void (await deleteHealthEntryAction(id)))}
      className="shrink-0 rounded-md px-2 py-1 text-xs text-[var(--muted)] hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
    >
      {pending ? "…" : "Sil"}
    </button>
  );
}
