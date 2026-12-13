import { db, type DbTx } from "@app/db";
import { z } from "zod";

/**
 * Ce que les hauts-faits lisent de la monnaie d'un membre (lecture seule), rien d'antérieur à
 * `since` (date de départ des hauts-faits). Le solde n'y est pas : un état actuel serait
 * rétroactif.
 */
export type EconomyStats = {
  /** Crédits reçus (opérations positives) depuis `since`. */
  credits: number;
  /** Monnaie reçue des hauts-faits (raison `achievement`) : 0 tant que les récompenses sont fermées. */
  fromAchievements: number;
};

/** Raison des crédits de hauts-faits (quand ils seront ouverts). */
export const ACHIEVEMENT_REASON = "achievement";

/** Statistiques de monnaie d'un membre pour les hauts-faits. */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<EconomyStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const client = opts.tx ?? db;
  const after = { userId, amount: { gt: 0 }, createdAt: { gte: since } };
  const [credits, fromAchievements] = await Promise.all([
    client.transaction.count({ where: after }),
    client.transaction.aggregate({
      where: { ...after, reason: ACHIEVEMENT_REASON },
      _sum: { amount: true },
    }),
  ]);
  return { credits, fromAchievements: fromAchievements._sum.amount ?? 0 };
}
