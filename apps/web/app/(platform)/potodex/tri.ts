import { CARD_RARITIES, type PotodexEntry } from "@app/tcg";
import { paginate } from "../admin/potodex/paginate";
import { MEMBER_POTODEX_PAGE_SIZE, type PotodexSort } from "./tri-options";

/**
 * Recherche et tri du Potodex membre (demande du 19/12). Le tri par défaut est l'ordre du set
 * (numéro, la normale avant l'Alt Art). Une case pas encore trouvée ne révèle ni nom, ni rareté,
 * ni texte : la recherche ne la trouve jamais, et les tris par rareté ou par nom la rangent à la
 * fin, dans l'ordre des numéros.
 */
export {
  MEMBER_POTODEX_PAGE_SIZE,
  parseSort,
  POTODEX_SORT_COOKIE,
  POTODEX_SORT_LABELS,
  POTODEX_SORTS,
  type PotodexSort,
  potodexHref,
} from "./tri-options";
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

/**
 * Page `pageParam` du Potodex membre : la recherche et le tri d'abord (`searchAndSortDex`, sur les
 * cases du set choisi), puis la découpe en pages de `MEMBER_POTODEX_PAGE_SIZE` cases ; une page
 * invalide ou hors limites tombe sur la première ou la dernière. `list` : toutes les cases retenues.
 */
export function pageOfDex(
  entries: readonly PotodexEntry[],
  query: string,
  sort: PotodexSort,
  pageParam: string | undefined,
) {
  const list = searchAndSortDex(entries, query, sort);
  return { list, ...paginate(list, pageParam, MEMBER_POTODEX_PAGE_SIZE) };
}
