/** Hauts-faits ouverts à tous les membres (`ACHIEVEMENTS_OPEN=1`) ; sinon réservés aux admins. */
export function achievementsOpen(): boolean {
  return process.env.ACHIEVEMENTS_OPEN === "1";
}

/**
 * Drapeau d'affichage des hauts-faits, décidé côté serveur : visibles pour un admin, ou pour tous
 * quand `ACHIEVEMENTS_OPEN=1` (ouverture). Pages, lien de l'en-tête, toast et server actions
 * passent par lui. Les déblocages sont enregistrés pour tous les membres dans tous les cas.
 */
export function achievementsVisible({ isAdmin }: { isAdmin: boolean }): boolean {
  return isAdmin || achievementsOpen();
}
