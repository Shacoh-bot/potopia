import { describe, expect, it } from "vitest";
import type { AchievementDef, AchievementProgressView } from "../src/types";
import {
  ALL_CATEGORIES,
  achievementCategories,
  filterAchievements,
  matchesQuery,
  normalizeSearch,
  resultCountLabel,
} from "./filter";
import { achievementRow } from "./progress";

function view(over: Partial<AchievementDef>, unlocked = false): AchievementProgressView {
  return {
    def: {
      id: "x",
      category: "Jeu : DOUZE",
      name: "Nom",
      condition: "Condition.",
      hidden: false,
      proposedCoins: 10,
      tiers: [],
      reviewAtSetEnd: false,
      tracking: "server",
      ...over,
    },
    unlocked: unlocked ? [{ tier: 0, unlockedAt: "2026-12-14T10:00:00.000Z" }] : [],
    value: null,
    memberShare: 0,
  };
}

const rows = [
  view({
    id: "douze-jours",
    name: "Le Douzième Homme",
    condition: "Finir des journées.",
    tiers: [
      { id: "a", name: "Apprenti régulier", threshold: 3, label: "3 journées", proposedCoins: 5 },
      { id: "b", name: "Habitué", threshold: 7, label: "7 journées", proposedCoins: 15 },
    ],
  }),
  view({
    id: "tcg-ssr",
    category: "Boosters",
    name: "Éclat suprême",
    condition: "Obtenir une carte SSR.",
  }),
  view({
    id: "secret",
    category: "Absurde",
    name: "Vrai nom secret",
    condition: "Condition secrète.",
    hidden: true,
    hint: "Regarde sous le tapis.",
    tiers: [{ id: "s", name: "Palier secret", threshold: 1, label: "1", proposedCoins: 5 }],
  }),
  view(
    {
      id: "secret-trouve",
      category: "Absurde",
      name: "Cœur révélé",
      condition: "Condition révélée.",
      hidden: true,
      hint: "Indice.",
    },
    true,
  ),
].map(achievementRow);

const ids = (query: string, category = ALL_CATEGORIES) =>
  filterAchievements(rows, { query, category }).map((r) => r.id);

describe("recherche des hauts-faits", () => {
  it("sans casse ni accents (é, œ), mots dans n'importe quel ordre", () => {
    expect(normalizeSearch("  ÉCLAT   Suprême  ")).toBe("eclat supreme");
    expect(ids("eclat")).toEqual(["tcg-ssr"]);
    expect(ids("DOUZIEME homme")).toEqual(["douze-jours"]);
    expect(ids("homme douzième")).toEqual(["douze-jours"]);
    expect(ids("coeur")).toEqual(["secret-trouve"]);
  });

  it("cherche dans le nom, la condition, la catégorie et le nom des paliers", () => {
    expect(ids("journées")).toEqual(["douze-jours"]);
    expect(ids("boosters")).toEqual(["tcg-ssr"]);
    expect(ids("habitue")).toEqual(["douze-jours"]);
    expect(ids("")).toHaveLength(4);
    expect(ids("introuvable")).toEqual([]);
  });

  it("un caché non débloqué n'est trouvable que par « ??? » ou son indice", () => {
    expect(ids("vrai nom")).toEqual([]);
    expect(ids("secrète")).toEqual([]);
    expect(ids("palier secret")).toEqual([]);
    expect(ids("???")).toEqual(["secret"]);
    expect(ids("tapis")).toEqual(["secret"]);
    // débloqué : son vrai nom et sa condition
    expect(ids("révélé")).toEqual(["secret-trouve"]);
  });

  it("filtre par catégorie, combiné à la recherche", () => {
    expect(achievementCategories(rows)).toEqual(["Jeu : DOUZE", "Boosters", "Absurde"]);
    expect(ids("", "Absurde")).toEqual(["secret", "secret-trouve"]);
    expect(ids("tapis", "Absurde")).toEqual(["secret"]);
    expect(ids("tapis", "Boosters")).toEqual([]);
  });

  it("matchesQuery et libellé du nombre de résultats", () => {
    expect(
      matchesQuery({ name: "A", description: "B", category: "C", tierNames: ["Été"] }, "ete"),
    ).toBe(true);
    expect(resultCountLabel(0)).toBe("Aucun résultat");
    expect(resultCountLabel(1)).toBe("1 résultat");
    expect(resultCountLabel(12)).toBe("12 résultats");
  });
});
