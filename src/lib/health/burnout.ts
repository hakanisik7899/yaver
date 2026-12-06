/**
 * Work-load indicator (pure): the user's weekly self-assessment, their recent sleep and how heavy
 * the calendar is. It lists plain factors with advice instead of hiding them in one opaque number,
 * and never diagnoses. Calendar input is only times and counts: event titles are never read.
 */
import { burnout as burnoutAssessment, LEVEL_RANK, type HealthLevel } from "./ranges";

export interface CalendarEventLike {
  start: string;
  end: string;
  allDay: boolean;
  busy: boolean;
}

export interface CalendarLoad {
  events: number;
  /** Hours of busy, timed events. */
  meetingHours: number;
  /** Timed events starting at 19:00 or later. */
  eveningCount: number;
  /** Timed events on Saturday or Sunday. */
  weekendCount: number;
  /** Busiest single day, in hours. */
  busiestDayHours: number;
}

const TZ = "Europe/Istanbul";
const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", hour: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" });
const MAX_EVENT_HOURS = 10; // a longer block is a travel or all-day placeholder, not a meeting

function localParts(iso: string) {
  const p = Object.fromEntries(parts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekend: p.weekday === "Sat" || p.weekday === "Sun" };
}

/** Calendar load of the events given (the caller passes the last 7 days). */
export function calendarLoad(events: CalendarEventLike[]): CalendarLoad {
  const timed = events.filter((e) => !e.allDay && e.busy);
  const byDay = new Map<string, number>();
  let hours = 0;
  let evening = 0;
  let weekend = 0;
  for (const e of timed) {
    const h = Math.min(Math.max((Date.parse(e.end) - Date.parse(e.start)) / 3_600_000, 0), MAX_EVENT_HOURS);
    const p = localParts(e.start);
    hours += h;
    byDay.set(p.date, (byDay.get(p.date) ?? 0) + h);
    if (p.hour >= 19) evening++;
    if (p.weekend) weekend++;
  }
  return {
    events: timed.length,
    meetingHours: Math.round(hours * 10) / 10,
    eveningCount: evening,
    weekendCount: weekend,
    busiestDayHours: Math.round(Math.max(0, ...byDay.values()) * 10) / 10,
  };
}

export interface BurnoutInputs {
  /** Latest weekly self-assessment score (0-100) and how many days ago it was given. */
  selfScore: number | null;
  selfAgeDays: number | null;
  /** Average sleep of the last 7 days in hours, from at least 3 nights. */
  sleepAvgHours: number | null;
  /** Standard deviation of the bedtime in minutes. */
  bedtimeSpreadMin: number | null;
  calendar: CalendarLoad | null;
}

export interface BurnoutFactor {
  key: "sleep_short" | "sleep_irregular" | "heavy_meetings" | "evening_work" | "weekend_work";
  label: string;
  advice: string;
}

export interface BurnoutOverview {
  /** null when there is nothing to judge from. */
  level: HealthLevel | null;
  selfScore: number | null;
  selfLabel: string | null;
  factors: BurnoutFactor[];
  /** What is missing, so the user (or the assistant) can say how to complete the picture. */
  missing: string[];
}

const SELF_FRESH_DAYS = 14;
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

export function burnoutOverview(i: BurnoutInputs): BurnoutOverview {
  const fresh = i.selfScore !== null && i.selfAgeDays !== null && i.selfAgeDays <= SELF_FRESH_DAYS;
  const factors: BurnoutFactor[] = [];

  if (i.sleepAvgHours !== null && i.sleepAvgHours < 6.5) {
    factors.push({ key: "sleep_short", label: `Uykun kısa (ortalama ${nf.format(i.sleepAvgHours)} saat)`, advice: "Bu hafta birkaç akşam daha erken yatmayı dene; uyku, yükle başa çıkmanın temelidir." });
  }
  if (i.bedtimeSpreadMin !== null && i.bedtimeSpreadMin > 60) {
    factors.push({ key: "sleep_irregular", label: `Yatış saatin düzensiz (±${i.bedtimeSpreadMin} dk)`, advice: "Her gün aynı saatte yatmak dinlenme kalitesini artırır." });
  }
  if (i.calendar && i.calendar.meetingHours > 25) {
    factors.push({ key: "heavy_meetings", label: `Takvimin yoğun (son 7 günde ${nf.format(i.calendar.meetingHours)} saat toplantı)`, advice: "Önümüzdeki hafta için takvimine iki saatlik bir odak ya da dinlenme bloğu koymayı düşün." });
  }
  if (i.calendar && i.calendar.eveningCount >= 3) {
    factors.push({ key: "evening_work", label: `Akşam saatlerinde ${i.calendar.eveningCount} etkinlik var`, advice: "Akşamları işten kopmana yer bırak; en az birini başka bir güne taşıyabilir misin?" });
  }
  if (i.calendar && i.calendar.weekendCount >= 2) {
    factors.push({ key: "weekend_work", label: `Hafta sonuna ${i.calendar.weekendCount} etkinlik sarkmış`, advice: "Hafta sonundan en az bir günü etkinliksiz tutmayı dene." });
  }

  const missing: string[] = [];
  if (!fresh) missing.push("Son iki haftada öz değerlendirme yok");
  if (i.sleepAvgHours === null) missing.push("Uyku düzenini görmek için son günlerde en az 3 gece kaydı gerekir");
  if (!i.calendar) missing.push("Takvim bilgisi okunamadı");

  const self = fresh ? burnoutAssessment(i.selfScore as number) : null;
  let level: HealthLevel | null = self?.level ?? null;
  if (level === null && factors.length > 0) level = factors.length >= 3 ? "watch" : "info";
  if (level === null && (i.sleepAvgHours !== null || i.calendar)) level = "ok";
  // Several pressures add up even when the self-assessment looks calm.
  if (level !== null && factors.length >= 3 && LEVEL_RANK[level] < LEVEL_RANK.watch) level = "watch";

  return { level, selfScore: fresh ? i.selfScore : null, selfLabel: self?.label ?? null, factors, missing };
}
