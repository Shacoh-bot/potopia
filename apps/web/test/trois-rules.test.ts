import { Rules } from "@app/trois/ui";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const html = (variant: "panel" | "fold") =>
  renderToStaticMarkup(createElement(Rules, { variant })).replaceAll("&#x27;", "'");

describe("encart Règles de TROIS", () => {
  it("affiche la règle des lettres, les essais, les couleurs et les 3 mots", () => {
    const panel = html("panel");
    expect(panel).toContain("RÈGLES");
    expect(panel).toContain("Chaque lettre n'apparaît qu'une seule fois dans un mot, jamais deux.");
    expect(panel).toContain("6 essais");
    expect(panel).toContain("3 mots du jour");
    for (const c of ["bg-good", "bg-near", "bg-miss"]) expect(panel).toContain(c);
  });

  it("se replie sur petit écran, avec la règle des lettres dedans", () => {
    const fold = html("fold");
    expect(fold).toMatch(/^<details/);
    expect(fold).toContain("Chaque lettre n'apparaît qu'une seule fois dans un mot, jamais deux.");
  });
});
