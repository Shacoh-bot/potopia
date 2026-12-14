/*
 * Recherche et filtre par catégorie des hauts-faits (page « Mes hauts-faits » et page admin) :
 * fonctions pures, sans React. Le texte cherché est comparé sans casse ni accents à ce que la
 * ligne MONTRE : pour un caché pas encore débloqué, « ??? » et son indice, jamais son vrai nom, sa
 * condition ni ses paliers (l'appelant ne doit pas les mettre dans la ligne).
 */

/** Ce qu'une ligne expose à la recherche. */
export interface SearchableAchievement {
  /** Nom affiché (« ??? » pour un caché pas encore débloqué). */
  name: string;
  /** Condition affichée (l'indice pour un caché pas encore débloqué). */
  description: string;
  category: string;
  /** Noms des paliers affichables (vide pour un caché pas encore débloqué). */
  tierNames: readonly string[];
}

/** Valeur du menu « Catégorie » pour toutes les catégories. */
export const ALL_CATEGORIES = "";

/** Minuscules, sans accents (é → e, œ → oe…), espaces resserrés. */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/\s+/g, " ")
    .trim();
}

/** Vrai si chaque mot de `query` se trouve dans le nom, la condition, la catégorie ou un palier. */
export function matchesQuery(item: SearchableAchievement, query: string): boolean {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeSearch(
    [item.name, item.description, item.category, ...item.tierNames].join(" \n "),
  );
  return words.every((word) => haystack.includes(word));
}

export interface AchievementFilter {
  query: string;
  /** Catégorie exacte, ou `ALL_CATEGORIES`. */
  category: string;
}

/** Lignes qui passent la recherche et le filtre de catégorie, dans leur ordre. */
export function filterAchievements<T extends SearchableAchievement>(
  items: readonly T[],
  filter: AchievementFilter,
): T[] {
  return items.filter(
    (item) =>
      (filter.category === ALL_CATEGORIES || item.category === filter.category) &&
      matchesQuery(item, filter.query),
  );
}

/** Catégories présentes, dans l'ordre d'apparition (celui du catalogue). */
export function achievementCategories(items: readonly { category: string }[]): string[] {
  return [...new Set(items.map((item) => item.category))];
}

/** « 1 résultat », « 12 résultats », « Aucun résultat ». */
export function resultCountLabel(n: number): string {
  return n === 0 ? "Aucun résultat" : `${n} résultat${n > 1 ? "s" : ""}`;
}
