// Mesure des répétitions d'un paquet de membre à l'autre (test boosters-repetitions, ajout 6).
import { type CardLayout, type CardRarityId, drawMemberPack, MEMBER_SLOTS } from "../src";

export type Entry = { id: string; rarity: CardRarityId; hasNormal: boolean; hasFullArt: boolean };

export const S1: Entry[] = (
  [
    ["common", 23],
    ["uncommon", 10],
    ["rare", 10],
    ["epic", 7],
    ["legendary", 5],
    ["sr", 3],
    ["ssr", 2],
  ] as const
).flatMap(([rarity, n]) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${rarity}-${String(i).padStart(2, "0")}`,
    rarity,
    // Bubu le pervers : SR en full art seule
    hasNormal: !(rarity === "sr" && i === 0),
    hasFullArt: true,
  })),
);

/** Aléa à graine (mulberry32) : la mesure est la même à chaque passage de la CI. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Probabilité exacte de chaque carte à chaque place, poids 1 par carte (collection complète). */
export function expectedFrequencies(pool: readonly Entry[]): Map<string, number>[] {
  return MEMBER_SLOTS.map((weights) => {
    const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
    const p = new Map<string, number>();
    for (const [rarity, w] of Object.entries(weights)) {
      const cards = pool.filter((c) => c.rarity === rarity);
      for (const c of cards) p.set(c.id, (w ?? 0) / total / cards.length);
    }
    return p;
  });
}

/** Ouvre `n` paquets à la suite pour un membre ; répétitions et apparitions par place. */
export function measure(n: number, rnd: () => number) {
  const owned = new Map<string, Set<CardLayout>>();
  const repeats = MEMBER_SLOTS.map(() => 0);
  const seen = MEMBER_SLOTS.map(() => new Map<string, number>());
  let previous: string[] | null = null;
  let sinceSr = 0;
  let sinceSsr = 0;
  for (let k = 0; k < n; k++) {
    const forced = sinceSsr >= 39 ? "ssr" : sinceSr >= 19 ? "sr" : null;
    const pack = drawMemberPack(S1, forced, owned, rnd);
    pack.forEach((c, i) => {
      seen[i]?.set(c.id, (seen[i]?.get(c.id) ?? 0) + 1);
      if (previous?.[i] === c.id) repeats[i] = (repeats[i] ?? 0) + 1;
      owned.set(c.id, (owned.get(c.id) ?? new Set()).add(c.version));
    });
    sinceSr = pack.some((c) => c.rarity === "sr") ? 0 : sinceSr + 1;
    sinceSsr = pack.some((c) => c.rarity === "sr" || c.rarity === "ssr") ? 0 : sinceSsr + 1;
    previous = pack.map((c) => c.id);
  }
  return { n, repeats, seen };
}
