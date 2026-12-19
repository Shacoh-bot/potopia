import { db, type DbTx } from "@app/db";
import { z } from "zod";
import { DAILY_COUNT, dayKey, shiftDate } from "./daily";

/** Ce que les hauts-faits lisent de Pose JoJo pour un membre. */
export type PoseStats = {
  /** Poses faites. */
  rounds: number;
  /** Jours (AAAA-MM-JJ, heure de Paris) où le membre a fait au moins une pose. */
  days: string[];
  /** Jours où il a fait les 3 poses. */
  completedDays: string[];
  /** Poses à 90 % ou plus. */
  above90: number;
  /** Une pose à 100 %, une pose sous 10 %. */
  perfect: boolean;
  under10: boolean;
  /** Un jour avec les 3 poses à 80 % ou plus. */
  trio80: boolean;
  /** Jours clos (avant aujourd'hui) finis 1er du classement du jour (ex æquo compris). */
  dayWins: number;
  /** Plus longue série de jours joués d'affilée. */
  bestStreak: number;
};

function longestStreak(dates: readonly string[]): number {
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
 * Statistiques Pose JoJo d'un membre pour les hauts-faits, rien d'antérieur au jour de `since`
 * (date de départ des hauts-faits) : comptent les poses des parties du jour datées de ce jour
 * (heure de Paris) ou après, pour tous les joueurs.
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
): Promise<PoseStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const client = opts.tx ?? db;
  const today = dayKey(opts.now ?? new Date());
  const startDay = dayKey(since);
  const mine = await client.poseRound.findMany({
    where: opts.launchDay
      ? { userId, date: { gte: startDay } }
      : { userId, createdAt: { gte: since } },
    select: { date: true, percent: true },
  });
  const byDay = new Map<string, number[]>();
  for (const r of mine) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r.percent]);
  const days = [...byDay.keys()].sort();
  const completed = days.filter((d) => (byDay.get(d)?.length ?? 0) >= DAILY_COUNT);

  // classement du jour (jours clos) : somme des ressemblances, puis le plus de poses
  const closed = days.filter((d) => d < today);
  const all =
    closed.length === 0
      ? []
      : await client.poseRound.findMany({
          where: { date: { in: closed }, ...(opts.launchDay ? {} : { createdAt: { gte: since } }) },
          select: { userId: true, date: true, percent: true },
        });
  let dayWins = 0;
  for (const d of closed) {
    const acc = new Map<string, { points: number; poses: number }>();
    for (const r of all) {
      if (r.date !== d) continue;
      const a = acc.get(r.userId) ?? { points: 0, poses: 0 };
      a.points += r.percent;
      a.poses++;
      acc.set(r.userId, a);
    }
    const me = acc.get(userId);
    if (!me) continue;
    acc.delete(userId);
    const beaten = [...acc.values()].some(
      (o) => o.points > me.points || (o.points === me.points && o.poses > me.poses),
    );
    if (!beaten) dayWins++;
  }

  return {
    rounds: mine.length,
    days,
    completedDays: completed,
    above90: mine.filter((r) => r.percent >= 90).length,
    perfect: mine.some((r) => r.percent >= 100),
    under10: mine.some((r) => r.percent < 10),
    trio80: completed.some((d) => (byDay.get(d) ?? []).every((p) => p >= 80)),
    dayWins,
    bestStreak: longestStreak(days),
  };
}
