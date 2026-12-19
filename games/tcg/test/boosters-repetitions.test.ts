import { describe, expect, it } from "vitest";
import { expectedFrequencies, measure, S1, seeded } from "./repetitions";

/*
 * Répétitions d'un paquet de membre à l'autre (ajout 6 du 19/12 : « même 1re carte sur 2 boosters
 * d'affilée »). 10 000 paquets tirés à la suite pour UN membre, sa collection mise à jour après
 * chaque paquet (comme `openPack`), au set S1 des réglages du 13/12 (23 C / 10 PC / 10 R / 7 É /
 * 5 L / 3 SR / 2 SSR, dont une SR en full art seule). Mesure, par place : la part des paquets dont
 * la carte est la même qu'au paquet précédent, et la fréquence de chaque carte, comparées au calcul
 * exact des réglages (aucune mémoire d'un paquet à l'autre : répétition = Σ p(carte)²).
 */

describe("tirage des membres : répétitions d'un paquet à l'autre", () => {
  const N = 10_000;
  const expected = expectedFrequencies(S1);
  const { repeats, seen } = measure(N, seeded(20261219));

  it("chaque place se répète au taux du hasard (Σ p²), la carte 1 comme les autres", () => {
    expected.forEach((p, i) => {
      const theory = [...p.values()].reduce((a, x) => a + x * x, 0);
      const rate = (repeats[i] ?? 0) / (N - 1);
      // 5 écarts-types d'une proportion sur 9 999 paires
      const tol = 5 * Math.sqrt((theory * (1 - theory)) / (N - 1));
      expect(Math.abs(rate - theory), `carte ${i + 1} : ${rate} vs ${theory}`).toBeLessThan(tol);
    });
    // carte 1 = cartes 2 et 3 (mêmes réglages) : aucune place à part
    const r = repeats.slice(0, 3).map((x) => x / (N - 1));
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.012);
  });

  it("chaque carte sort à sa fréquence des réglages du 13/12, à chaque place", () => {
    expected.forEach((p, i) => {
      for (const [id, q] of p) {
        const f = (seen[i]?.get(id) ?? 0) / N;
        // SR/SSR : la garantie (SR au 20e paquet, SSR au 40e) les force en carte 5, au-dessus du
        // taux nominal (≈ +1 point par SR mesuré) ; « jamais eue ×2 » ne joue qu'au début
        const tol = 5 * Math.sqrt((q * (1 - q)) / N) + (id.startsWith("s") ? 0.015 : 0);
        expect(Math.abs(f - q), `carte ${i + 1}, ${id} : ${f} vs ${q}`).toBeLessThan(tol);
      }
      for (const id of seen[i]?.keys() ?? []) expect(p.has(id) || id.startsWith("s")).toBe(true);
    });
  });
});
