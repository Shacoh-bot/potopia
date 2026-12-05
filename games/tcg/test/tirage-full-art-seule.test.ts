import { describe, expect, it } from "vitest";
import {
  ALT_ART_CHANCE,
  CARD_RARITIES,
  type CardRarityId,
  drawBooster,
  drawTestBooster,
  drawVersion,
  drawWeight,
} from "../src/index";

/*
 * Carte qui n'existe qu'en full art (décision de l'utilisateur du 2026-12-05) : dans sa rareté, elle
 * pèse ALT_ART_CHANCE au lieu de 1. Le poids est CALCULÉ depuis ALT_ART_CHANCE : changer ce
 * pourcentage change aussi le poids. Taux de rareté et garanties inchangés.
 */

/** Générateur pseudo-aléatoire déterministe (même suite pour une même graine). */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const BOTH = { hasNormal: true, hasFullArt: true };
const NORMAL_ONLY = { hasNormal: true, hasFullArt: false };
const FULLART_ONLY = { hasNormal: false, hasFullArt: true };

type Entry = { id: string; rarity: CardRarityId; hasNormal: boolean; hasFullArt: boolean };

/** Part (sur 1) des cartes tirées qui sortent en full art, pour chaque carte, à `altArtChance`. */
function fullArtShare(pool: Entry[], altArtChance: number, packs: number) {
  const rnd = lcg(2026);
  const fullArt = new Map<string, number>(pool.map((c) => [c.id, 0]));
  let drawn = 0;
  for (let i = 0; i < packs; i++) {
    for (const card of drawBooster(pool, { altArtChance }, rnd)) {
      drawn++;
      if (drawVersion(card, rnd, altArtChance) === "fullart") {
        fullArt.set(card.id, (fullArt.get(card.id) ?? 0) + 1);
      }
    }
  }
  return (id: string) => (fullArt.get(id) ?? 0) / drawn;
}

describe("poids d'une carte full art seule", () => {
  it("pèse ALT_ART_CHANCE (calculé, pas écrit en dur) ; les autres cartes pèsent 1", () => {
    expect(drawWeight(FULLART_ONLY)).toBe(ALT_ART_CHANCE);
    expect(drawWeight(BOTH)).toBe(1);
    expect(drawWeight(NORMAL_ONLY)).toBe(1);
    // carte sans versions connues (anciens appels) : poids 1
    expect(drawWeight({})).toBe(1);
  });

  it("suit ALT_ART_CHANCE quand on la change (ex. 0,2)", () => {
    expect(drawWeight(FULLART_ONLY, 0.2)).toBe(0.2);
    expect(drawWeight(BOTH, 0.2)).toBe(1);
    expect(drawVersion(BOTH, () => 0.15, 0.2)).toBe("fullart");
    expect(drawVersion(BOTH, () => 0.15)).toBe(ALT_ART_CHANCE > 0.15 ? "fullart" : "normal");
  });

  for (const chance of [ALT_ART_CHANCE, 0.2]) {
    it(`simulation à ${chance} : full art d'une carte full art seule ≈ Alt Art d'une carte à deux versions`, () => {
      const pool: Entry[] = [
        { id: "deux", rarity: "common", ...BOTH },
        { id: "fa", rarity: "common", ...FULLART_ONLY },
        { id: "normale", rarity: "common", ...NORMAL_ONLY },
      ];
      const share = fullArtShare(pool, chance, 40_000);
      // poids 1 + chance + 1 : chaque full art sort à chance / (2 + chance) des cartes tirées
      const expected = chance / (2 + chance);
      expect(Math.abs(share("fa") - expected)).toBeLessThan(0.004);
      expect(Math.abs(share("deux") - expected)).toBeLessThan(0.004);
      expect(Math.abs(share("fa") - share("deux"))).toBeLessThan(0.004);
      expect(share("normale")).toBe(0);
    });
  }
});

describe("cas limites", () => {
  const onlyFullArt: Entry[] = CARD_RARITIES.flatMap((rarity) => [
    { id: `${rarity}-1`, rarity, ...FULLART_ONLY },
    { id: `${rarity}-2`, rarity, ...FULLART_ONLY },
  ]);

  it("rareté faite de seules cartes full art : le tirage marche (5 cartes, toutes en full art)", () => {
    const rnd = lcg(7);
    for (let i = 0; i < 2_000; i++) {
      const cards = drawBooster(onlyFullArt, {}, rnd);
      expect(cards).toHaveLength(5);
      for (const c of cards) expect(drawVersion(c, rnd)).toBe("fullart");
    }
    expect(drawTestBooster(onlyFullArt, lcg(3))).toHaveLength(5);
  });

  it("même avec une chance à 0 (poids total nul) : pas de rareté vide, les deux cartes sortent", () => {
    const rnd = lcg(11);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      for (const c of drawBooster(onlyFullArt, { altArtChance: 0 }, rnd)) seen.add(c.id);
    }
    expect(seen.has("common-1") && seen.has("common-2")).toBe(true);
    expect(drawTestBooster(onlyFullArt, lcg(3), 0)).toHaveLength(5);
  });
});

describe("taux de rareté et garanties inchangés", () => {
  // chaque rareté a une carte à deux versions et une carte full art seule
  const withVersions: Entry[] = CARD_RARITIES.flatMap((rarity) => [
    { id: `${rarity}-deux`, rarity, ...BOTH },
    { id: `${rarity}-fa`, rarity, ...FULLART_ONLY },
  ]);
  // même set, versions inconnues : poids 1 partout (tirage d'avant)
  const plain = withVersions.map(({ id, rarity }) => ({ id, rarity }));

  it("mêmes raretés tirées qu'avec des poids égaux, garanties SR / SSR comprises", () => {
    for (const forced of [null, "sr", "ssr"] as const) {
      for (let seed = 1; seed <= 300; seed++) {
        const weighted = drawBooster(withVersions, { forced }, lcg(seed)).map((c) => c.rarity);
        const equal = drawBooster(plain, { forced }, lcg(seed)).map((c) => c.rarity);
        expect(weighted).toEqual(equal);
      }
    }
  });
});
