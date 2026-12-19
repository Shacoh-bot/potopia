import { describe, expect, it } from "vitest";
import {
  type CardLayout,
  type CardRarityId,
  drawMemberPack,
  MEMBER_SLOTS,
  memberForced,
} from "../src/index";

/*
 * Ajout 6 (19/12) : « la même 1re carte sur 2 boosters d'affilée ». 10 000 paquets ouverts à la
 * suite par un même membre, avec sa collection et ses garanties qui évoluent comme en vrai : par
 * place, répétition avec le paquet précédent et fréquence de chaque carte, comparées à ce que
 * donnent les réglages du 13/12 (`MEMBER_SLOTS`, cartes tirées à poids égaux dans leur rareté).
 * Set fictif de la taille du Set de base (64 cartes ; 23 C et 12 PC comme en prod, le reste
 * supposé). Tirage pur, sans base.
 */

const SET: Record<CardRarityId, number> = {
  common: 23,
  uncommon: 12,
  rare: 12,
  epic: 8,
  legendary: 5,
  sr: 3,
  ssr: 1,
};
const pool = Object.entries(SET).flatMap(([rarity, n]) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${rarity}-${i}`,
    rarity: rarity as CardRarityId,
    hasNormal: true,
    hasFullArt: true,
  })),
);

/** Aléa reproductible (mulberry32) : le test donne toujours les mêmes chiffres. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Chance attendue que la place tire la même carte que la fois d'avant : Σ (part de la carte)². */
function expectedRepeat(slot: number): number {
  const weights = MEMBER_SLOTS[slot] ?? {};
  const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
  return Object.entries(weights).reduce((sum, [r, w]) => {
    const n = SET[r as CardRarityId];
    return sum + ((w ?? 0) / total) ** 2 / n;
  }, 0);
}

function simulate(packs: number, rnd: () => number) {
  const owned = new Map<string, Set<CardLayout>>();
  const repeats = [0, 0, 0, 0, 0];
  const freq = MEMBER_SLOTS.map(() => new Map<string, number>());
  let previous: string[] | null = null;
  let sinceSr = 0;
  let sinceSsr = 0;
  for (let p = 0; p < packs; p++) {
    const drawn = drawMemberPack(pool, memberForced(sinceSr, sinceSsr), owned, rnd);
    drawn.forEach((c, i) => {
      if (previous?.[i] === c.id) repeats[i] = (repeats[i] ?? 0) + 1;
      freq[i]?.set(c.id, (freq[i]?.get(c.id) ?? 0) + 1);
      owned.set(c.id, (owned.get(c.id) ?? new Set()).add(c.version));
    });
    sinceSr = drawn.some((c) => c.rarity === "sr") ? 0 : sinceSr + 1;
    sinceSsr = drawn.some((c) => c.rarity === "ssr") ? 0 : sinceSsr + 1;
    previous = drawn.map((c) => c.id);
  }
  return { repeats: repeats.map((r) => r / (packs - 1)), freq };
}

describe("tirage des membres : répétitions d'un paquet à l'autre (ajout 6)", () => {
  const N = 10_000;
  const { repeats, freq } = simulate(N, seeded(19_12));

  it("chaque place répète la carte du paquet précédent au taux attendu (carte 1 : ~2 %)", () => {
    repeats.forEach((observed, slot) => {
      const expected = expectedRepeat(slot);
      const sigma = Math.sqrt((expected * (1 - expected)) / N);
      console.log(
        `carte ${slot + 1} : répétée ${(observed * 100).toFixed(2)} % (attendu ${(expected * 100).toFixed(2)} %)`,
      );
      // la garantie SR/SSR de la carte 5 et le poids ×2 des SR/SSR jamais eues s'en écartent peu
      expect(Math.abs(observed - expected)).toBeLessThan(5 * sigma + 0.005);
    });
    // carte 1 : jamais près de 3 paquets sur 8 (37 %)
    expect(repeats[0]).toBeLessThan(0.03);
  });

  it("fréquence de chaque carte, places 1 à 4 : part de sa rareté ÷ cartes de la rareté", () => {
    for (let slot = 0; slot < 4; slot++) {
      const weights = MEMBER_SLOTS[slot] ?? {};
      const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
      let worst = 0;
      for (const card of pool) {
        const expected = (weights[card.rarity] ?? 0) / total / SET[card.rarity];
        const observed = (freq[slot]?.get(card.id) ?? 0) / N;
        worst = Math.max(worst, Math.abs(observed - expected));
        const sigma = Math.sqrt((expected * (1 - expected)) / N);
        expect(Math.abs(observed - expected)).toBeLessThan(5 * sigma + 0.001);
      }
      console.log(
        `carte ${slot + 1} : plus grand écart de fréquence ${(worst * 100).toFixed(2)} pt`,
      );
    }
  });

  it("aucune carte ne domine une place (carte 4, carte 5)", () => {
    for (const slot of [3, 4]) {
      const top = Math.max(...(freq[slot]?.values() ?? [0])) / N;
      console.log(`carte ${slot + 1} : carte la plus fréquente ${(top * 100).toFixed(2)} %`);
      expect(top).toBeLessThan(0.12);
    }
  });
});
