/*
 * Event de Noël 2026 : les boosters du Traîneau express ne sont donnés que du 25/12/2026 au
 * 02/01/2027 inclus, heure de Paris (fin le 03/01/2027 à 00:00 Paris = 02/01 23:00 UTC). Après, le jeu reste
 * jouable par son adresse, sans récompense, et la tuile de l'accueil disparaît.
 */

/** Identifiant de l'event : période des boosters EVENT dans l'inventaire TCG. */
export const EVENT_ID = "noel-2026";

/** Début (inclus) : 25/12/2026 00:00 à Paris. */
export const EVENT_START = new Date("2026-12-24T23:00:00Z");
/** Fin (exclue) : 03/01/2027 00:00 à Paris. */
export const EVENT_END = new Date("2027-01-02T23:00:00Z");

/** Boosters de l'event au plus par membre : 1 à la 1re partie finie, 1 au 1er score ≥ seuil. */
export const EVENT_BOOSTERS = 2;

export function isEventActive(now: Date = new Date()): boolean {
  return now >= EVENT_START && now < EVENT_END;
}
