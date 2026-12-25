import { describe, expect, it } from "vitest";
import { HI_RES, needsHiRes, spriteUrl } from "../ui/sprites";

/*
 * Choix 1× / 2× des images : la 2× est prise dès que l'image est affichée plus haute, en pixels
 * réels, que la 1× chargée ; jamais pour une image qui n'a pas de 2× (titre, sapin…).
 */
describe("images 1× / 2×", () => {
  it("2× dès que l'affichage dépasse la 1×, pas avant", () => {
    expect(needsHiRes("traineau-1", 318, 318)).toBe(false);
    expect(needsHiRes("traineau-1", 318.5, 318)).toBe(true);
    expect(needsHiRes("obstacle-booster-potomon", 120, 302)).toBe(false);
    expect(needsHiRes("obstacle-booster-potomon", 400, 302)).toBe(true);
  });

  it("pas de 2× pour une image qui n'en a pas (titre, sapin)", () => {
    expect(HI_RES.has("titre")).toBe(false);
    expect(needsHiRes("titre", 3000, 400)).toBe(false);
    expect(needsHiRes("obstacle-sapin", 800, 381)).toBe(false);
  });

  it("fonds : 2× dès que la 1× est agrandie (sources HD livrées)", () => {
    expect(needsHiRes("fond-ciel", 1024, 1024)).toBe(false);
    expect(needsHiRes("fond-ciel", 1400, 1024)).toBe(true);
    expect(needsHiRes("fond-montagnes", 600, 512)).toBe(true);
    expect(needsHiRes("fond-village", 300, 512)).toBe(false);
    expect(needsHiRes("sol-neige", 230, 160)).toBe(true);
  });

  it("adresses : @2x seulement si demandée et disponible", () => {
    expect(spriteUrl("traineau-1")).toBe("/event/noel-2026/traineau-1.webp");
    expect(spriteUrl("traineau-1", true)).toBe("/event/noel-2026/traineau-1@2x.webp");
    expect(spriteUrl("sol-neige", true)).toBe("/event/noel-2026/sol-neige@2x.webp");
    expect(spriteUrl("titre", true)).toBe("/event/noel-2026/titre.webp");
  });
});
