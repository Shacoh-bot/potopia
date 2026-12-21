// Contrat partagé du module hauts-faits (catalogue, déblocages, vues pour l'UI).
// Les montants `proposedCoins` sont le barème PROPOSÉ du catalogue : ils servent au rang de l'icône
// (bronze, argent, or, platine) et ne sont JAMAIS crédités tant que les récompenses ne sont pas
// décidées (voir ACHIEVEMENT_COINS_ENABLED dans rewards.ts).

export type AchievementRank = "bronze" | "argent" | "or" | "platine";

/**
 * `server` : évalué côté serveur dès la PR 1 ; `client` : événement du navigateur (PR 2), pas encore évalué ;
 * `paused` : gardé au catalogue mais non compté, en attente d'une décision de l'utilisateur (état actuel ou
 * donnée non datée : le compter tout de suite serait rétroactif) ou d'une donnée absente.
 */
export type AchievementTracking = "server" | "client" | "paused";

export interface AchievementTier {
  /** Identifiant stable `<haut-fait>-<seuil>` (ex. `douze-jours-7`). */
  id: string;
  name: string;
  /** Valeur numérique à atteindre (compteur ≥ threshold). */
  threshold: number;
  /** Libellé lisible du seuil (ex. « 7 journées »). */
  label: string;
  proposedCoins: number;
  /**
   * Seuil dynamique (ex. « tous les sons actifs ») : `threshold` vaut 0 et la règle du haut-fait
   * décide seule si le palier est atteint.
   */
  dynamic?: boolean;
}

export interface AchievementDef {
  id: string;
  category: string;
  name: string;
  condition: string;
  /** Caché : affiché « ??? » avec `hint` tant qu'il n'est pas débloqué. */
  hidden: boolean;
  hint?: string;
  proposedCoins: number;
  /** Paliers (vide = haut-fait simple, tier 0). */
  tiers: readonly AchievementTier[];
  tracking: AchievementTracking;
}

/** Un déblocage tel que l'UI le montre (toast, page). */
export interface UnlockView {
  /** id de la ligne achievements.unlocks */
  unlockId: string;
  achievementId: string;
  /** rang du palier (0 = haut-fait simple ou 1er palier) */
  tier: number;
  tierCount: number;
  name: string;
  tierName?: string;
  rank: AchievementRank;
  hidden: boolean;
  unlockedAt: string; // ISO
  /** PotoCoins réellement crédités (0 tant que les récompenses sont fermées). */
  coins: number;
  /** Condition au chiffre exact du palier (`conditionText`), absente pour une démo. */
  description?: string;
}

/** Ligne de la page « Mes hauts-faits ». */
export interface AchievementProgressView {
  def: AchievementDef;
  /** paliers débloqués (rangs) avec leur date */
  unlocked: { tier: number; unlockedAt: string }[];
  /** valeur actuelle du compteur (null si non suivi ou non numérique) */
  value: number | null;
  /** % de membres qui ont au moins le 1er palier (0-100, arrondi) */
  memberShare: number;
}

export const rankOf = (coins: number): AchievementRank =>
  coins <= 10 ? "bronze" : coins <= 30 ? "argent" : coins <= 75 ? "or" : "platine";
