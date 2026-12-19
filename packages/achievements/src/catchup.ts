/*
 * Rattrapage du 19/12 (Triathlon au jour de la partie, cartes / collection / Potodex sur la vraie
 * collection) : DÉSACTIVÉ. Il ferait verser d'un coup les paliers déjà atteints ; il attend le
 * nouveau barème (PR suivante, après accord de l'utilisateur). Activé, les parties du jour du jour
 * du lancement comptent en entier et la collection actuelle (hors paquets de test) compte ; le
 * rattrapage réel passe alors par « Recalculer pour tous » (idempotent : clé `ach:<user>:<id>:<tier>`).
 * Désactivé, le déblocage au fil de l'eau reste celui d'avant (historique et heure exacte).
 */
export const ACHIEVEMENT_CATCHUP_DEFAULT = false;

let enabled = ACHIEVEMENT_CATCHUP_DEFAULT;

/** Rattrapage du 19/12 actif ? */
export function achievementCatchupEnabled(): boolean {
  return enabled;
}

/** Tests seulement : active ou coupe le rattrapage pour le processus. */
export function setAchievementCatchup(on: boolean): void {
  enabled = on;
}
