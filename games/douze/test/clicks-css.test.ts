import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * « Douze clics » (22/12) : enfoncé, le bouton flottant doit rester centré sur sa position. Avant,
 * `.douze-big-button:active { translate: 0 4px }` écrasait le `translate: -50% -50%` du bouton
 * flottant : il sautait d'une demi-largeur sous le pointeur et la plupart des clics étaient perdus.
 */
const css = readFileSync(new URL("../ui/douze.css", import.meta.url), "utf8");

function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `règle ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("}", start));
}

describe("Douze clics : bouton flottant", () => {
  it("enfoncé, il garde son centrage (-50 % -50 %)", () => {
    expect(rule(".douze-floating:active")).toMatch(/translate:\s*-50%\s+calc\(-50%/);
  });
  it("vient après la règle générique du gros bouton, pour la remplacer", () => {
    expect(css.indexOf(".douze-floating:active {")).toBeGreaterThan(
      css.indexOf(".douze-big-button:active {"),
    );
  });
  it("pas de zoom au double tap sur mobile", () => {
    expect(rule(".douze-floating")).toMatch(/touch-action:\s*manipulation/);
  });
});
