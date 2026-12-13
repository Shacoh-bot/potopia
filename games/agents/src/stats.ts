import { BRAND } from "@app/config/brand";
import { db, type DbTx } from "@app/db";
import { z } from "zod";

/** Ce que les hauts-faits lisent d'Agents Doubles pour un membre (missions finies). */
export type AgentsStats = {
  won: number;
  lost: number;
  /** Mission réussie sans aucune erreur, en 5 tours ou moins. */
  flawless: boolean;
  fast: boolean;
  /** Coéquipiers différents avec qui une mission a été réussie. */
  partners: number;
  /** 3 missions réussies d'affilée avec le même partenaire (leurs missions communes). */
  duoStreak3: boolean;
  /** Jours (AAAA-MM-JJ, heure de Paris) où une mission du membre s'est finie. */
  days: string[];
  /** Missions ratées par jour. */
  lossesByDay: Record<string, number>;
};

/** Seuil de « mission éclair » (tours utilisés), à régler. */
export const FAST_MISSION_TURNS = 5;

const parisDay = new Intl.DateTimeFormat("fr-CA", { timeZone: BRAND.timeZone });

/**
 * Statistiques Agents Doubles d'un membre pour les hauts-faits, rien d'antérieur à `since` (date
 * de départ des hauts-faits) : seules les missions finies depuis comptent.
 */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<AgentsStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const games = await (opts.tx ?? db).agentsGame.findMany({
    where: {
      status: { in: ["WON", "LOST"] },
      finishedAt: { gte: since },
      OR: [{ userA: userId }, { userB: userId }],
    },
    orderBy: [{ finishedAt: "asc" }, { id: "asc" }],
    select: {
      userA: true,
      userB: true,
      status: true,
      mistakes: true,
      turnsUsed: true,
      finishedAt: true,
    },
  });
  const partners = new Set<string>();
  const runs = new Map<string, number>();
  let duoStreak3 = false;
  const days = new Set<string>();
  const lossesByDay: Record<string, number> = {};
  for (const g of games) {
    const partner = g.userA === userId ? g.userB : g.userA;
    const day = parisDay.format(g.finishedAt ?? since);
    days.add(day);
    if (g.status === "WON") {
      partners.add(partner);
      const run = (runs.get(partner) ?? 0) + 1;
      runs.set(partner, run);
      if (run >= 3) duoStreak3 = true;
    } else {
      runs.set(partner, 0);
      lossesByDay[day] = (lossesByDay[day] ?? 0) + 1;
    }
  }
  const won = games.filter((g) => g.status === "WON");
  return {
    won: won.length,
    lost: games.length - won.length,
    flawless: won.some((g) => g.mistakes === 0),
    fast: won.some((g) => g.turnsUsed !== null && g.turnsUsed <= FAST_MISSION_TURNS),
    partners: partners.size,
    duoStreak3,
    days: [...days].sort(),
    lossesByDay,
  };
}
