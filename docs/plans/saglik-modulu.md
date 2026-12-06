# Sağlık Verileri modülü: gereksinimler ve yapılandırma planı

Durum: **S1, S2, S3 ve S4 tamamlandı** (aşağıdaki uygulama notları). S5 sırada. Her aşama ayrıca onaylanarak yapılır.

## Bağlam
Yâver kişisel asistan olarak 11 sağlık başlığını takip edecek: Kalp Sağlığı, Spor Rekoru, Uyku Takibi, Kan Oksijen Doygunluğu, Kilo Yönetimi, Tansiyon, Kan Şekeri, Tükenmişlik, Solunum Hızı, Etkili Aktivite, Adet Döngüsü. Kararlar:
- **Veri kaynağı:** Önce elle giriş (sohbetten ya da formdan). Cihaz bağlantısı sonraki aşamada.
- **Plan:** Elle kayıt ve görüntüleme herkese açık. Akıllı özellikler Pro: bildirimler, haftalık analiz, tükenmişlik skoru, sabah özetinde sağlık.

## 1. Temel ilkeler
- **Teşhis koymaz, ilaç önermez.** Yâver değerleri kaydeder, eğilimleri gösterir ve kılavuz eşiklerine göre "doktoruna danış" der. Acil eşiklerde belirti varsa 112'yi önerir.
- **Gösterilen sayılar her zaman kayıttan gelir, modelden gelmez** (takvim saatleriyle aynı kural).
- **Sağlık verisi KVKK'da özel nitelikli kişisel veridir (md. 6) ve açık rıza ister.** Modül rıza alınmadan açılmaz. Adet döngüsü ayrı ve ek rıza ister.
- **Tool Layer kuralı geçerli:** kayıt ve okuma `invokeTool()` üzerinden yapılır. Kayıt eklemek Yâver'in kendi verisi ve geri alınabilir olduğu için görevler gibi `autoByDefault` olur. Silme onay ister.
- **Ana ekran tek ekran kuralı korunur:** sağlık ayrı bir sayfadır (`/saglik`), ana ekrana kart eklenmez.

## 2. Başlıklara göre veri ve eşikler

| # | Başlık | Kaydedilen | Hesaplanan / uyarı (bilgi amaçlı) |
|---|---|---|---|
| 1 | Kalp Sağlığı | Dinlenik nabız (bpm), isteğe bağlı HRV (ms) | 7/30 gün ortalama; dinlenikte <50 veya >100 sürekli ise "doktoruna danış" |
| 2 | Spor Rekoru | Antrenman: tür, süre, mesafe, kalori, not | Türe göre kişisel rekorlar (en uzun, en hızlı tempo), haftalık toplam |
| 3 | Uyku Takibi | Yatış, kalkış, kalite 1–5, uyanma sayısı | Süre, 7 günlük ortalama, düzen (yatış saati sapması); hedef 7–9 saat |
| 4 | Kan Oksijeni | SpO₂ (%) | <95 izle, ≤92 doktora danış, <90 ve nefes darlığı varsa 112 |
| 5 | Kilo Yönetimi | Kilo (kg), isteğe bağlı yağ oranı; profilde boy ve hedef kilo | VKİ, hedefe kalan, 4 haftalık eğilim |
| 6 | Tansiyon | Büyük/küçük (mmHg), nabız, kol, ölçüm zamanı | Kategori (normal / yüksek-normal / hipertansiyon evresi); ≥180/120 ise belirti varsa 112 |
| 7 | Kan Şekeri | mg/dL ve bağlam (açlık / tokluk 2 saat / rastgele / yatmadan) | Bağlama göre aralık; <70 düşük, <54 ciddi düşük, >250 yüksek uyarısı |
| 8 | Tükenmişlik | Haftalık 5 soruluk öz değerlendirme (enerji, motivasyon, zihinsel yorgunluk, mesafe, uyku dinlendiriciliği; 1–5) | Pro: öz değerlendirme + uyku + takvim yükü (toplantı saatleri, mesai dışı etkinlikler) ile "yük göstergesi" ve öneriler. Teşhis değildir; lisanslı ölçekler (ör. MBI) kullanılmaz. |
| 9 | Solunum Hızı | Dinlenikte nefes/dk | 12–20 normal; dışında sürekli ise danış |
| 10 | Etkili Aktivite | Orta/yüksek yoğunluklu dakika, adım | Haftalık 150 dk (DSÖ) hedef çubuğu, günlük adım ortalaması |
| 11 | Adet Döngüsü | Başlangıç ve bitiş günü, akış, belirtiler | Ortalama döngü ve süre, bir sonraki tahmini başlangıç. Doğurganlık ve doğum kontrolü yorumu yapılmaz. |

Eşikler `src/lib/health/ranges.ts` içinde tek yerde tutulur ve test edilir. Kaynaklar (ESC/ESH, ADA, DSÖ) koda yorum olarak yazılır. Kodlamadan önce kılavuz değerleri bir kez daha doğrulanır.

## 3. Veri modeli (migration 0015 ve sonrası)
- **`health_entries`**
  - Alanlar: `id`, `user_id` → `auth.users on delete cascade`, `metric` (11 değerli check), `recorded_at timestamptz`, `values jsonb`, `source` (`manual` / `chat`; ileride cihaz), `note`, `created_at`.
  - Her başlığın `values` şeması zod ile doğrulanır (`src/lib/health/metrics.ts`).
  - Index: `(user_id, metric, recorded_at desc)`.
  - RLS açık; kullanıcı yalnızca kendi satırlarını okur. Yazma sunucuda admin client ile yapılır.
- **`health_profile`:** boy, doğum yılı, hedef kilo, ölçüm hatırlatma saatleri.
- **`health_consents`:** `general_at`, `cycle_at`, metin sürümü. Rıza geri çekilince ilgili veri silinir.
- **`notification_prefs`:** `health_reminders` alanı eklenir (Pro, varsayılan kapalı).
- **Özet sorguları veritabanında yapılır** (`health_daily_stats` view veya RPC); ham satırlar taranmaz (`/admin` kuralıyla aynı).

## 4. Tool Layer (`src/lib/tools/builtin/health.ts`)

| Araç | Tür | İzin | Not |
|---|---|---|---|
| `log_health_entry` | write | `autoByDefault`, reversible | "Tansiyonum 13/8.5" → kayıt. Saat ve tarih belli değilse "şimdi" kabul edilir. |
| `list_health_entries` | read | L1 | Başlık ve tarih aralığına göre |
| `get_health_summary` | read | L1 | Ortalama, min/maks, eğilim, eşik kategorisi; sayılar hesaplanmış döner |
| `delete_health_entry` | write | L3 (onay) | Yanlış kaydı silmek için |
| `get_burnout_overview` | read | L1, `requiresPro` | Öz değerlendirme, uyku ve takvim yükü |

- Her araca Türkçe `label` verilir; `tool-labels.ts`'e çip, `TOOL_PERSONA`'ya `wellness` eklenir.
- Rıza yoksa araçlar çalışmaz; "Sağlık modülünü açmak için onay gerekiyor" yanıtı ve `/saglik` bağlantısı döner.
- Adet aracı, ayrı rıza yoksa hiç görünmez.
- **Denetim kaydı:** `audit_logs` özeti değer içermez (ör. "Tansiyon kaydı eklendi"). Kodlamadan önce executor'ın girdiyi nasıl sakladığı incelenir; gerekirse sağlık araçları için girdi maskelenir.
- **Sistem prompt'una "Sağlık" bölümü:** teşhis ve ilaç yok, acil eşikte 112, değerleri araçtan oku, kullanıcı ölçüm söylediğinde kaydet.

## 5. Arayüz
- **Menü:** "Sağlık" (kalp ikonu), rail ve telefon çubuğu. Sayfa `/saglik`, başlığı "Sağlık Verileri".
- **İlk ziyaret:** açık rıza ekranı: ne toplanır, neden, model sağlayıcısına (Anthropic, yurt dışı) aktarım, saklama süresi, geri çekme hakkı.
- **`/saglik`:** 11 kart. Her kartta son değer, tarih, 7 günlük mini eğilim, "+ Ekle" ve eşik rozeti (renk + ikon + etiket). Veri yoksa "Henüz kayıt yok"; örnek sayı gösterilmez.
- **`/saglik/[metrik]`:** geçmiş grafiği (dataviz kuralları), tablo görünümü, ekleme formu, sil.
- **Güven Merkezi:** "Sağlık verileri" bölümü: rızayı geri çek, tüm sağlık verimi sil, adet takibini aç/kapat, araç izinleri.

## 6. Pro özellikleri
- **Ölçüm hatırlatmaları:** kullanıcının seçtiği saatlerde. `kind: "health_reminders"` ve `notification_log` ile tek gönderim.
- **Haftalık sağlık özeti:** Pazartesi push'u. Ek Claude çağrısı yapılırsa `recordApiUsage` kullanılır.
- **Sabah özetinde tek satır:** dün geceki uyku ve tansiyon eğilimi. Adet verisi sabah özetine ve bildirimlere asla girmez (kilit ekranında görünebilir).
- **Tükenmişlik yük göstergesi:** takvim okuma izni varsa.

## 7. Hukuk ve güvenlik
- **`/gizlilik`:** yeni veri kategorisi ve amaç; hukuki sebep açık rıza (md. 6); yurt dışına aktarım (Anthropic, Supabase bölgesi); saklama süresi ve silme; adet verisi için ayrı rıza.
- **`/kullanim-sartlari`:** "Yâver tıbbi cihaz değildir, tıbbi tavsiye vermez."
- **Hesap silme:** tüm sağlık tabloları cascade ile silinir.
- **Sonraya:** sağlık verisi dışa aktarma (CSV), kişisel veri talepleri.

## 8. Aşamalar (ince dikey dilimler)
1. **S1 Temel:** rıza ekranı, migration ve 6 sayısal başlık (kalp, SpO₂, kilo, tansiyon, kan şekeri, solunum); sohbet araçları, `/saglik` kartları, hukuk metinleri.
2. **S2 Hareket ve uyku:** Uyku, Etkili Aktivite, Spor Rekoru (yapılandırılmış kayıtlar, kişisel rekorlar).
3. **S3 Adet Döngüsü:** ayrı rıza, tahmin, gizlilik varsayılanları.
4. **S4 Akıllı katman (Pro):** Tükenmişlik (öz değerlendirme, uyku ve takvim yükü), ölçüm hatırlatmaları, haftalık özet, sabah özeti satırı.
5. **S5 Cihaz bağlantıları (araştırma):** kullanıcıya özel token ile `/api/health/ingest` webhook'u; Apple Kestirmeler köprüsü; Huawei Health Kit bulut API'si (geliştirici onayı gerekir); Android Health Connect için yardımcı uygulama. `source` alanı cihaz kayıtlarını ayırır.

## 9. Doğrulama (her aşamada)
- **`npm test`:** başlık başına zod şemaları ve eşik sınıflandırması (`ranges.test.ts`), döngü tahmini, rıza yokken araçların çalışmaması (executor testleri), Pro sınırı.
- **Kontroller:** `npm run build`, `npm run lint`.
- **Elle deneme:** sohbette "tansiyonum 13/8.5, nabız 72" yazılınca kayıt oluşmalı ve `/saglik`'te görünmeli; rıza geri çekilince veri silinmeli; Ücretsiz hesapta Pro araçları kapalı olmalı.

## S1 uygulama notları (plandan sapmalar)
- **Sütun adı `data`** (plandaki `values` yerine; `values` SQL'de ayrılmış sözcüğe yakın).
- **Özetler TypeScript'te hesaplanır** (`src/lib/health/summary.ts`): kullanıcının tek bir başlığı için en çok 60–90 günlük, sınırlı satır okunur. Veritabanı özeti yalnızca tüm kullanıcıları tarayan sorgular için gerekir (`/admin`).
- **`log_health_entry` strict değil.** API, tüm strict araç şemaları için istek başına 20 araç, toplam 24 isteğe bağlı ve 16 birleşik tipli parametre sınırı koyuyor; bu araç tek başına 15 isteğe bağlı alan taşıdığı için toplam 33 olup her sohbet isteğini 400 ile bozardı. Girdi yine zod ile doğrulanıyor. Bütçeyi `strict-budget.test.ts` koruyor; yeni araç eklerken 6 isteğe bağlı parametrelik pay kaldı.
- **Denetim kaydı:** araç tanımına `redactAuditInput` eklendi; sağlık araçlarının girdisi `audit_logs`'a yazılmaz.
- **Kapsam:** altı sayısal başlık (tansiyon, kan şekeri, kilo, kalp/nabız, SpO₂, solunum). Eşikler `ranges.ts`'te, testli. Kodlamadan önce planda istenen kılavuz doğrulaması yapılamadı (web araması kullanılmadı); değerler ESC/ESH 2018, ADA ve DSÖ ölçütlerine göre yazıldı ve **yayından önce bir hekim tarafından gözden geçirilmeli**.
- **Rıza metni sürümü** `HEALTH_CONSENT_VERSION = 1` (`store.ts`); metin değişirse artırılır.
- **Ölçüm zamanı** formda tarayıcının `datetime-local` alanından gelir ve Türkiye saati (UTC+3) kabul edilir.
- **Migration 0015 elle uygulanmalı** (Supabase SQL editörü ya da CLI); uygulanmadan `/saglik` hata verir.

## S2 uygulama notları
- **Kapsam:** Uyku Takibi, Etkili Aktivite, Spor Rekoru. Yeni migration gerekmedi (0015'teki `metric` kısıtı on bir başlığı da kabul ediyordu).
- **Uyku:** Yatış ve kalkış saati girilir; süre gece yarısını aşacak şekilde hesaplanır (`derive`). Kayıt, uyanış anıyla tarihlenir; "tarih" alanı uyanış günüdür. 7–9 saat aralığı; tek gece hiçbir zaman `watch` üstüne çıkmaz, üst üste 3 gece aralık dışındaysa "doktoruna danış" denir. Yatış saati düzeni (ortalama ve sapma), yatış saatleri 18:00'den ölçülerek hesaplanır (23:30 ile 00:30 arası 1 saat).
- **Aktivite:** Haftalık 150 dk hedef çubuğu (son 7 gün). Adım sayısı ortalaması gösterilir ama dakika eksenine çizilmez (iki ölçek tek eksende olmaz).
- **Spor:** Tür başına en uzun süre, en uzun mesafe, en iyi tempo (koşu, yürüyüş) ya da en yüksek hız (bisiklet). Rekor sayılması için aynı türde daha önceki bir antrenmanı geçmek gerekir; ilk antrenman başlangıç noktasıdır. Eşitlikte önceki antrenman rekoru tutar.
- **İki kayıt aracı:** `log_health_entry` (altı ölçüm) ve `log_lifestyle_entry` (uyku, aktivite, spor); ikisi de strict dışı, bütçe testi ikisini de korur.
- **Rıza sürümü 2:** Rıza metni yeni veri türlerini saydığı için `HEALTH_CONSENT_VERSION` 2 oldu; S1 rızası verenlerden yeniden onay istenir (veri silinmez, onaya kadar okunamaz).
- Spor için 366 gün / 500 satıra kadar okunur (rekorlar tüm geçmişten); diğer başlıklar 90 gün.

## S3 uygulama notları (kullanıcı kararlarıyla)
- **Rıza:** Ayrı bir adet rızası yok; mevcut sağlık rızası geçerli (karar). Metin adet verisini saydığı için rıza sürümü 3 oldu; herkesten metni yeniden onaylaması istenir.
- **Sohbette hiç anılmaz (karar):** Adet için sohbet aracı yok; `STANDARD_METRICS` (adet hariç) sohbet araçlarının ve genel formun tek metrik listesi. Sohbet aracının silmesi adet satırlarını atlar. Sistem prompt'u modele adet konusunu açmamasını, kullanıcı açarsa tek cümleyle "sohbette ele alınmıyor, Sağlık sayfasından takip edilebilir" demesini söyler. Veri yapay zekâ modeline hiç gitmez; gizlilik metni ve rıza kartı bunu söyler.
- **Sohbet geçmişi (karar):** Adet verisi sohbete girmediği için sohbet geçmişine de girmez; diğer sağlık değerleri mevcut kurala tabi (sohbet silinince kalkar).
- **Sayfa:** `/saglik/cycle`: döngü günü, açık adet için "Adet bitti", sonraki adet tahmini, ortalama döngü ve adet süresi, döngü uzunluğu grafiği, kayıt formu (başlangıç, bitiş, akış, belirtiler) ve silinebilir kayıt listesi. Tahmin yalnızca geçmiş başlangıçların takvim ortalamasıdır; doğurganlık, yumurtlama ve korunma yorumu yoktur (testle kilitli).
- **Kurallar:** 15–60 gün dışındaki aralıklar eksik kayıt sayılıp ortalamadan çıkar; aralık yorumları genel bilgi (döngü 21–35 gün, adet en fazla 7 gün, 90 günü aşan ara). Aynı döneme 2 günden yakın ikinci kayıt reddedilir; adet en fazla 14 gün sürebilir.
- **Spor türü `cycle` = bisiklet.** Adet metriğinin anahtarı da `cycle` olduğu için isimler çakışıyor; kayıtlı veriyi bozmamak için spor türü yeniden adlandırılmadı. Testler metrik listesine bakar, kelimeye değil.
- **S4 için kural:** Adet verisi bildirimlere, sabah özetine ve haftalık özete asla girmez.

## S4 uygulama notları
- **Migration 0016 elle uygulanmalı:** `health_reminders` tablosu (metrik kısıtında adet yok) ve `notification_prefs.health_reminders` (varsayılan açık).
- **Model kullanılmadı (karar):** Haftalık özet ve ana ekrandaki "Sağlık:" satırı sunucuda sabit metinle üretilir; sağlık verisi bunlar için yapay zekâ sağlayıcısına gitmez. Plandaki "ek Claude çağrısı" seçeneği bu yüzden uygulanmadı.
- **Bildirim gizliliği:** Haftalık bildirim gövdesi yalnızca uyku ortalaması, hareket dakikası, antrenman sayısı ve "N ölçüm kaydı" içerir; tansiyon, şeker, kilo, nabız gibi değerler yer almaz (kilit ekranı). Ayrıntı uygulamada.
- **Tükenmişlik:** Tamamı Pro. Haftalık 5 yanıtlık öz değerlendirme (enerji, motivasyon, zihinsel yorgunluk, bıkkınlık, uykunun dinlendiriciliği) 0–100 yük puanına çevrilir; klinik ölçek (MBI vb.) kullanılmaz. Yük göstergesi tek bir opak sayı yerine etkenleri listeler: kısa uyku (<6,5 sa), düzensiz yatış (±60 dk üstü), 25 saati aşan toplantı, 3+ akşam etkinliği, 2+ hafta sonu etkinliği. Taze (14 gün) bir öz değerlendirme yoksa seviye etkenlerden çıkar. Takvimden yalnızca saat ve sayı okunur; Güven Merkezi'nde `list_calendar_events` kapatıldıysa takvim kullanılmaz.
- **Hatırlatmalar:** Kullanıcının seçtiği ölçüm ve saat (en fazla 8); saatten sonra bir saat içinde gönderilir; o gün o ölçüm zaten kaydedildiyse atlanır; sessiz saatler geçerlidir. Adet için kurulamaz (tabloda ve kodda engelli).
- **Sohbet:** `get_burnout_overview` (okuma, yalnız Pro). Tükenmişlik girişi sohbetten yapılmaz (form); `list_health_entries` ve `get_health_summary` Free kullanıcıya tükenmişlik verisi döndürmez.
- **Rıza sürümü 4:** Yeni veri türleri (öz değerlendirme, hatırlatma saatleri, takvim yükü) sayıldığı için herkesten yeniden onay istenir.
- **S2'de bulunan hata düzeltildi:** Web formundan uyku kalitesi seçildiğinde değer metin olarak gidiyor ve doğrulamada reddediliyordu. Dönüşüm saf bir fonksiyona (`coerceFormValues`) taşındı ve testlendi.

## 10. Öneriler
- **Önce S1.** Tansiyon, kan şekeri ve kilo en sık takip edilen başlıklar; sohbetten kayıt Yâver'in en güçlü yanı.
- **Tükenmişlik Yâver'in farkı olabilir.** Takvim verisiyle birleşince ("bu hafta 31 saat toplantı, uykun 5,8 saate düştü") başka sağlık uygulamalarının yapamadığı bir öneri çıkar.
- **Cihaz Huawei ise** S5'teki Huawei Health Kit başvurusu S1 ile paralel başlatılabilir; onay süreci uzun.
- **Adet verisi en hassas başlık.** Varsayılan kapalı olmalı, bildirime ve sabah özetine girmemeli.
