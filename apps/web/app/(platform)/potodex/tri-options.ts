/**
 * Choix du tri du Potodex membre et adresse de la page : sans aucun import serveur, pour la barre
 * de recherche (composant client). La recherche et le tri des cases sont dans `tri.ts` (serveur).
 */
export const POTODEX_SORTS = ["numero", "rarete", "rarete-inverse", "alpha"] as const;
export type PotodexSort = (typeof POTODEX_SORTS)[number];

export const POTODEX_SORT_LABELS: Record<PotodexSort, string> = {
  numero: "Numéro",
  rarete: "Rareté (SSR → commune)",
  "rarete-inverse": "Rareté (commune → SSR)",
  alpha: "Ordre alphabétique",
};

/**
 * Cases par page du Potodex membre : 16 (demande du 19/12 ; 12 avant). La recherche, le tri, le set
 * choisi s'appliquent avant la mise en pages. Le Potodex des admins garde `POTODEX_PAGE_SIZE`.
 */
export const MEMBER_POTODEX_PAGE_SIZE = 16;

/** Cookie de session (effacé à la fermeture du navigateur) qui garde le tri choisi. */
export const POTODEX_SORT_COOKIE = "potodex_tri";

/** Tri de l'adresse, sinon celui du cookie, sinon le numéro. */
export function parseSort(...values: (string | undefined)[]): PotodexSort {
  for (const v of values) {
    if (v && (POTODEX_SORTS as readonly string[]).includes(v)) return v as PotodexSort;
  }
  return "numero";
}

/** Adresse du Potodex d'un set, avec la recherche, le tri (hors défaut) et la page. */
export function potodexHref(set: string, opts: { q?: string; sort?: PotodexSort; page?: number }) {
  const params = new URLSearchParams({ set });
  if (opts.q?.trim()) params.set("q", opts.q.trim());
  if (opts.sort && opts.sort !== "numero") params.set("tri", opts.sort);
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  return `/potodex?${params.toString()}`;
}
