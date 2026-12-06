"use client";

import { useState, useTransition } from "react";
import { giveHealthConsent } from "./actions";

/** First visit: explicit consent (KVKK m. 6) before any health data is stored. */
export function ConsentCard() {
  const [agreed, setAgreed] = useState(false);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  return (
    <section className="glass rise space-y-4 rounded-3xl p-5">
      <h2 className="font-display text-lg font-semibold">Sağlık verilerin için açık rıza</h2>
      <p className="text-sm text-[var(--muted)]">
        Sağlık verileri özel nitelikli kişisel veridir. Yaver bunları yalnızca sen izin verirsen kaydeder.
      </p>
      <ul className="list-disc space-y-1.5 pl-5 text-sm">
        <li>
          <strong>Ne kaydedilir:</strong> sohbette söylediğin ya da buradan girdiğin ölçümler (tansiyon, kan şekeri,
          kilo, nabız, kan oksijeni, solunum hızı), uykun (yatış ve kalkış saati, kalitesi), hareket dakikaların ve
          adım sayın, antrenmanların (tür, süre, mesafe, kalori), adet döngün (başlangıç ve bitiş günü, akış, belirtiler),
          Pro planda haftalık tükenmişlik öz değerlendirmen (beş yanıt) ve ölçüm hatırlatma saatlerin, ölçüm zamanı, notun ve
          istersen boyun ile hedef kilon. Pro planda tükenmişlik göstergesi için takvimindeki etkinliklerin saatleri ve sayısı
          da hesaba katılır; etkinlik başlıklarına bakılmaz.
        </li>
        <li>
          <strong>Ne için:</strong> değerlerini göstermek, ortalama ve eğilimleri çıkarmak, sohbette sorularını
          yanıtlamak. Yaver tıbbi cihaz değildir; teşhis koymaz, ilaç önermez.
        </li>
        <li>
          <strong>Kimlerle paylaşılır:</strong> verilerin Supabase&apos;de saklanır. Sohbette sağlık verini sorduğunda
          ilgili değerler yanıtı hazırlamak için yapay zekâ modeline (Anthropic) gönderilir. Başka kimseyle
          paylaşılmaz, reklam için kullanılmaz. Adet döngüsü verilerin bunun dışında: sohbette hiç kullanılmaz ve yapay
          zekâ modeline gönderilmez, yalnızca Sağlık sayfasında görünür. Haftalık özet bildirimi ve ana ekrandaki sağlık satırı da
          yapay zekâ kullanılmadan hesaplanır.
        </li>
        <li>
          <strong>Rızanı geri çekebilirsin:</strong> istediğin an Güven Merkezi&apos;nden ya da bu sayfadan geri çekersin;
          kaydedilmiş tüm sağlık verilerin silinir. Sohbet geçmişinde bahsettiğin değerler için ilgili sohbetleri
          Geçmiş sayfasından ayrıca silebilirsin.
        </li>
      </ul>
      <p className="text-xs text-[var(--muted)]">
        Ayrıntılar için{" "}
        <a href="/gizlilik" className="text-[var(--accent-2)] hover:underline">
          Gizlilik ve KVKK Aydınlatma Metni
        </a>
        .
      </p>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
        <span>Sağlık verilerimin yukarıda anlatılan amaçlarla işlenmesine açık rıza veriyorum.</span>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!agreed || pending}
          onClick={() => {
            setFailed(false);
            startTransition(async () => {
              try {
                await giveHealthConsent();
              } catch {
                setFailed(true);
              }
            });
          }}
          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-40"
        >
          {pending ? "Kaydediliyor…" : "Rıza veriyorum"}
        </button>
        {failed && <span className="text-xs text-red-400">Kaydedilemedi, tekrar dene.</span>}
      </div>
    </section>
  );
}
