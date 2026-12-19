import { describe, expect, it } from "vitest";
import {
  type CardLayout,
  type CardRarityId,
  DISENCHANT_VALUES,
  drawMemberPack,
  FULL_ART_DISENCHANT_FACTOR,
  MEMBER_ANTI_REPEAT,
  MEMBER_FULL_ART,
  MEMBER_SLOTS,
  memberCardWeight,
  memberForced,
} from "../src/index";

/*
 * Anti-répétition des membres (19/12, proposition « Les deux » du simulateur de réglages) : jamais
 * deux fois la même carte dans un paquet, carte déjà possédée ×0,5, carte des 2 derniers paquets
 * ×0,25. 10 000 paquets ouverts à la suite par un même membre, collection, derniers paquets et
 * garanties qui évoluent comme en vrai. Set de la forme du Set de base en prod le 19/12 (19 C /
 * 16 PC / 12 R / 7 É / 5 L / 3 SR / 2 SSR = 64). Tirage pur, sans base (le chemin de la prod est
 * mesuré par member-draw-prod-path.test.ts).
 */

const SET: Record<CardRarityId, number> = {
  common: 19,
  uncommon: 16,
  rare: 12,
  epic: 7,
  legendary: 5,
  sr: 3,
  ssr: 2,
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

function simulate(packs: number, rnd: () => number) {
  const owned = new Map<string, Set<CardLayout>>();
  const freq = MEMBER_SLOTS.map(() => new Map<string, number>());
  const rarity = MEMBER_SLOTS.map(() => new Map<string, number>());
  const last: string[][] = [];
  let dupPacks = 0;
  let prevAny = 0;
  let fullArtPacks = 0;
  let sinceSr = 0;
  let sinceSsr = 0;
  for (let p = 0; p < packs; p++) {
    const recent = new Set(last.slice(-MEMBER_ANTI_REPEAT.recentPacks).flat());
    const drawn = drawMemberPack(pool, memberForced(sinceSr, sinceSsr), owned, rnd, recent);
    const ids = drawn.map((c) => c.id);
    if (new Set(ids).size < ids.length) dupPacks += 1;
    if (drawn.some((c) => c.version === "fullart")) fullArtPacks += 1;
    const previous = last.at(-1);
    if (previous && ids.some((id) => previous.includes(id))) prevAny += 1;
    drawn.forEach((c, i) => {
      freq[i]?.set(c.id, (freq[i]?.get(c.id) ?? 0) + 1);
      rarity[i]?.set(c.rarity, (rarity[i]?.get(c.rarity) ?? 0) + 1);
      owned.set(c.id, (owned.get(c.id) ?? new Set()).add(c.version));
    });
    sinceSr = drawn.some((c) => c.rarity === "sr") ? 0 : sinceSr + 1;
    sinceSsr = drawn.some((c) => c.rarity === "ssr") ? 0 : sinceSsr + 1;
    last.push(ids);
  }
  return {
    freq,
    rarity,
    dupPacks,
    prevAny: prevAny / (packs - 1),
    fullArtPacks: fullArtPacks / packs,
  };
}

/** Valeur moyenne d'un paquet entièrement désenchanté (raretés et full art de base, sans garantie). */
function packValue(
  slots: readonly Partial<Record<CardRarityId, number>>[],
  values: typeof DISENCHANT_VALUES,
) {
  return slots.reduce((sum, weights, i) => {
    const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
    const fa = MEMBER_FULL_ART.slots[i] ?? 0;
    const slot = Object.entries(weights).reduce(
      (s, [r, w]) => s + ((w ?? 0) / total) * values[r as CardRarityId],
      0,
    );
    return sum + slot * (1 + fa * (FULL_ART_DISENCHANT_FACTOR - 1));
  }, 0);
}

describe("tirage des membres : anti-répétition et cartes 4-5 du 19/12", () => {
  const N = 10_000;
  const { freq, rarity, dupPacks, prevAny, fullArtPacks } = simulate(N, seeded(19_12));
  it("full art : 5 % par carte, 10 % sur la 5e (choix du 19/12) → ≈ 26-27 % des paquets en ont une", () => {
    expect(MEMBER_FULL_ART.slots).toEqual([0.05, 0.05, 0.05, 0.05, 0.1]);
    // membre qui n'a encore aucune SR/SSR : 1 − 0,95⁴ × 0,9 ≈ 26,7 %
    const rnd = seeded(1912);
    let fresh = 0;
    for (let p = 0; p < N; p++) {
      const drawn = drawMemberPack(pool, null, new Map(), rnd);
      if (drawn.some((c) => c.version === "fullart")) fresh += 1;
    }
    expect(fresh / N).toBeGreaterThan(0.25);
    expect(fresh / N).toBeLessThan(0.285);
    // gros collectionneur (10 000 paquets) : un peu plus, car une SR/SSR dont il a la normale
    // sort en full art une fois sur deux (`ownedHigh`)
    expect(fullArtPacks).toBeGreaterThan(fresh / N);
    expect(fullArtPacks).toBeLessThan(0.34);
  });

  it("poids d'une carte : déjà eue ×0,5, SR/SSR jamais eue ×2, récente ×0,25 en plus", () => {
    const none = new Map<string, unknown>();
    const have = new Map([["c", new Set(["normal"])]]);
    const recent = new Set(["c"]);
    expect(memberCardWeight({ id: "c", rarity: "common" }, none, new Set())).toBe(1);
    expect(memberCardWeight({ id: "c", rarity: "common" }, have, new Set())).toBe(0.5);
    expect(memberCardWeight({ id: "c", rarity: "sr" }, none, new Set())).toBe(2);
    expect(memberCardWeight({ id: "c", rarity: "ssr" }, have, new Set())).toBe(0.5);
    expect(memberCardWeight({ id: "c", rarity: "sr" }, none, recent)).toBe(0.5);
    expect(memberCardWeight({ id: "c", rarity: "common" }, have, recent)).toBe(0.125);
  });

  it("jamais deux fois la même carte dans un paquet", () => {
    expect(dupPacks).toBe(0);
    // rareté épuisée dans le paquet : la carte vient de la rareté voisine, pas un doublon
    const tiny = pool.filter((c) => c.rarity !== "ssr" || c.id === "ssr-0");
    const always = () => 0.999_999;
    for (let k = 0; k < 50; k++) {
      const ids = drawMemberPack(tiny, "ssr", new Map(), always).map((c) => c.id);
      expect(new Set(ids).size).toBe(5);
    }
    // set de moins de 5 cartes : doublons permis, jamais d'erreur
    expect(drawMemberPack(pool.slice(0, 2), null, new Map())).toHaveLength(5);
  });

  it("≈ 14 % des paquets reprennent une carte du paquet d'avant", () => {
    console.log(
      `paquets qui reprennent une carte du paquet d'avant : ${(prevAny * 100).toFixed(1)} %`,
    );
    expect(prevAny).toBeGreaterThan(0.1);
    expect(prevAny).toBeLessThan(0.18);
  });

  it("carte 4 : É 18 / L 5,5 / SR 1,2 / SSR 0,3 / R le reste ; carte 5 : R 40 / É 40 / L 15 (avant garanties)", () => {
    for (const slot of [3, 4]) {
      const weights = MEMBER_SLOTS[slot] ?? {};
      for (const [r, w] of Object.entries(weights)) {
        const q = (w ?? 0) / 100;
        const f = (rarity[slot]?.get(r) ?? 0) / N;
        console.log(`carte ${slot + 1}, ${r} : ${(f * 100).toFixed(2)} % (réglé ${w} %)`);
        // carte 5 : la garantie SR (20e paquet) et SSR (40e) ajoute ≈ 2,5 pt de SR/SSR
        const tol = 5 * Math.sqrt((q * (1 - q)) / N) + (slot === 4 ? 0.03 : 0.002);
        expect(Math.abs(f - q), `carte ${slot + 1}, ${r}`).toBeLessThan(tol);
      }
    }
  });

  it("fréquence de chaque carte, places 1 à 4 : part de sa rareté ÷ cartes de la rareté", () => {
    for (let slot = 0; slot < 4; slot++) {
      const weights = MEMBER_SLOTS[slot] ?? {};
      const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
      for (const card of pool) {
        const expected = (weights[card.rarity] ?? 0) / total / SET[card.rarity];
        const observed = (freq[slot]?.get(card.id) ?? 0) / N;
        const sigma = Math.sqrt((expected * (1 - expected)) / N);
        expect(Math.abs(observed - expected), `carte ${slot + 1}, ${card.id}`).toBeLessThan(
          5 * sigma + 0.002,
        );
      }
    }
  });

  it("désenchantement : valeur moyenne d'un paquet gardée à ±10 % malgré les cartes 4-5 revues", () => {
    const before13 = [
      ...MEMBER_SLOTS.slice(0, 3),
      { rare: 51.2, epic: 35, legendary: 12, sr: 1.5, ssr: 0.3 },
      { epic: 72.5, legendary: 22, sr: 4, ssr: 1.5 },
    ];
    const oldValues = {
      common: 15,
      uncommon: 30,
      rare: 75,
      epic: 180,
      legendary: 450,
      sr: 1125,
      ssr: 3000,
    };
    const before = packValue(before13, oldValues);
    const unchanged = packValue(MEMBER_SLOTS, oldValues);
    const after = packValue(MEMBER_SLOTS, DISENCHANT_VALUES);
    console.log(
      `paquet désenchanté : ${before.toFixed(0)} avant, ${unchanged.toFixed(0)} sans ajustement, ${after.toFixed(0)} après`,
    );
    expect(Math.abs(unchanged / before - 1)).toBeGreaterThan(0.1);
    expect(Math.abs(after / before - 1)).toBeLessThan(0.1);
  });
});
