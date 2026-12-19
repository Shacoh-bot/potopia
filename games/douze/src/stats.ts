import { db, type DbTx } from "@app/db";
import { z } from "zod";
import { dayKey, periodEnd, periodStart, shiftDate } from "./daily";
import { dayTitle } from "./titles";
import { MAX_DAY_POINTS, MAX_TRIAL_POINTS, TRIAL_COUNT } from "./trials";

/** Ce que les hauts-faits lisent de DOUZE pour un membre. */
export type DouzeStats = {
  /** Jours (AAAA-MM-JJ, heure de Paris) où le membre a joué au moins une épreuve. */
  days: string[];
  /** Jours où il a fini ses 12 épreuves. */
  completedDays: string[];
  /** Journées parfaites : 12 épreuves à 12 points (144). */
  perfectDays: number;
  /** Épreuves à 12 points. */
  trials12: number;
  /** Au moins une épreuve à 0 point. */
  zero: boolean;
  /** Titres de journée différents obtenus (journées finies). */
  titles: number;
  /** Jours clos (avant aujourd'hui) finis 1er du classement du jour (ex æquo compris). */
  dayWins: number;
  /** Une semaine, un mois clos fini 1er du classement. */
  weekWin: boolean;
  monthWin: boolean;
  /** Plus longue série de journées finies d'affilée. */
  bestStreak: number;
};

type Row = { userId: string; date: string; points: number };

/** Le membre est 1er (personne n'a strictement mieux) parmi les scores donnés. */
function isFirst<T>(mine: T, others: T[], better: (a: T, b: T) => boolean): boolean {
  return !others.some((o) => better(o, mine));
}

/** Plus longue suite de jours consécutifs dans une liste de dates. */
export function longestStreak(dates: readonly string[]): number {
  let best = 0;
  let run = 0;
  let last = "";
  for (const day of [...new Set(dates)].sort()) {
    run = last && shiftDate(last, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return best;
}

/**
 * Statistiques DOUZE d'un membre pour les hauts-faits, rien d'antérieur au jour de `since` (date de
 * départ des hauts-faits) : comptent les épreuves des parties du jour datées de ce jour (heure de
 * Paris) ou après, pour tous les joueurs ; une partie du jour de lancement commencée avant l'heure
 * exacte compte donc en entier (Triathlon du 19/12). Les
 * classements ne comptent que les périodes closes (jour, semaine ou mois fini avant aujourd'hui),
 * commencées depuis `since`, comme le classement du site.
 */
export async function statsFor(
  userId: string,
  opts: {
    since: Date;
    tx?: DbTx;
    now?: Date;
    /**
     * Rattrapage du 19/12 (désactivé tant que le nouveau barème n'est pas validé) : vrai, comptent
     * les parties du jour datées du jour de `since` (heure de Paris) ou après ; faux, seules celles
     * jouées depuis l'heure exacte de `since`.
     */
    launchDay?: boolean;
  },
): Promise<DouzeStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const client = opts.tx ?? db;
  const today = dayKey(opts.now ?? new Date());
  const startDay = dayKey(since);
  const mine = await client.douzeRound.findMany({
    where: opts.launchDay
      ? { userId, date: { gte: startDay } }
      : { userId, createdAt: { gte: since } },
    select: { date: true, points: true },
  });
  const byDay = new Map<string, number[]>();
  for (const r of mine) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r.points]);
  const days = [...byDay.keys()].sort();
  const completed = days.filter((d) => (byDay.get(d)?.length ?? 0) >= TRIAL_COUNT);
  const totalOf = (d: string) => (byDay.get(d) ?? []).reduce((n, p) => n + p, 0);

  // classements : les manches de tous les joueurs sur les périodes closes où le membre a joué
  const closed = days.filter((d) => d < today);
  const first = closed[0];
  const others: Row[] =
    first === undefined
      ? []
      : await client.douzeRound.findMany({
          where: {
            date: {
              // début de la semaine ou du mois du premier jour joué, le plus ancien des deux, mais
              // pas avant le jour de départ (rien d'antérieur ne compte, pour personne)
              gte: [
                [periodStart(first, "week"), periodStart(first, "month")].sort()[0] ?? first,
                startDay,
              ].sort()[1],
              lt: today,
            },
            ...(opts.launchDay ? {} : { createdAt: { gte: since } }),
          },
          select: { userId: true, date: true, points: true },
        });

  const score = (rows: Row[]) => {
    const acc = new Map<string, { points: number; perfect: number; days: Set<string> }>();
    for (const r of rows) {
      const a = acc.get(r.userId) ?? { points: 0, perfect: 0, days: new Set<string>() };
      a.points += r.points;
      if (r.points === MAX_TRIAL_POINTS) a.perfect++;
      a.days.add(r.date);
      acc.set(r.userId, a);
    }
    return acc;
  };

  let dayWins = 0;
  for (const d of closed) {
    const acc = score(others.filter((r) => r.date === d));
    const me = acc.get(userId);
    if (!me) continue;
    acc.delete(userId);
    // classement du jour : points, puis épreuves parfaites
    if (
      isFirst(
        me,
        [...acc.values()],
        (a, b) => a.points > b.points || (a.points === b.points && a.perfect > b.perfect),
      )
    ) {
      dayWins++;
    }
  }

  const periodWin = (period: "week" | "month") => {
    const starts = new Set(closed.map((d) => periodStart(d, period)));
    for (const start of starts) {
      const end = periodEnd(start, period);
      if (end >= today || start < startDay) continue;
      const acc = score(others.filter((r) => r.date >= start && r.date <= end));
      const me = acc.get(userId);
      if (!me) continue;
      acc.delete(userId);
      // semaine ou mois : points, puis le moins de jours joués
      if (
        isFirst(
          me,
          [...acc.values()],
          (a, b) => a.points > b.points || (a.points === b.points && a.days.size < b.days.size),
        )
      ) {
        return true;
      }
    }
    return false;
  };

  return {
    days,
    completedDays: completed,
    perfectDays: completed.filter((d) => totalOf(d) >= MAX_DAY_POINTS).length,
    trials12: mine.filter((r) => r.points === MAX_TRIAL_POINTS).length,
    zero: mine.some((r) => r.points === 0),
    titles: new Set(completed.map((d) => dayTitle(totalOf(d)))).size,
    dayWins,
    weekWin: periodWin("week"),
    monthWin: periodWin("month"),
    bestStreak: longestStreak(completed),
  };
}
