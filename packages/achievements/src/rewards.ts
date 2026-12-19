import { ACHIEVEMENT_REASON, credit } from "@app/economy";
import type { DbTx } from "@app/db";
import type { AchievementDef } from "./types";

/**
 * Récompenses en PotoCoins des hauts-faits : OUVERTES (décision de l'utilisateur, 19/12, « J'ai pas
 * eu les pièces de mes hauts faits »). Chaque palier débloqué crédite son barème (`proposedCoins`
 * du palier, ou du haut-fait simple, × ACHIEVEMENT_COIN_MULTIPLIER) par le ledger, dans la même transaction que le déblocage,
 * avec la clé d'idempotence `ach:<membre>:<haut-fait>:<palier>` : aucune pièce versée deux fois.
 * Les déblocages faits avant l'ouverture sont rattrapés par la migration
 * 20261219120000_achievements_pieces (même clé).
 */
export const ACHIEVEMENT_COINS_ENABLED = true;

/**
 * Multiplicateur du barème du catalogue (décision de l'utilisateur, 19/12 : économie du 13/12,
 * « tout ×10 »). Seule source du montant versé : le code (`rewardCoins`) et la migration de
 * rattrapage (barème recopié, comparé à `rewardCoins` par test/recompenses.test.ts) en dépendent.
 */
export const ACHIEVEMENT_COIN_MULTIPLIER = 10;

/** PotoCoins d'un palier (rang `tier` ; 0 = haut-fait simple) : catalogue × multiplicateur. */
export function rewardCoins(def: AchievementDef, tier: number): number {
  if (!ACHIEVEMENT_COINS_ENABLED) return 0;
  const base = def.tiers.length > 0 ? (def.tiers[tier]?.proposedCoins ?? 0) : def.proposedCoins;
  return base * ACHIEVEMENT_COIN_MULTIPLIER;
}

/** Clé d'idempotence du versement d'un palier (reprise telle quelle par la migration de rattrapage). */
export const rewardKey = (userId: string, achievementId: string, tier: number) =>
  `ach:${userId}:${achievementId}:${tier}`;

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
