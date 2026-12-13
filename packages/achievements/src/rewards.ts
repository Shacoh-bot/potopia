import type { AchievementDef } from "./types";

/**
 * Récompenses en PotoCoins des hauts-faits : FERMÉES. Tant que ce drapeau est faux, aucun crédit
 * n'est fait, aucun appel au ledger (`@app/economy`) n'existe dans ce module, `coins` vaut 0
 * partout et `unlocks.reward_tx_id` reste null. L'ouverture (PR 3, sur décision de
 * l'utilisateur) créditera par le ledger, en ajout seul, avec la clé d'idempotence
 * `ach:<membre>:<haut-fait>:<palier>`, rétroactivement pour les déblocages déjà enregistrés.
 */
export const ACHIEVEMENT_COINS_ENABLED = false;

/** PotoCoins réellement crédités pour un palier : toujours 0 tant que les récompenses sont fermées. */
export function rewardCoins(_def: AchievementDef, _tier: number): number {
  return 0;
}
