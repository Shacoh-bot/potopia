import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Billets, Paillettes, PiecesV2 } from "../ui/vfx-argent-or";
import { VISUAL_EFFECTS } from "../ui/visual-effects";

// Effets argent / or (06/12) : boucle invisible (chaque élément part au-dessus de la carte et
// sort par le bas avant de recommencer), trajets courbes (balancement non nul), culbute d'un tour entier.
const H = 1.4;
const EFFETS = { paillettes: Paillettes, billets: Billets, piecesv2: PiecesV2 };
const num = (html: string, prop: string) =>
  [...html.matchAll(new RegExp(`${prop}:(-?[0-9.]+)`, "g"))].map((m) => Number(m[1]));

describe("effets argent / or", () => {
  for (const [cle, Effet] of Object.entries(EFFETS)) {
    it(`${cle} : case d'effet du catalogue, boucle hors champ, trajet courbe`, () => {
      expect(VISUAL_EFFECTS[cle]).toBeDefined();
      const html = renderToStaticMarkup(<Effet />);
      const tops = num(html, "top");
      const widths = num(html, "width");
      const aspects = num(html, "aspect-ratio");
      const cys = num(html, "--cy");
      const sxs = num(html, "--sx");
      expect(tops.length).toBeGreaterThan(5);
      tops.forEach((top, i) => {
        const hRel = (widths[i] ?? 0) / 100 / (aspects[i] ?? 1);
        const bas = (top / 100) * H + hRel; // bas de l'élément au départ (largeurs de carte)
        const finHaut = (top / 100) * H + ((cys[i] ?? 0) / 100) * hRel; // haut de l'élément à l'arrivée
        expect(bas).toBeLessThan(0);
        expect(finHaut).toBeGreaterThan(H);
        expect(sxs[i]).toBeGreaterThan(0);
      });
    });
  }

  it("aucune 3D réelle (règle des cartes) et bascule à plat d'un tour entier", () => {
    const html = renderToStaticMarkup(<PiecesV2 />) + renderToStaticMarkup(<Billets />);
    expect(html).not.toMatch(/preserve-3d|backface-visibility/);
    expect(html).toContain("tcg-ao-verso");
    const css0 = readFileSync(join(__dirname, "../ui/tcg.css"), "utf8");
    const flip = css0.slice(
      css0.indexOf("@keyframes tcg-ao-flip {"),
      css0.indexOf("@keyframes tcg-ao-flip-jeton"),
    );
    expect(flip).toMatch(/0\.000% \{\s*transform: scaleY\(1\)/);
    expect(flip).toMatch(/100\.000% \{\s*transform: scaleY\(1\)/);
  });

  it("culbute d'un tour entier, sans aller-retour de bruit", () => {
    const css = readFileSync(join(__dirname, "../ui/tcg.css"), "utf8");
    const k = css.slice(
      css.indexOf("@keyframes tcg-ao-culbute"),
      css.indexOf("@keyframes tcg-ao-culbute") + 200,
    );
    expect(k).toMatch(/0deg[\s\S]*360deg/);
    const src = readFileSync(join(__dirname, "../ui/vfx-argent-or.tsx"), "utf8");
    expect(src).not.toMatch(/baseFrequency/);
  });
});
