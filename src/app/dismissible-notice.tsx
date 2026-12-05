"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** Amber floating notice that stays closed (per storageKey) once dismissed. */
export function DismissibleNotice({
  storageKey,
  text,
  detail,
  href,
  linkLabel,
}: {
  storageKey: string;
  text: string;
  detail?: string;
  href: string;
  linkLabel: string;
}) {
  // Hidden on the server and until localStorage is read, so a dismissed notice never flashes.
  const stored = useSyncExternalStore(
    noopSubscribe,
    () => localStorage.getItem(storageKey) === "1",
    () => true,
  );
  const [closed, setClosed] = useState(false);
  if (stored || closed) return null;

  return (
    <div
      role="status"
      className="glass rise flex items-center gap-3 rounded-2xl border border-amber-400/40 px-4 py-3 shadow-2xl"
    >
      <span className="text-lg" aria-hidden="true">
        ⏳
      </span>
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{text}</span>
        {detail && <span className="text-[var(--muted)]"> {detail}</span>}{" "}
        <Link href={href} className="font-medium whitespace-nowrap text-[var(--accent-2)] hover:underline">
          {linkLabel}
        </Link>
      </p>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(storageKey, "1");
          setClosed(true);
        }}
        aria-label="Uyarıyı kapat"
        className="shrink-0 text-lg leading-none text-[var(--muted)] hover:text-[var(--fg)]"
      >
        ×
      </button>
    </div>
  );
}
