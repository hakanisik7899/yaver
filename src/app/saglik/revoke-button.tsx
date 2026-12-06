"use client";

import { useState, useTransition } from "react";
import { withdrawHealthConsent } from "./actions";

/** Withdraws consent and deletes every health record (two taps: the second confirms). */
export function RevokeHealthConsent() {
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  if (!confirm) {
    return (
      <button type="button" onClick={() => setConfirm(true)} className="rounded-lg border border-red-500/40 px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/10">
        Rızamı geri çek ve sağlık verilerimi sil
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm">
        Kaydedilmiş tüm sağlık ölçümlerin, boyun ve hedef kilon kalıcı olarak silinir. Bu işlem geri alınamaz.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setFailed(false);
            startTransition(async () => {
              try {
                await withdrawHealthConsent();
                setConfirm(false);
              } catch {
                setFailed(true);
              }
            });
          }}
          className="rounded-lg bg-red-500 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? "Siliniyor…" : "Evet, sil"}
        </button>
        <button type="button" disabled={pending} onClick={() => setConfirm(false)} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm">
          Vazgeç
        </button>
      </div>
      {failed && <p className="text-xs text-red-400">Silinemedi, tekrar dene.</p>}
    </div>
  );
}
