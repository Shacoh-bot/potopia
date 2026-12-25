import { describe, expect, it } from "vitest";
import { HI_RES, needsHiRes, spriteUrl } from "../ui/sprites";

/*
 * Choix 1× / 2× des images : la 2× est prise dès que l'image est affichée plus haute, en pixels
 * réels, que la 1× chargée ; jamais pour une image qui n'a pas de 2× (fonds).
 */
describe("images 1× / 2×", () => {
  it("2× dès que l'affichage dépasse la 1×, pas avant", () => {
    expect(needsHiRes("traineau-1", 318, 318)).toBe(false);
    expect(needsHiRes("traineau-1", 318.5, 318)).toBe(true);
    expect(needsHiRes("obstacle-booster-potomon", 120, 302)).toBe(false);
    expect(needsHiRes("obstacle-booster-potomon", 400, 302)).toBe(true);
  });

  it("pas de 2× pour une image qui n'en a pas (fonds, titre)", () => {
    expect(HI_RES.has("fond-ciel")).toBe(false);
    expect(needsHiRes("fond-ciel", 3000, 1024)).toBe(false);
    expect(needsHiRes("sol-neige", 400, 160)).toBe(false);
  });

  it("adresses : @2x seulement si demandée et disponible", () => {
    expect(spriteUrl("traineau-1")).toBe("/event/noel-2026/traineau-1.webp");
    expect(spriteUrl("traineau-1", true)).toBe("/event/noel-2026/traineau-1@2x.webp");
    expect(spriteUrl("sol-neige", true)).toBe("/event/noel-2026/sol-neige.webp");
  });
});
