import type { Card, PotodexEntry } from "@app/tcg";
import { describe, expect, it } from "vitest";
import { parseSort, potodexHref, searchAndSortDex } from "@/app/(platform)/potodex/tri";

const card = (number: number, name: string, rarity: Card["rarity"], extra: Partial<Card> = {}) =>
  ({
    id: `c${number}`,
    number,
    name,
    rarity,
    type: "Héros",
    family: null,
    effectText: "",
    ...extra,
  }) as Card;
const found = (c: Card, altArt = false): PotodexEntry => ({
  number: c.number ?? 0,
  version: altArt ? "fullart" : "normal",
  altArt,
  found: true,
  count: 1,
  card: c,
});
const hidden = (number: number): PotodexEntry => ({
  number,
  version: "normal",
  altArt: false,
  found: false,
});

const DEX: PotodexEntry[] = [
  found(card(1, "Zébulon", "common", { effectText: "Pioche une carte." })),
  hidden(2),
  found(card(3, "Ávalanche", "ssr", { type: "Monstre" })),
  found(card(3, "Ávalanche", "ssr", { type: "Monstre" }), true),
  found(card(4, "Bulle", "rare")),
  hidden(5),
];
const order = (list: PotodexEntry[]) => list.map((e) => `${e.number}${e.altArt ? "AA" : ""}`);

describe("Potodex membre : recherche et tri", () => {
  it("par défaut : ordre du set, cases noires comprises", () => {
    expect(order(searchAndSortDex(DEX, "", "numero"))).toEqual(["1", "2", "3", "3AA", "4", "5"]);
  });

  it("rareté SSR → commune, et l'inverse ; cases noires à la fin dans l'ordre des numéros", () => {
    expect(order(searchAndSortDex(DEX, "", "rarete"))).toEqual(["3", "3AA", "4", "1", "2", "5"]);
    expect(order(searchAndSortDex(DEX, "", "rarete-inverse"))).toEqual([
      "1",
      "4",
      "3",
      "3AA",
      "2",
      "5",
    ]);
  });

  it("ordre alphabétique sans tenir compte des accents ni de la casse", () => {
    expect(order(searchAndSortDex(DEX, "", "alpha"))).toEqual(["3", "3AA", "4", "1", "2", "5"]);
  });

  it("recherche sans accents sur le nom, le type et l'effet ; jamais sur une case noire", () => {
    expect(order(searchAndSortDex(DEX, "avalan", "numero"))).toEqual(["3", "3AA"]);
    expect(order(searchAndSortDex(DEX, "monstre", "numero"))).toEqual(["3", "3AA"]);
    expect(order(searchAndSortDex(DEX, "PIOCHE carte", "numero"))).toEqual(["1"]);
    expect(searchAndSortDex(DEX, "introuvable", "numero")).toEqual([]);
    expect(searchAndSortDex(DEX, "héros", "numero").every((e) => e.found)).toBe(true);
  });

  it("tri : adresse, sinon cookie de la visite, sinon numéro ; valeur inconnue ignorée", () => {
    expect(parseSort("alpha", "rarete")).toBe("alpha");
    expect(parseSort(undefined, "rarete")).toBe("rarete");
    expect(parseSort("n'importe", undefined)).toBe("numero");
  });

  it("adresse : garde la recherche et le tri, le numéro reste implicite", () => {
    expect(potodexHref("S1", { q: " bulle ", sort: "alpha", page: 2 })).toBe(
      "/potodex?set=S1&q=bulle&tri=alpha&page=2",
    );
    expect(potodexHref("S1", { sort: "numero", page: 1 })).toBe("/potodex?set=S1");
  });
});
