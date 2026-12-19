/*
 * Rattrapage du 19/12 (Triathlon au jour de la partie, cartes / collection / Potodex sur la vraie
 * collection) : ACTIVÉ le 19/12 après la reprise du rééquilibrage et l'accord de l'utilisateur
 * (lecture prod : 21 paliers, 1 600 pièces, 7 membres, au barème de #220). Les parties du jour du
 * jour du lancement comptent en entier et la collection actuelle (hors paquets de test) compte ;
 * chaque membre est rattrapé à sa prochaine action, ou tous d'un coup par « Recalculer pour tous »
 * (idempotent : clé `ach:v2:<user>:<id>:<tier>`, un palier déjà payé ne l'est jamais deux fois).
 */
export const ACHIEVEMENT_CATCHUP_DEFAULT = true;

let enabled = ACHIEVEMENT_CATCHUP_DEFAULT;

/** Rattrapage du 19/12 actif ? */
export function achievementCatchupEnabled(): boolean {
  return enabled;
}

/** Tests seulement : active ou coupe le rattrapage pour le processus. */
export function setAchievementCatchup(on: boolean): void {
  enabled = on;
}
