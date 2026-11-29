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

describe("sources des effets placés (vapeur, nuage de pet, rayon de poussière)", () => {
  const count = (html: string, cls: string) => html.split(`class="${cls}"`).length - 1;

  it("sans sources réglées : le rendu par défaut (vapeur : ses deux colonnes d'origine)", () => {
    const sans = renderToStaticMarkup(<VisualEffectLayer effectKey="vapeur" card={CARD} />);
    expect(count(sans, "tcg-vfx-vapeur-g")).toBe(1);
    expect(count(sans, "tcg-vfx-vapeur-d")).toBe(1);
    expect(sans).not.toContain("tcg-vfx-vapeur-source");
    expect(
      renderToStaticMarkup(
        <VisualEffectLayer effectKey="vapeur" card={CARD} tuning={{ sources: [] }} />,
      ),
    ).toBe(sans);
    // pet et rayon : une source par défaut
    const pet = renderToStaticMarkup(<VisualEffectLayer effectKey="nuagepet" card={CARD} />);
    expect(count(pet, "tcg-vfx-nuagepet-gaz")).toBe(1);
    expect(pet).toContain("--sa:-168deg");
  });

  it("lanterne : une lanterne par défaut en haut au milieu, une par source réglée", () => {
    const seule = renderToStaticMarkup(<VisualEffectLayer effectKey="lanterne" card={CARD} />);
    expect(count(seule, "tcg-vfx-lanterne-attache")).toBe(1);
    expect(seule).toContain("--sx:50%;--sy:3%");
    const deux = renderToStaticMarkup(
      <VisualEffectLayer
        effectKey="lanterne"
        card={CARD}
        tuning={{
          sources: [
            { x: 25, y: 6 },
            { x: 70, y: 4, size: 0.6 },
          ],
        }}
      />,
    );
    expect(count(deux, "tcg-vfx-lanterne-attache")).toBe(2);
    expect(count(deux, "tcg-vfx-lanterne-pendule")).toBe(2);
    expect(deux).toContain("--sx:70%;--sy:4%;--ss:0.6");
  });

  it("cascade : une chute et son écume par défaut sur la cascade, une par source réglée", () => {
    const seule = renderToStaticMarkup(<VisualEffectLayer effectKey="cascade" card={CARD} />);
    expect(count(seule, "tcg-vfx-cascade-chute")).toBe(1);
    expect(count(seule, "tcg-vfx-cascade-ecume")).toBe(1);
    expect(seule).toContain("--sx:78%;--sy:6%");
    const deux = renderToStaticMarkup(
      <VisualEffectLayer
        effectKey="cascade"
        card={CARD}
        tuning={{
          sources: [
            { x: 30, y: 10 },
            { x: 70, y: 20, size: 0.5 },
          ],
        }}
      />,
    );
    expect(count(deux, "tcg-vfx-cascade-chute")).toBe(2);
    expect(count(deux, "tcg-vfx-cascade-ecume")).toBe(2);
    expect(deux).toContain("--sx:70%;--sy:20%;--ss:0.5");
  });

  it("chenillard : une rangée de 12 ampoules par source, une sur quatre en phase", () => {
    const seule = renderToStaticMarkup(<VisualEffectLayer effectKey="chenillard" card={CARD} />);
    expect(count(seule, "tcg-vfx-chenillard-ampoule")).toBe(12);
    expect(seule).toContain("--sx:21%;--sy:20%");
    expect(seule.split("--ad:-0.433s").length - 1).toBe(3);
    const deux = renderToStaticMarkup(
      <VisualEffectLayer
        effectKey="chenillard"
        card={CARD}
        tuning={{
          sources: [
            { x: 10, y: 20, angle: 0 },
            { x: 50, y: 60, size: 0.5, angle: 90 },
          ],
        }}
      />,
    );
    expect(count(deux, "tcg-vfx-chenillard-rang")).toBe(2);
    expect(count(deux, "tcg-vfx-chenillard-ampoule")).toBe(24);
    expect(deux).toContain("--sa:90deg");
  });

  it("filante : 4 traînées parallèles, à des instants différents", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="filante" card={CARD} />);
    expect(count(html, "tcg-vfx-filante-trait")).toBe(4);
    expect(html.split("--fd:").length - 1).toBe(4);
    expect(html).toContain("--fd:-15.5s");
    expect(html).toContain("--fd:-5s");
  });

  it("confettis : 22 papiers de plusieurs couleurs, un sur trois brille", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="confettis" card={CARD} />);
    expect(count(html, "tcg-vfx-confettis-c")).toBe(22);
    expect(html.split("tcg-vfx-confettis-brille").length - 1).toBe(8);
    expect(new Set(html.match(/--cc:#[0-9a-f]{6}/g)).size).toBeGreaterThanOrEqual(6);
  });

  it("flashs : 14 éclairs en 4 salves, et le voile de la salve", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="flashs" card={CARD} />);
    expect(count(html, "tcg-vfx-flashs-f")).toBe(14);
    expect(count(html, "tcg-vfx-flashs-voile")).toBe(1);
    expect(html).toContain("--fd:0.4s");
    expect(html).toContain("--fd:3.6s");
  });

  it("facettes : l'illustration assombrie et deux semis de reflets qui glissent", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="facettes" card={CARD} />);
    expect(html.split("tcg-vfx-facettes-art").length - 1).toBe(1);
    expect(html.split('tcg-vfx-facettes-a"').length - 1).toBe(1);
    expect(html.split('tcg-vfx-facettes-b"').length - 1).toBe(1);
  });

  it("neige : trois plans de flocons sur l'illustration refroidie", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="neige" card={CARD} />);
    expect(html.split("tcg-vfx-neige-art").length - 1).toBe(1);
    for (const plan of ["loin", "milieu", "pres"]) {
      expect(html.split(`tcg-vfx-neige-${plan}"`).length - 1).toBe(1);
    }
  });

  it("etincelles : 36 traînées en éventail et le point chaud", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="etincelles" card={CARD} />);
    expect(html.split("tcg-vfx-etincelles-j").length - 1).toBe(36);
    expect(html.split("tcg-vfx-etincelles-c").length - 1).toBe(1);
  });

  it("nuages : deux plans de nuages et le voile qui baisse la lumière", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="nuages" card={CARD} />);
    expect(html.split("tcg-vfx-nuages-a").length - 1).toBe(1);
    expect(html.split("tcg-vfx-nuages-b").length - 1).toBe(1);
    expect(html.split("tcg-vfx-nuages-v").length - 1).toBe(1);
  });

  it("virevoltant : une boule qui roule, son ombre", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="virevoltant" card={CARD} />);
    expect(html.split("tcg-vfx-virevoltant-r").length - 1).toBe(1);
    expect(html.split("tcg-vfx-virevoltant-o").length - 1).toBe(1);
    expect(html.split("tcg-vfx-virevoltant-x").length - 1).toBe(1);
  });

  it("flaques : 16 points de chute, deux ronds et un éclat chacun", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="flaques" card={CARD} />);
    expect(html.split("tcg-vfx-flaques-g").length - 1).toBe(16);
    expect(html.split("<i></i><b></b><u></u>").length - 1).toBe(16);
  });

  it("lasers : deux projecteurs, deux couleurs, 6 rayons chacun", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="lasers" card={CARD} />);
    expect(html.split("tcg-vfx-lasers-f").length - 1).toBe(2);
    expect(html.split("tcg-vfx-lasers-c").length - 1).toBe(4);
    expect(html.split("--la:").length - 1).toBe(24);
  });

  it("flammes : 11 langues de feu, un bout qui se détache chacune, une lueur", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="flammes" card={CARD} />);
    expect(html.split('tcg-vfx-flammes-l"').length - 1).toBe(11);
    expect(html.split("<i></i><b></b>").length - 1).toBe(11);
    expect(html.split("tcg-vfx-flammes-lueur").length - 1).toBe(1);
  });

  it("mouettes : 4 mouettes, dans les deux sens", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="mouettes" card={CARD} />);
    expect(html.split("tcg-vfx-mouettes-o").length - 1).toBe(4);
    expect(html.split("--ms:reverse").length - 1).toBe(2);
  });

  it("chauvesouris : 6 chauves-souris, dans les deux sens", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="chauvesouris" card={CARD} />);
    expect(html.split("tcg-vfx-chauvesouris-o").length - 1).toBe(6);
    expect(html.split("tcg-vfx-chauvesouris-2").length - 1).toBe(3);
  });

  it("mouches : 5 mouches, deux trajets", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="mouches" card={CARD} />);
    expect(html.split("tcg-vfx-mouches-o").length - 1).toBe(5);
    expect(html.split("tcg-vfx-mouches-b").length - 1).toBe(2);
    expect(html.split("<i><b></b></i>").length - 1).toBe(5);
  });

  it("une source par réglage, à son origine, sa taille et sa direction", () => {
    const html = renderToStaticMarkup(
      <VisualEffectLayer
        effectKey="poussiere"
        card={CARD}
        tuning={{
          sources: [
            { x: 10, y: 20, angle: 45, size: 2 },
            { x: 90, y: 5 },
          ],
        }}
      />,
    );
    expect(count(html, "tcg-vfx-poussiere-faisceau")).toBe(2);
    expect(html).toContain("--sx:10%;--sy:20%;--ss:2;--sa:45deg");
    const vapeur = renderToStaticMarkup(
      <VisualEffectLayer
        effectKey="vapeur"
        card={CARD}
        tuning={{
          sources: [
            { x: 30, y: 60 },
            { x: 50, y: 60 },
            { x: 70, y: 60 },
          ],
        }}
      />,
    );
    expect(count(vapeur, "tcg-vfx-vapeur-source")).toBe(3);
    expect(vapeur).not.toContain("tcg-vfx-vapeur-g");
  });

  it("fumées blanche et verte : sans réglage, rendu d'origine inchangé ; placées, un panache par source", () => {
    for (const key of ["fumeeblanche", "fumeeverte"]) {
      const sans = renderToStaticMarkup(<VisualEffectLayer effectKey={key} card={CARD} />);
      // rendu d'origine : le fond de fumée et les 9 bouffées sur toute la largeur, aucune source
      expect(count(sans, "tcg-vfx-smoke-base")).toBe(1);
      expect(count(sans, "tcg-vfx-puff")).toBe(9);
      expect(sans).not.toContain("tcg-vfx-smoke-src");
      expect(sans).not.toContain("var(--ss)");
      expect(
        renderToStaticMarkup(
          <VisualEffectLayer effectKey={key} card={CARD} tuning={{ sources: [] }} />,
        ),
      ).toBe(sans);
      const placee = renderToStaticMarkup(
        <VisualEffectLayer
          effectKey={key}
          card={CARD}
          tuning={{
            sources: [
              { x: 20, y: 70, size: 0.5 },
              { x: 80, y: 40 },
            ],
          }}
        />,
      );
      expect(count(placee, "tcg-vfx-smoke-src")).toBe(2);
      expect(count(placee, "tcg-vfx-smoke-base")).toBe(2);
      expect(count(placee, "tcg-vfx-plume-puff")).toBe(12);
      expect(count(placee, "tcg-vfx-puff")).toBe(0);
      expect(placee).toContain("--sx:20%;--sy:70%;--ss:0.5");
      expect(placee).toContain("--sx:80%;--sy:40%;--ss:1");
    }
  });

  it("la full art reprend les sources de la normale, sauf les siennes", () => {
    const normal = [{ x: 10, y: 10, angle: 0 }];
    const full = [{ x: 70, y: 80, angle: 90 }];
    const render = (tuning: object, fullArt: boolean) =>
      renderToStaticMarkup(
        <VisualEffectLayer effectKey="nuagepet" card={CARD} full={fullArt} tuning={tuning} />,
      );
    expect(render({ sources: normal }, true)).toContain("--sx:10%");
    expect(render({ sources: normal, sourcesFull: full }, true)).toContain("--sx:70%");
    expect(render({ sources: normal, sourcesFull: full }, false)).toContain("--sx:10%");
  });
});
