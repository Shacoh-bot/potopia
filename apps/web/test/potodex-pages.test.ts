import type { Card, PotodexEntry } from "@app/tcg";
import { describe, expect, it } from "vitest";
import { MEMBER_POTODEX_PAGE_SIZE, pageOfDex, potodexHref } from "@/app/(platform)/potodex/tri";

// 40 cases trouvées : « Dragon 1 »… pour les numéros pairs, « Fée 1 »… pour les impairs.
const DEX: PotodexEntry[] = Array.from({ length: 40 }, (_, i) => {
  const number = i + 1;
  const name = number % 2 === 0 ? `Dragon ${number}` : `Fée ${number}`;
  return {
    number,
    version: "normal",
    altArt: false,
    found: true,
    count: 1,
    card: {
      id: `c${number}`,
      number,
      name,
      rarity: "common",
      type: "Héros",
      effectText: "",
    } as Card,
  };
});
const numbers = (list: PotodexEntry[]) => list.map((e) => e.number);

describe("Potodex membre : pages de 16", () => {
  it("affiche 16 cases par page, la dernière page partielle", () => {
    expect(MEMBER_POTODEX_PAGE_SIZE).toBe(16);
    const first = pageOfDex(DEX, "", "numero", undefined);
    expect(first).toMatchObject({ page: 1, pageCount: 3 });
    expect(numbers(first.shown)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(numbers(pageOfDex(DEX, "", "numero", "2").shown)).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 17),
    );
    const last = pageOfDex(DEX, "", "numero", "3");
    expect(numbers(last.shown)).toEqual([33, 34, 35, 36, 37, 38, 39, 40]);
    expect(pageOfDex(DEX, "", "numero", "99").page).toBe(3);
  });

  it("cherche et trie avant de découper en pages", () => {
    const dragons = pageOfDex(DEX, "dragon", "numero", undefined);
    expect(dragons.list).toHaveLength(20);
    expect(dragons).toMatchObject({ page: 1, pageCount: 2 });
    expect(numbers(dragons.shown)).toEqual(Array.from({ length: 16 }, (_, i) => (i + 1) * 2));
    expect(numbers(pageOfDex(DEX, "dragon", "numero", "2").shown)).toEqual([34, 36, 38, 40]);
    // tri alphabétique sur tout le set (« Dragon 10 », « Dragon 12 »… « Dragon 8 », puis les Fées) :
    // la page 2 commence par les 4 derniers dragons
    const alpha = pageOfDex(DEX, "", "alpha", "2");
    expect(alpha.shown.slice(0, 6).map((e) => (e.found ? e.card.name : ""))).toEqual([
      "Dragon 4",
      "Dragon 40",
      "Dragon 6",
      "Dragon 8",
      "Fée 1",
      "Fée 11",
    ]);
  });

  it("une recherche ou un tri nouveau ramène à la page 1 (pas de ?page= dans l'adresse)", () => {
    expect(potodexHref("S1", { q: "dragon", sort: "alpha" })).toBe(
      "/potodex?set=S1&q=dragon&tri=alpha",
    );
    expect(potodexHref("S1", { q: "dragon", page: 2 })).toBe("/potodex?set=S1&q=dragon&page=2");
  });
});
