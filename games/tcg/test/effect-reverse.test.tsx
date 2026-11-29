import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { canReverseEffect, effectPlace } from "../ui/effect-places";
import type { CardData } from "../ui/cards";
import { FinalCard } from "../ui/v5";

const CARD: CardData = {
  title: "Essai",
  tag: "Essai",
  effect: "Texte de la carte",
  flavor: null,
  imageUrl: null,
  rarity: "common",
  cost: 1,
  power: 1,
};

/** Les 13 effets qui couvraient toute la carte normale avant la règle du 29/11/2026. */
const ANCIENS_TOUTE_LA_CARTE = [
  "eclair",
  "aurore",
  "lampe",
  "donnees",
  "particules",
  "brume",
  "fumeeverte",
  "fumeeblanche",
  "braises",
  "rayons",
  "petales",
  "feuilles",
  "ombres",
];

const render = (
  key: string,
  tuning: CardData["effectTuning"],
  layout: "normal" | "fullart" = "normal",
) =>
  renderToStaticMarkup(
    <FinalCard card={{ ...CARD, effectTuning: tuning }} layout={layout} visualEffects={[key]} />,
  );

/** L'effet est-il posé après le texte de la carte (calque au-dessus des encadrés) ? Le texte
 * figure aussi plus haut (libellé de la carte) : on prend sa dernière place, l'encadré. */
const overText = (html: string, key: string) => {
  expect(html).toContain(CARD.effect);
  return html.indexOf(`data-effect="${key}"`) > html.lastIndexOf(CARD.effect);
};

describe("coche « Reverse » des effets en carte normale (règle du 29/11/2026)", () => {
  it("sans coche, les 13 anciens effets « toute la carte » ne couvrent que l'illustration", () => {
    for (const key of ANCIENS_TOUTE_LA_CARTE) {
      expect(effectPlace(key), key).toBe("art");
      expect(canReverseEffect(key), key).toBe(true);
      const html = render(key, undefined);
      expect(html, key).toContain(`data-effect="${key}"`);
      expect(overText(html, key), key).toBe(false);
    }
  });

  it("coché, l'effet couvre toute la carte, ligne du type et texte compris", () => {
    for (const key of [...ANCIENS_TOUTE_LA_CARTE, "vent"]) {
      expect(effectPlace(key, { reverse: true }), key).toBe("card");
      expect(overText(render(key, { [key]: { reverse: true } }), key), key).toBe(true);
    }
  });

  it("cadre, illustration redessinée et full art : la coche ne change rien", () => {
    for (const key of ["halo", "givre", "vieuxfilm", "glitch"]) {
      expect(canReverseEffect(key), key).toBe(false);
      expect(render(key, { [key]: { reverse: true } }), key).toBe(render(key, undefined));
    }
    for (const key of ["eclair", "particules", "fumeeblanche"])
      expect(render(key, { [key]: { reverse: true } }, "fullart"), key).toBe(
        render(key, undefined, "fullart"),
      );
  });
});
