import { BRAND } from "@app/config/brand";
import { db, type DbTx } from "@app/db";
import { z } from "zod";

/** Ce que les hauts-faits lisent du Morpion pour un membre (parties finies : gagnées ou nulles). */
export type MorpionStats = {
  wins: number;
  draws: number;
  /** Adversaires différents rencontrés dans une partie finie. */
  opponents: number;
  /** A battu quelqu'un qui l'avait battu à leur partie finie précédente. */
  revenge: boolean;
  /** Jours (AAAA-MM-JJ, heure de Paris) où une partie du membre s'est jouée (fin de partie). */
  days: string[];
  /** Parties perdues par jour. */
  lossesByDay: Record<string, number>;
};

const parisDay = new Intl.DateTimeFormat("fr-CA", { timeZone: BRAND.timeZone });

/**
 * Statistiques Morpion d'un membre pour les hauts-faits, rien d'antérieur à `since` (date de
 * départ des hauts-faits) : seules les parties finies depuis comptent.
 */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<MorpionStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const games = await (opts.tx ?? db).morpionGame.findMany({
    where: {
      status: { in: ["WON", "DRAW"] },
      updatedAt: { gte: since },
      OR: [{ userA: userId }, { userB: userId }],
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { userA: true, userB: true, status: true, winner: true, updatedAt: true },
  });
  let wins = 0;
  let draws = 0;
  let revenge = false;
  const lastResult = new Map<string, "won" | "lost" | "draw">();
  const days = new Set<string>();
  const lossesByDay: Record<string, number> = {};
  for (const g of games) {
    const seat = g.userA === userId ? 0 : 1;
    const opponent = seat === 0 ? g.userB : g.userA;
    const day = parisDay.format(g.updatedAt);
    days.add(day);
    const result = g.status === "DRAW" ? "draw" : g.winner === seat ? "won" : "lost";
    if (result === "won") {
      wins++;
      if (lastResult.get(opponent) === "lost") revenge = true;
    } else if (result === "draw") draws++;
    else lossesByDay[day] = (lossesByDay[day] ?? 0) + 1;
    lastResult.set(opponent, result);
  }
  return {
    wins,
    draws,
    opponents: lastResult.size,
    revenge,
    days: [...days].sort(),
    lossesByDay,
  };
}
