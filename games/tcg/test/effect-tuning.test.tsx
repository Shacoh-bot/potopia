import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CardData } from "../ui/cards";
import { effectForceMax } from "../src/card-rules";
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

  it("au-delà de 100 %, une copie de l'effet sans l'illustration repasse ses calques", () => {
    const art = { ...CARD, imageUrl: "/essai.webp" };
    const html = renderToStaticMarkup(
      <VisualEffectLayer effectKey="feuxartifice" card={art} tuning={{ force: 1.5 }} />,
    );
    const layers = html.match(/<div[^>]*class="tcg-vfx"[^>]*>/g) ?? [];
    expect(layers).toHaveLength(2);
    // l'effet lui-même reste à son rendu validé ; la copie est posée dessus à force - 1
    expect(layers[0]).not.toContain("style=");
    expect(layers[1]).toContain("data-boost");
    expect(layers[1]).toContain('style="opacity:0.5"');
    // l'illustration n'est redessinée qu'une fois (pas dans la copie)
    expect(html.split("/essai.webp").length - 1).toBe(
      renderToStaticMarkup(<VisualEffectLayer effectKey="feuxartifice" card={art} />).split(
        "/essai.webp",
      ).length - 1,
    );
  });

  it("un effet plafonné à 100 % (fusion de couleurs) ne s'intensifie pas", () => {
    const sans = renderToStaticMarkup(<VisualEffectLayer effectKey="holo" card={CARD} />);
    expect(effectForceMax("holo")).toBe(1);
    expect(effectForceMax("feuxartifice")).toBe(2);
    expect(
      renderToStaticMarkup(
        <VisualEffectLayer effectKey="holo" card={CARD} tuning={{ force: 1.8 }} />,
      ),
    ).toBe(sans);
  });
});
