import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GameCard } from "../ui/GameCard";
import { CARTES_TEST } from "./rendu/cartes";

/**
 * Traits lumineux + parallaxe (bug du 29/11, carte « 12 » en full art : mirage, parallaxe,
 * particules, aurore, cosmos, halo). Cosmos redessinait l'illustration, fixe, AU-DESSUS de la
 * parallaxe : l'image visible ne bougeait pas, les traits (qui suivent la parallaxe) glissaient
 * seuls. Désormais tout le groupe de l'illustration glisse avec les traits, au même mouvement.
 */
const base = CARTES_TEST.find((t) => t.card.rarity === "sr")?.card;
if (!base) throw new Error("carte SR de test absente");
const EFFETS = ["mirage", "parallaxe", "particules", "aurore", "cosmos", "halo"];
const TRAITS = [
  { x: 53, y: 31.3, x2: 52.9, y2: 40, kind: "line" as const, size: 4, color: "#ffff80", speed: 1 },
];

/** Classes des ancêtres de chaque élément `data-effect="…"`. */
function ancestors(html: string): Map<string, string[][]> {
  const VOID = new Set(["img", "br", "input", "hr", "meta", "link", "source", "stop", "path"]);
  const stack: string[] = [];
  const found = new Map<string, string[][]>();
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, close, tag = "", attrs = "", selfClose] = m;
    if (close) {
      stack.pop();
      continue;
    }
    const cls = /class="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const key =
      /data-effect="([^"]*)"/.exec(attrs)?.[1] ?? (/\btcg-lines\b/.test(cls) ? "traits" : null);
    if (key) found.set(key, [...(found.get(key) ?? []), [...stack]]);
    if (!selfClose && !VOID.has(tag.toLowerCase())) stack.push(cls);
  }
  return found;
}
const inPlx = (classes: string[]) => classes.some((c) => /\btcg-vfx-plx-back\b/.test(c));

describe("traits lumineux + parallaxe avec d'autres effets d'illustration", () => {
  for (const layout of ["fullart", "normal"] as const) {
    it(`${layout} : cosmos et mirage glissent avec la parallaxe, comme les traits`, () => {
      const card = {
        ...base,
        hasFullArt: true,
        glowPoints: TRAITS,
        glowPointsFull: TRAITS,
        visualEffectKeys: EFFETS,
        visualEffectKeysFull: EFFETS,
      };
      const html = renderToStaticMarkup(<GameCard card={card} imageUrl="data:," layout={layout} />);
      const found = ancestors(html);
      // Calques qui glissent : le groupe de l'illustration, celui de l'effet parallaxe (neutralisé
      // dedans), et celui des traits (vide côté serveur : GlowPoints attend la taille de l'image).
      expect(html.split('class="tcg-vfx-plx-back"').length - 1).toBe(3);
      expect(html).toContain('<div class="tcg-vfx-plx-back"></div>');
      for (const fx of ["cosmos", "mirage", "parallaxe"])
        expect(found.get(fx)?.every(inPlx), fx).toBe(true);
    });
  }

  it("sans parallaxe : rien ne glisse", () => {
    const card = { ...base, glowPoints: TRAITS, visualEffectKeys: ["cosmos", "mirage"] };
    const html = renderToStaticMarkup(<GameCard card={card} imageUrl="data:," layout="normal" />);
    expect(html).not.toContain("tcg-vfx-plx-back");
  });

  it("le calque de l'effet ne glisse pas une 2e fois dans le groupe qui glisse", () => {
    const css = readFileSync(new URL("../ui/tcg.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.tcg-vfx-plx-back \.tcg-vfx-plx-back \{\s*transform: none;/);
  });
});
