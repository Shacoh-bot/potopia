import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CardData } from "../ui/cards";
import { VisualEffectLayer } from "../ui/visual-effects";

const CARD: CardData = {
  title: "Essai",
  tag: "Essai",
  effect: "",
  flavor: null,
  imageUrl: null,
  rarity: "common",
  cost: 1,
  power: 1,
};

/** Balise d'ouverture de la couche d'effet (`.tcg-vfx`). */
const layer = (html: string) => /<div[^>]*class="tcg-vfx"[^>]*>/.exec(html)?.[0] ?? "";

describe("réglages des effets visuels (curseurs de la fiche admin)", () => {
  it("sans réglage, la couche d'effet est rendue exactement comme avant (aucun style ajouté)", () => {
    const sans = renderToStaticMarkup(<VisualEffectLayer effectKey="boum" card={CARD} />);
    const vide = renderToStaticMarkup(
      <VisualEffectLayer effectKey="boum" card={CARD} tuning={{}} />,
    );
    expect(layer(sans)).not.toContain("style=");
    expect(vide).toBe(sans);
    // la vitesse seule passe par les animations (navigateur), pas par le rendu
    expect(
      renderToStaticMarkup(
        <VisualEffectLayer effectKey="boum" card={CARD} tuning={{ vitesse: 2 }} />,
      ),
    ).toBe(sans);
  });

  it("la force règle l'opacité de la couche d'effet, posée sur la carte sans lui", () => {
    const html = renderToStaticMarkup(
      <VisualEffectLayer effectKey="feuxartifice" card={CARD} tuning={{ force: 0.4 }} />,
    );
    expect(layer(html)).toContain('style="opacity:0.4"');
  });
});
