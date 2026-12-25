import { EVENT_END } from "@app/traineau";

/*
 * Bannière de Noël en haut des pages membres : visible tant que dure l'event HO! HO! HOP!
 * (même fin que les boosters de l'event, `EVENT_END` de games/traineau : 02/01/2027 inclus, heure
 * de Paris), puis elle disparaît d'elle-même. Un membre peut la fermer : son choix est gardé dans un
 * cookie de son navigateur, lu côté serveur (pas de bannière qui apparaît puis disparaît au chargement).
 */

/** Cookie posé quand le membre ferme la bannière (valeur `ferme`). */
export const BANNIERE_NOEL_COOKIE = "banniere-noel-2026";

/** Fin de la bannière (exclue) : celle de l'event. */
export const BANNIERE_NOEL_FIN = EVENT_END;

/** Bannière montrée ? Oui avant la fin de l'event, sauf si le membre l'a fermée. */
export function banniereNoelVisible(now: Date, cookie: string | undefined): boolean {
  return now < BANNIERE_NOEL_FIN && cookie !== "ferme";
}
