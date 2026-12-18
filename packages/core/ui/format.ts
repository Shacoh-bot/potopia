import { BRAND } from "@app/config/brand";

const rtf = new Intl.RelativeTimeFormat(BRAND.locale, { numeric: "auto" });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** « il y a 5 minutes », « hier »… ; date complète au-delà d'une semaine. */
export function formatRelative(date: Date, now = new Date()): string {
  const diff = date.getTime() - now.getTime();
  if (Math.abs(diff) > 7 * 86_400_000) {
    return date.toLocaleDateString(BRAND.locale, {
      day: "numeric",
      month: "short",
      timeZone: BRAND.timeZone,
    });
  }
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return "à l'instant";
}

/** Date courte de l'activité compacte : « 5 min », « 3 h », « 2 j », puis « 12/11 ». */
export function formatShort(date: Date, now = new Date()): string {
  const min = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60_000));
  if (min < 1) return "à l'instant";
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h`;
  if (min < 7 * 24 * 60) return `${Math.round(min / (24 * 60))} j`;
  return date.toLocaleDateString(BRAND.locale, {
    day: "2-digit",
    month: "2-digit",
    timeZone: BRAND.timeZone,
  });
}
