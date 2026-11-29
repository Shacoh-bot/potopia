import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { canReverseEffect, effectPlace } from "../ui/effect-places";
import type { CardData } from "../ui/cards";
import { nextStarCell, VisualEffectLayer } from "../ui/visual-effects";

const CARD: CardData = {
  title: "Essai",
  tag: "Essai",
  effect: "Texte",
  flavor: null,
  imageUrl: null,
  rarity: "common",
  cost: 1,
  power: 1,
};

/** Positions (left, top en %) des étoiles du rendu. */
function stars(html: string): { left: number; top: number }[] {
  return [...html.matchAll(/class="tcg-vfx-etoile" style="left:([\d.]+)%;top:([\d.]+)%/g)].map(
    (m) => ({ left: Number(m[1]), top: Number(m[2]) }),
  );
}

describe("étoiles qui scintillent (refaites le 29/11)", () => {
  it("12 étoiles réparties sur toute la zone, même rendu serveur et client", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="etoiles" card={CARD} />);
    const placed = stars(html);
    expect(placed).toHaveLength(12);
    // Haut, milieu et bas ; gauche et droite : pas seulement les coins du haut.
    expect(placed.some((s) => s.top < 33)).toBe(true);
    expect(placed.some((s) => s.top > 33 && s.top < 66)).toBe(true);
    expect(placed.some((s) => s.top > 66)).toBe(true);
    expect(placed.some((s) => s.left < 40)).toBe(true);
    expect(placed.some((s) => s.left > 60)).toBe(true);
    expect(renderToStaticMarkup(<VisualEffectLayer effectKey="etoiles" card={CARD} />)).toBe(html);
  });

  it("une étoile renaît ailleurs : dans une case libre, jamais la sienne", () => {
    const taken = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    for (const r of [0, 0.3, 0.6, 0.999]) {
      const cell = nextStarCell(taken, () => r);
      expect(taken).not.toContain(cell);
      expect(cell).toBeGreaterThanOrEqual(12);
      expect(cell).toBeLessThan(30);
    }
    // Toutes les cases libres sont possibles : les étoiles passent partout.
    const seen = new Set(Array.from({ length: 18 }, (_, k) => nextStarCell(taken, () => k / 18)));
    expect(seen.size).toBe(18);
  });

  it("normale : l'image seule ; Reverse : toute la carte", () => {
    expect(effectPlace("etoiles")).toBe("art");
    expect(canReverseEffect("etoiles")).toBe(true);
    expect(effectPlace("etoiles", { reverse: true })).toBe("card");
  });
});
