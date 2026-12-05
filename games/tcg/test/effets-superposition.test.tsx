import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ART_TRANSFORMEE, SCENE_ART, stackImageEffects } from "../ui/effect-layering";
import { GameCard } from "../ui/GameCard";
import { CARTES_TEST, carte } from "./rendu/cartes";

/**
 * « Les effets doivent se superposer, pas s'effacer » (05/12) : « Nuages de nuit » cachait
 * « Faisceaux de lumière » et inversement. Chaque effet qui redessine l'illustration en posait une
 * copie opaque sur l'effet du dessous. Maintenant : l'illustration transformée (VHS, or…) en bas,
 * les scènes (nuages, faisceaux…) dessus, sans leur copie, quel que soit l'ordre des coches.
 * Mesure : nombre de copies de l'illustration dans la carte (une de trop = un effet caché).
 */
const ART = "https://art.test/illustration.png";
const RARETE = CARTES_TEST[0]?.card.rarity ?? "common";

function rendu(effets: string[], layout: "normal" | "fullart" = "normal"): string {
  const card = { ...carte(RARETE, []), visualEffectKeys: effets, visualEffectKeysFull: effets };
  return renderToStaticMarkup(<GameCard card={card} imageUrl={ART} layout={layout} />);
}
const copies = (html: string) => html.split(ART).length - 1;
const seul = new Map<string, number>();
const copiesSeul = (k: string) => {
  if (!seul.has(k)) seul.set(k, copies(rendu([k])));
  return seul.get(k) ?? 0;
};

describe("superposition des effets qui redessinent l'illustration", () => {
  it("nuages de nuit + faisceaux de lumière : les deux visibles, dans les deux ordres", () => {
    for (const layout of ["normal", "fullart"] as const) {
      const a = rendu(["nuages", "faisceaux"], layout);
      const b = rendu(["faisceaux", "nuages"], layout);
      expect(copies(a)).toBe(copies(b));
      for (const html of [a, b]) {
        expect(html).toContain('class="tcg-vfx-nuages"');
        expect(html).toContain('class="tcg-vfx-faisceaux"');
      }
      // une seule illustration de fond pour les deux (celle de « nuages »)
      expect(copies(a)).toBe(copies(rendu(["nuages"], layout)));
    }
  });

  it("une scène posée sur n'importe quel effet image n'ajoute aucune copie opaque", () => {
    const vide = copies(rendu([]));
    const image = [...SCENE_ART, ...ART_TRANSFORMEE];
    const caches: string[] = [];
    for (const s of SCENE_ART) {
      for (const x of image) {
        // un effet qui ne dessine rien seul (retiré des cartes, `isRetiredEffect`) ne compte pas
        if (x === s || copiesSeul(x) === vide || copiesSeul(s) === vide) continue;
        // la scène retire sa propre illustration (1 copie) : le reste de ses calques s'ajoute
        const attendu = copiesSeul(x) + copiesSeul(s) - vide - 1;
        if (copies(rendu([x, s])) !== attendu || copies(rendu([s, x])) !== attendu)
          caches.push(`${x} + ${s}`);
      }
    }
    expect(caches).toEqual([]);
  }, 120_000);

  it("ordre de pile : transformée d'abord, scènes ensuite, ordre des coches gardé dans chaque famille", () => {
    expect(stackImageEffects(["nuages", "vhs", "faisceaux", "or"])).toEqual([
      "vhs",
      "or",
      "nuages",
      "faisceaux",
    ]);
  });
});
