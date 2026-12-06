/**
 * Reference ranges: turns one measurement into a plain-language assessment (pure).
 * Information only, never a diagnosis. Sources: ESC/ESH 2018 (blood pressure),
 * ADA (blood sugar), WHO (BMI), common clinical ranges for pulse, SpO2 and
 * respiratory rate. Every threshold lives here so it is easy to review.
 */
import type { EnabledMetric, GlucoseContext } from "./metrics";

export type HealthLevel = "ok" | "info" | "watch" | "consult" | "emergency";

export interface Assessment {
  level: HealthLevel;
  /** Short badge text. */
  label: string;
  /** What to do, Turkish; absent when nothing needs saying. */
  advice?: string;
}

export const LEVEL_LABEL: Record<HealthLevel, string> = {
  ok: "Normal aralıkta",
  info: "Bilgi",
  watch: "İzle",
  consult: "Doktoruna danış",
  emergency: "Acil",
};

/** Higher = more serious; used to pick the worst of several findings. */
export const LEVEL_RANK: Record<HealthLevel, number> = { ok: 0, info: 1, watch: 2, consult: 3, emergency: 4 };

const SYMPTOMS_112 = "Göğüs ağrısı, nefes darlığı, bayılma, konuşma ya da görme bozukluğu varsa 112'yi ara.";

export interface AssessContext {
  heightCm?: number | null;
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export function bmi(kg: number, heightCm: number): number {
  const m = heightCm / 100;
  return kg / (m * m);
}

function bloodPressure(sys: number, dia: number): Assessment {
  if (sys >= 180 || dia >= 120) {
    return {
      level: "emergency",
      label: "Çok yüksek",
      advice: `5 dakika dinlenip tekrar ölç. Hâlâ bu düzeydeyse hemen doktora başvur. ${SYMPTOMS_112}`,
    };
  }
  if (sys >= 160 || dia >= 100) {
    return { level: "consult", label: "Yüksek (evre 2 aralığı)", advice: "Birkaç gün aynı saatte ölçüp doktoruna göster; geciktirme." };
  }
  if (sys >= 140 || dia >= 90) {
    return { level: "consult", label: "Yüksek (evre 1 aralığı)", advice: "Tek ölçümle tanı konmaz; birkaç gün ölçüp doktoruna danış." };
  }
  if (sys >= 130 || dia >= 85) {
    return { level: "watch", label: "Yüksek-normal", advice: "Tuz, kilo ve hareket düzenini gözden geçir; ölçmeye devam et." };
  }
  if (sys < 90 || dia < 60) {
    return { level: "watch", label: "Düşük", advice: "Baş dönmesi ya da bayılma hissi varsa doktoruna danış." };
  }
  if (sys >= 120 || dia >= 80) return { level: "ok", label: "Normal" };
  return { level: "ok", label: "Optimal" };
}

function heart(bpm: number): Assessment {
  if (bpm >= 120 || bpm < 40) {
    return {
      level: "consult",
      label: bpm < 40 ? "Çok düşük nabız" : "Yüksek nabız",
      advice: `Dinlenirken ölçtüğünden emin ol ve doktoruna danış. ${SYMPTOMS_112}`,
    };
  }
  if (bpm > 100) {
    return { level: "watch", label: "Yüksek", advice: "Kafein, stres, ateş ya da hareket yüksek çıkarabilir; dinlenip tekrar ölç." };
  }
  if (bpm < 50) {
    return { level: "watch", label: "Düşük", advice: "Düzenli spor yapanlarda normal olabilir; baş dönmesi ya da halsizlik varsa doktoruna danış." };
  }
  if (bpm < 60) return { level: "ok", label: "Normal", advice: "Spor yapanlarda 60 altı sık görülür." };
  return { level: "ok", label: "Normal" };
}

function spo2(pct: number): Assessment {
  if (pct < 90) {
    return {
      level: "emergency",
      label: "Çok düşük",
      advice: "Parmağını ısıtıp tekrar ölç. Düşük kalıyorsa ya da nefes darlığı, morarma varsa 112'yi ara.",
    };
  }
  if (pct <= 92) return { level: "consult", label: "Düşük", advice: "Tekrar ölç; düşük kalıyorsa bugün doktoruna danış." };
  if (pct < 95) return { level: "watch", label: "Sınırda", advice: "Dinlenip tekrar ölç; ölçüm hatası (soğuk parmak, oje) olabilir." };
  return { level: "ok", label: "Normal" };
}

function respiration(rpm: number): Assessment {
  if (rpm < 8 || rpm > 30) {
    return { level: "emergency", label: rpm < 8 ? "Çok yavaş" : "Çok hızlı", advice: "Nefes darlığı ya da bilinç bulanıklığı varsa 112'yi ara." };
  }
  if (rpm < 10 || rpm >= 25) return { level: "consult", label: rpm < 10 ? "Yavaş" : "Hızlı", advice: "Dinlenirken tekrar say; sürüyorsa doktoruna danış." };
  if (rpm < 12 || rpm > 20) return { level: "watch", label: rpm < 12 ? "Biraz yavaş" : "Biraz hızlı", advice: "Dinlenirken tekrar say." };
  return { level: "ok", label: "Normal" };
}

function bloodSugar(mgdl: number, context: GlucoseContext): Assessment {
  if (mgdl < 54) {
    return {
      level: "emergency",
      label: "Ciddi düşük",
      advice: "Hemen şekerli bir şey ye ya da iç (meyve suyu, şeker). Toparlanamıyorsan ya da kendini kötü hissediyorsan 112'yi ara.",
    };
  }
  if (mgdl < 70) {
    return { level: "consult", label: "Düşük", advice: "15 g hızlı şeker al (yarım bardak meyve suyu), 15 dakika sonra tekrar ölç; tekrarlıyorsa doktoruna danış." };
  }
  if (context === "fasting") {
    if (mgdl >= 126) return { level: "consult", label: "Diyabet aralığı", advice: "Tek ölçümle tanı konmaz; doktoruna danış." };
    if (mgdl >= 100) return { level: "watch", label: "Yüksek-normal (bozulmuş açlık)", advice: "Ölçmeye devam et ve doktoruna söyle." };
    return { level: "ok", label: "Normal" };
  }
  if (mgdl >= 250) {
    return { level: "consult", label: "Çok yüksek", advice: "Susama, sık idrar, bulantı varsa vakit kaybetmeden doktora başvur." };
  }
  if (mgdl >= 200) return { level: "consult", label: "Yüksek", advice: "Doktoruna danış." };
  if (mgdl >= 140) return { level: "watch", label: "Yüksek-normal", advice: "Ölçmeye devam et." };
  return { level: "ok", label: "Normal" };
}

function weight(kg: number, heightCm?: number | null): Assessment | null {
  if (!heightCm) return null;
  const b = bmi(kg, heightCm);
  if (b < 18.5) return { level: "watch", label: "Zayıf (VKİ < 18,5)", advice: "Kilo kaybı istemeden olduysa doktoruna danış." };
  if (b < 25) return { level: "ok", label: "Normal kilo" };
  if (b < 30) return { level: "info", label: "Fazla kilolu (VKİ 25–29,9)" };
  return { level: "watch", label: "Obezite aralığı (VKİ ≥ 30)", advice: "Doktorunla ya da diyetisyenle bir plan yapmak iyi olur." };
}

/** One night's sleep against the 7–9 hour recommendation for adults. */
function sleep(minutes: number): Assessment {
  const h = minutes / 60;
  if (h >= 7 && h <= 9) return { level: "ok", label: "Önerilen aralıkta (7–9 saat)" };
  if (h > 9 && h <= 10) return { level: "info", label: "Biraz uzun" };
  if (h > 10) return { level: "watch", label: "Çok uzun", advice: "Sürekli çok uzun uyuyor ve yine de yorgun uyanıyorsan doktoruna danış." };
  if (h >= 6) return { level: "watch", label: "Biraz kısa", advice: "Bu gece biraz daha erken yatmayı dene." };
  if (h >= 4) return { level: "watch", label: "Kısa", advice: "Bu gece erken yat; uykusuzluk sürüyorsa doktoruna danış." };
  return { level: "watch", label: "Çok kısa", advice: "Bugün kendine yüklenme, bu gece erken yat; uykusuzluk sürüyorsa doktoruna danış." };
}

/** The weekly burnout load score (0-100). A self-assessment, never a diagnosis. */
export function burnout(score: number): Assessment {
  if (score < 35) return { level: "ok", label: "Düşük yük" };
  if (score < 55) return { level: "info", label: "Orta yük" };
  if (score < 75) return { level: "watch", label: "Yüksek yük", advice: "Bu hafta kendine dinlenme zamanı ayır. Böyle sürerse biriyle konuşmak ya da bir uzmandan destek almak iyi gelebilir." };
  return {
    level: "consult",
    label: "Çok yüksek yük",
    advice: "Uzun süredir böyle hissediyorsan bir doktordan ya da ruh sağlığı uzmanından destek al. Kendini çok kötü hissediyorsan yalnız kalma; acil bir durumda 112'yi ara.",
  };
}

/** Assessment of one measurement, or null when it cannot be judged (e.g. weight without height). */
export function assess(metric: EnabledMetric, data: Record<string, unknown>, ctx: AssessContext = {}): Assessment | null {
  switch (metric) {
    case "blood_pressure": {
      const sys = n(data.systolic);
      const dia = n(data.diastolic);
      return sys !== undefined && dia !== undefined ? bloodPressure(sys, dia) : null;
    }
    case "heart": {
      const bpm = n(data.bpm);
      return bpm !== undefined ? heart(bpm) : null;
    }
    case "spo2": {
      const v = n(data.spo2);
      return v !== undefined ? spo2(v) : null;
    }
    case "respiration": {
      const v = n(data.rpm);
      return v !== undefined ? respiration(v) : null;
    }
    case "blood_sugar": {
      const v = n(data.mgdl);
      const c = data.context as GlucoseContext | undefined;
      return v !== undefined && c ? bloodSugar(v, c) : null;
    }
    case "weight": {
      const kg = n(data.kg);
      return kg !== undefined ? weight(kg, ctx.heightCm) : null;
    }
    case "sleep": {
      const m = n(data.minutes);
      return m !== undefined ? sleep(m) : null;
    }
    // Active minutes and workouts are judged over a week (see lifestyle.ts), not per entry.
    case "activity":
    case "sport":
      return null;
    // The cycle is judged over several periods (see cycle.ts).
    case "cycle":
      return null;
    case "burnout": {
      const score = n(data.score);
      return score !== undefined ? burnout(score) : null;
    }
  }
}
