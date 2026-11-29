import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  canReverseEffect,
  effectPlace,
  effectReverseDefault,
  isRetiredEffect,
} from "../ui/effect-places";
import type { CardData } from "../ui/cards";
import { VisualEffectLayer } from "../ui/visual-effects";

const CARD: CardData = {
  title: "Essai",
  tag: "Essai",
  effect: "Texte",
  flavor: null,
  imageUrl: null,
  rarity: "common",
  cost: 1,
  power: 1,
};
const count = (html: string, cls: string) => html.split(`${cls}"`).length - 1;

describe("retouches du 29/11 (choix de l'utilisateur)", () => {
  it("étoiles filantes : 4 par défaut, la quantité réglée sinon (1 à 12)", () => {
    const html = (q?: number) =>
      renderToStaticMarkup(
        <VisualEffectLayer
          effectKey="filante"
          card={CARD}
          {...(q === undefined ? {} : { tuning: { quantite: q } })}
        />,
      );
    expect(count(html(), "tcg-vfx-filante-m")).toBe(4);
    expect(count(html(9), "tcg-vfx-filante-m")).toBe(9);
    expect(count(html(40), "tcg-vfx-filante-m")).toBe(12);
  });

  it("averse : toute la carte normale par défaut, décochable, trois plans de pluie", () => {
    expect(effectReverseDefault("averse")).toBe(true);
    expect(canReverseEffect("averse")).toBe(true);
    expect(effectPlace("averse")).toBe("card");
    expect(effectPlace("averse", { reverse: false })).toBe("art");
    expect(effectPlace("neige")).toBe("image");
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="averse" card={CARD} />);
    expect(html.split("tcg-vfx-averse-plan").length - 1).toBe(3);
  });

  it("chenillard : une rangée par source placée (jusqu'à 6)", () => {
    const html = renderToStaticMarkup(
      <VisualEffectLayer
        effectKey="chenillard"
        card={CARD}
        tuning={{
          sources: [
            { x: 10, y: 20, angle: 0 },
            { x: 30, y: 60, angle: 90 },
            { x: 50, y: 80, size: 2, angle: -30 },
          ],
        }}
      />,
    );
    expect(count(html, "tcg-vfx-chenillard-rang")).toBe(3);
  });

  it("embruns (refusé, déjà en ligne) : retiré sans toucher à la base", () => {
    expect(isRetiredEffect("embruns")).toBe(true);
  });
});
