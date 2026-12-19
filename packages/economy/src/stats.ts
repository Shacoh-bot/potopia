import { db, type DbTx } from "@app/db";
import { z } from "zod";

/**
 * Ce que les hauts-faits lisent de la monnaie d'un membre (lecture seule), rien d'antérieur à
 * `since` (date de départ des hauts-faits). Le solde actuel n'y est pas (un état actuel serait
 * rétroactif) : seulement les opérations datées de `since` ou après, et le solde atteint juste
 * après chacune d'elles (`balance_after` du ledger).
 */
export type EconomyStats = {
  /** Crédits reçus depuis `since`, hors hauts-faits et hors admin (anti-boucle, 19/12). */
  credits: number;
  /** Monnaie gagnée depuis `since`, hors hauts-faits et hors admin (« Tirelire », anti-boucle). */
  earned: number;
  /** Monnaie gagnée en jouant depuis `since` : `earned` sans le désenchantement (« Chasseur de primes »). */
  earnedFromPlay: number;
  /** Un solde palindrome d'au moins 3 chiffres (121, 1331…) atteint juste après une opération datée de `since` ou après. */
  palindromeBalance: boolean;
  /** Monnaie reçue des hauts-faits (raison `achievement`) : 0 tant que les récompenses sont fermées. */
  fromAchievements: number;
};

/** Raison des crédits de hauts-faits. */
export const ACHIEVEMENT_REASON = "achievement";

/** Raison de la transaction du rééquilibrage des hauts-faits du 19/12 (packages/achievements/sql). */
export const ACHIEVEMENT_REBALANCE_REASON = "achievement_rebalance";

/** Gains qui ne viennent pas du jeu (raison écrite par games/tcg/src/card-shop.ts). */
const NOT_PLAY_REASONS = ["Désenchantement d'une carte"];

/** Palindrome d'au moins 3 chiffres (121, 1331…). */
export function isPalindromeBalance(balance: number): boolean {
  const text = String(balance);
  return balance >= 100 && Number.isSafeInteger(balance) && text === [...text].reverse().join("");
}

/** Statistiques de monnaie d'un membre pour les hauts-faits. */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<EconomyStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const client = opts.tx ?? db;
  const after = { userId, amount: { gt: 0 }, createdAt: { gte: since } };
  // Anti-boucle (19/12) : les hauts-faits de monnaie ne comptent jamais les pièces versées par les
  // hauts-faits (ni le rééquilibrage, ni les dons d'un admin) ; sinon chaque palier payé en débloque d'autres.
  const outside = {
    ...after,
    reason: { notIn: [ACHIEVEMENT_REASON, ACHIEVEMENT_REBALANCE_REASON] },
    actorId: null,
    NOT: { idempotencyKey: { startsWith: "admin:" } },
  };
  const [credits, earned, fromPlay, fromAchievements, balances] = await Promise.all([
    client.transaction.count({ where: outside }),
    client.transaction.aggregate({ where: outside, _sum: { amount: true } }),
    client.transaction.aggregate({
      where: {
        ...outside,
        AND: [{ reason: { notIn: NOT_PLAY_REASONS } }],
      },
      _sum: { amount: true },
    }),
    client.transaction.aggregate({
      where: { ...after, reason: ACHIEVEMENT_REASON },
      _sum: { amount: true },
    }),
    // soldes distincts atteints après une opération (crédit ou débit) postérieure à `since`
    client.transaction.findMany({
      where: { userId, createdAt: { gte: since }, balanceAfter: { gte: 100 } },
      select: { balanceAfter: true },
      distinct: ["balanceAfter"],
    }),
  ]);
  return {
    credits,
    earned: earned._sum.amount ?? 0,
    earnedFromPlay: fromPlay._sum.amount ?? 0,
    palindromeBalance: balances.some((b) => isPalindromeBalance(b.balanceAfter)),
    fromAchievements: fromAchievements._sum.amount ?? 0,
  };
}
