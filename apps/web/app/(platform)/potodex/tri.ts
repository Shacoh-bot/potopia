import { CARD_RARITIES, type PotodexEntry } from "@app/tcg";

/**
 * Recherche et tri du Potodex membre (demande du 19/12). Le tri par défaut est l'ordre du set
 * (numéro, la normale avant l'Alt Art). Une case pas encore trouvée ne révèle ni nom, ni rareté,
 * ni texte : la recherche ne la trouve jamais, et les tris par rareté ou par nom la rangent à la
 * fin, dans l'ordre des numéros.
 */
export const POTODEX_SORTS = ["numero", "rarete", "rarete-inverse", "alpha"] as const;
export type PotodexSort = (typeof POTODEX_SORTS)[number];

export const POTODEX_SORT_LABELS: Record<PotodexSort, string> = {
  numero: "Numéro",
  rarete: "Rareté (SSR → commune)",
  "rarete-inverse": "Rareté (commune → SSR)",
  alpha: "Ordre alphabétique",
};

/** Cookie de session (effacé à la fermeture du navigateur) qui garde le tri choisi. */
export const POTODEX_SORT_COOKIE = "potodex_tri";

/** Tri de l'adresse, sinon celui du cookie, sinon le numéro. */
export function parseSort(...values: (string | undefined)[]): PotodexSort {
  for (const v of values) {
    if (v && (POTODEX_SORTS as readonly string[]).includes(v)) return v as PotodexSort;
  }
  return "numero";
}

/** Texte sans casse ni accents (« reveil » trouve « Réveil »). */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Cases à afficher : celles qui passent la recherche (chaque mot doit se trouver dans le nom, le
 * type, la famille ou le texte d'effet d'une carte trouvée), dans l'ordre du tri demandé.
 */
export function searchAndSortDex(
  entries: readonly PotodexEntry[],
  query: string,
  sort: PotodexSort,
): PotodexEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const kept = words.length
    ? entries.filter((e) => {
        if (!e.found) return false;
        const c = e.card;
        const text = fold([c.name, c.type, c.family ?? "", c.effectText].join(" "));
        return words.every((w) => text.includes(w));
      })
    : [...entries];
  const byNumber = (a: PotodexEntry, b: PotodexEntry) =>
    a.number - b.number || Number(a.altArt) - Number(b.altArt);
  if (sort === "numero") return kept.sort(byNumber);
  const rank = (e: PotodexEntry) => (e.found ? CARD_RARITIES.indexOf(e.card.rarity) : 0);
  return kept.sort((a, b) => {
    // les cases pas encore trouvées à la fin
    if (a.found !== b.found) return a.found ? -1 : 1;
    if (a.found && b.found) {
      const diff =
        sort === "alpha"
          ? a.card.name.localeCompare(b.card.name, "fr", { sensitivity: "base" })
          : sort === "rarete"
            ? rank(b) - rank(a)
            : rank(a) - rank(b);
      if (diff) return diff;
    }
    return byNumber(a, b);
  });
}

/** Adresse du Potodex d'un set, avec la recherche, le tri (hors défaut) et la page. */
export function potodexHref(set: string, opts: { q?: string; sort?: PotodexSort; page?: number }) {
  const params = new URLSearchParams({ set });
  if (opts.q?.trim()) params.set("q", opts.q.trim());
  if (opts.sort && opts.sort !== "numero") params.set("tri", opts.sort);
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  return `/potodex?${params.toString()}`;
}
