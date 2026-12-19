import { ACHIEVEMENT_REASON, credit } from "@app/economy";
import type { DbTx } from "@app/db";
import type { AchievementDef } from "./types";

/**
 * Récompenses en PotoCoins des hauts-faits : OUVERTES (décision de l'utilisateur, 19/12, « J'ai pas
 * eu les pièces de mes hauts faits »). Chaque palier débloqué crédite son barème (`proposedCoins`
 * du palier, ou du haut-fait simple) par le ledger, dans la même transaction que le déblocage,
 * avec la clé d'idempotence `ach:v2:<membre>:<haut-fait>:<palier>` : aucune pièce versée deux fois.
 * Barème du 19/12 (rééquilibrage validé par l'utilisateur) : `proposedCoins` = PotoCoins finaux.
 * Les clés `ach:<membre>:…` (sans v2) sont celles de l'ancien barème : elles restent au ledger et
 * ne bloquent pas un palier de même rang du nouveau barème.
 * Les déblocages faits avant l'ouverture sont rattrapés par la migration
 * 20261219120000_achievements_pieces (même clé).
 */
export const ACHIEVEMENT_COINS_ENABLED = true;

/**
 * Multiplicateur du barème du catalogue : 1 depuis le rééquilibrage du 19/12 (le catalogue porte
 * les PotoCoins finaux ; l'ancien « ×10 » est dans l'histoire de la migration de rattrapage).
 * Le SQL du rééquilibrage (sql/reequilibrage-2026-12-19.sql) recopie le barème : comparé à
 * `rewardCoins` par test/reequilibrage.test.ts.
 */
export const ACHIEVEMENT_COIN_MULTIPLIER = 1;

/** PotoCoins d'un palier (rang `tier` ; 0 = haut-fait simple) : catalogue × multiplicateur. */
export function rewardCoins(def: AchievementDef, tier: number): number {
  if (!ACHIEVEMENT_COINS_ENABLED) return 0;
  const base = def.tiers.length > 0 ? (def.tiers[tier]?.proposedCoins ?? 0) : def.proposedCoins;
  return base * ACHIEVEMENT_COIN_MULTIPLIER;
}

/** Clé d'idempotence du versement d'un palier (barème du 19/12 : préfixe `ach:v2:`). */
export const rewardKey = (userId: string, achievementId: string, tier: number) =>
  `ach:v2:${userId}:${achievementId}:${tier}`;

/**
 * Verse la récompense d'un déblocage dans la transaction `tx` et renvoie l'id de la transaction
 * du ledger (null si le palier ne rapporte rien). Rejouer ne crédite pas une seconde fois.
 */
export async function payReward(
  tx: DbTx,
  unlock: { id: string; userId: string; achievementId: string; tier: number },
  def: AchievementDef,
): Promise<string | null> {
  const amount = rewardCoins(def, unlock.tier);
  if (amount <= 0) return null;
  const transaction = await credit(
    {
      userId: unlock.userId,
      amount,
      reason: ACHIEVEMENT_REASON,
      ref: unlock.id,
      idempotencyKey: rewardKey(unlock.userId, unlock.achievementId, unlock.tier),
    },
    { tx },
  );
  await tx.achievementUnlock.update({
    where: { id: unlock.id },
    data: { rewardTxId: transaction.id },
  });
  return transaction.id;
}
