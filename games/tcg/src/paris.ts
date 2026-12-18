import { BRAND } from "@app/config/brand";

/*
 * Dates à Paris (`BRAND.timeZone`) pour les boosters gratuits (un par jour) et achetés (deux par
 * semaine) : le serveur tourne en UTC, mais le jour et la semaine des membres sont ceux de Paris.
 * Même calcul que `todayParis` / `parisMidnight` de TROIS (games/trois/src/words.ts), recopié ici :
 * un jeu n'importe pas le code d'un autre jeu.
 */

/** Date du jour à Paris, au format YYYY-MM-DD. */
export function todayParis(now = new Date()): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: BRAND.timeZone }).format(now);
}

/** Instant où commence une date à Paris : minuit, à 22 h ou 23 h UTC la veille selon la saison. */
export function parisMidnight(date: string): Date {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  for (const hours of [2, 1]) {
    const t = utc - hours * 3_600_000;
    if (todayParis(new Date(t)) === date) return new Date(t);
  }
  return new Date(utc);
}

/**
 * Semaine ISO (du lundi au dimanche) du jour de Paris, au format `2026-W51` : la semaine 1 est
 * celle du premier jeudi de l'année, donc fin décembre peut tomber en semaine 1 de l'année
 * suivante (et début janvier en semaine 52 ou 53 de la précédente).
 */
export function parisWeekKey(now = new Date()): string {
  const [y = 0, m = 1, d = 1] = todayParis(now).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  // lundi = 1 … dimanche = 7 ; le jeudi de la même semaine donne l'année ISO
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const isoYear = day.getUTCFullYear();
  const week = Math.ceil(((day.getTime() - Date.UTC(isoYear, 0, 1)) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}
