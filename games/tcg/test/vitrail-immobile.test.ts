import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Effet « Lumière de vitrail » (05/12) : la carte « tremblait » parfois. Le masque du soleil était
 * déplacé par `translate` et l'image éclairée, dedans, par le déplacement inverse : deux animations
 * opposées que Firefox désynchronise quand la page est chargée (vidéo du compositeur : la copie
 * éclairée sautait de quelques pixels par rapport à l'illustration). Seul le masque doit bouger.
 */
const css = readFileSync(new URL("../ui/tcg.css", import.meta.url), "utf8");

/** Corps de toutes les règles dont le sélecteur contient `sel`. */
const regles = (sel: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, s]) => (s ?? "").split(",").some((x) => x.includes(sel)))
    .map(([, , corps]) => corps ?? "");

const keyframes = (nom: string) => css.split(`@keyframes ${nom} {`)[1]?.split("\n}")[0] ?? "";

describe("vitrail : l'image éclairée ne bouge pas", () => {
  it("l'image `-art` n'est ni animée ni déplacée", () => {
    const corps = regles(".tcg-vfx-vitrail-art").join("\n");
    expect(corps).not.toMatch(/animation|translate|transform/);
  });

  it("le soleil se déplace par le masque seul, sans translate", () => {
    const lit = regles(".tcg-vfx-vitrail-lit").join("\n");
    expect(lit).not.toMatch(/translate|transform/);
    expect(lit).toMatch(/animation: tcg-vitrail-sun /);
    const sun = keyframes("tcg-vitrail-sun");
    expect(sun).toMatch(/mask-position/);
    expect(sun).not.toMatch(/translate|transform/);
  });

  it("aucune animation de contre-déplacement ne revient", () => {
    expect(css).not.toMatch(/@keyframes tcg-vitrail-sun-art/);
  });

  it("au survol, le masque suit le pointeur (même géométrie : 2 × la carte, centre en 100% - pointeur)", () => {
    const lit = regles(".tcg-vfx-vitrail-lit").join("\n");
    expect(lit).toMatch(/mask-size: 200% 200%/);
    const survol =
      css.split(".tcg-tilt[data-active] .tcg-vfx-vitrail-lit {")[1]?.split("}")[0] ?? "";
    expect(survol).toMatch(
      /mask-position: calc\(100% - var\(--mx, 50%\)\) calc\(100% - var\(--my, 35%\)\)/,
    );
  });

  it("le rayonnement flouté est dans le rond du soleil (sinon il voile la carte loin du pointeur)", () => {
    const tsx = readFileSync(new URL("../ui/visual-effects.tsx", import.meta.url), "utf8");
    const lit =
      tsx.split('<div className="tcg-vfx-vitrail-lit">')[1]?.split("\n      </div>")[0] ?? "";
    expect(lit).toContain('className="tcg-vfx-vitrail-bloom"');
    // Aucun masque animé de plus (coûteux dans Firefox), rien qui se déplace.
    const bloom = regles(".tcg-vfx-vitrail-bloom").join("\n");
    expect(bloom).not.toMatch(/mask|translate|transform/);
  });
});
