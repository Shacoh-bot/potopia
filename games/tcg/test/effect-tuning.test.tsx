import { createHash } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CardData } from "../ui/cards";
import { type EffectTunings, effectForceMax, PLACED_EFFECTS } from "../src/card-rules";
import { GameCard } from "../ui/GameCard";
import { artDrawnBelow } from "../ui/effect-layering";
import { VisualEffectLayer } from "../ui/visual-effects";
import EMPREINTES from "./effets-places-empreintes.json";
import { CARTES_TEST } from "./rendu/cartes";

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
    // passages répartis sur le cycle de 16 s (quantité par défaut : 4)
    expect(new Set(html.match(/--fd:-[\d.]+s/g)).size).toBe(4);
  });

  it("confettis : 22 papiers de plusieurs couleurs, un sur trois brille", () => {
    const html = renderToStaticMarkup(<VisualEffectLayer effectKey="confettis" card={CARD} />);
    expect(count(html, "tcg-vfx-confettis-c")).toBe(22);
    expect(html.split("tcg-vfx-confettis-brille").length - 1).toBe(8);
    expect(new Set(html.match(/--cc:#[0-9a-f]{6}/g)).size).toBeGreaterThanOrEqual(6);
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

describe("réglages des effets séparés pour la normale et la full art (demande du 05/12)", () => {
  const base = CARTES_TEST.find((t) => t.card.rarity === "sr")?.card;
  if (!base) throw new Error("carte SR de test absente");
  const card = {
    ...base,
    hasFullArt: true,
    visualEffectKeys: ["feuxartifice"],
    visualEffectKeysFull: ["feuxartifice"],
    effectTuning: { feuxartifice: { force: 0.4 } },
    effectTuningFull: { feuxartifice: { force: 0.7 } } as EffectTunings,
  };
  const opacity = (layout: "normal" | "fullart", c = card) =>
    /class="tcg-vfx"[^>]*style="opacity:([\d.]+)"/.exec(
      renderToStaticMarkup(<GameCard card={c} imageUrl="data:," layout={layout} />),
    )?.[1];

  it("chaque version montre sa propre force", () => {
    expect(opacity("normal")).toBe("0.4");
    expect(opacity("fullart")).toBe("0.7");
  });

  it("changer la force de la normale ne change pas la full art, et inversement", () => {
    const normal = { ...card, effectTuning: { feuxartifice: { force: 0.2 } } };
    expect(opacity("normal", normal)).toBe("0.2");
    expect(opacity("fullart", normal)).toBe("0.7");
    const full = { ...card, effectTuningFull: { feuxartifice: { force: 0.9 } } };
    expect(opacity("normal", full)).toBe("0.4");
    expect(opacity("fullart", full)).toBe("0.9");
  });

  it("full art sans réglages à elle (vides) : aucun, pas ceux de la normale", () => {
    expect(opacity("fullart", { ...card, effectTuningFull: {} })).toBeUndefined();
  });
});

describe("effets plaçables : longueur, largeur, intensité, gerbe d'étincelles (demande du 05/12)", () => {
  const html = (key: string, tuning?: object) =>
    renderToStaticMarkup(<VisualEffectLayer effectKey={key} card={CARD} tuning={tuning} />);
  const count = (s: string, cls: string) => s.split(`class="${cls}"`).length - 1;

  it("sans réglage, chaque effet plaçable garde son rendu (gerbe d'origine, sources par défaut)", () => {
    for (const key of Object.keys(PLACED_EFFECTS)) {
      expect(html(key, { sources: [] })).toBe(html(key));
      expect(html(key, { force: 1 })).toBe(html(key));
    }
    const gerbe = html("etincelles");
    expect(count(gerbe, "tcg-vfx-etincelles-src")).toBe(0);
    expect(count(gerbe, "tcg-vfx-etincelles-c")).toBe(1);
  });

  it("d'anciennes sources (sans longueur, largeur, intensité) gardent leur rendu : tout à 1", () => {
    const vieux = html("poussiere", { sources: [{ x: 86, y: 2, angle: 122 }] });
    expect(vieux).toContain("--sa:122deg;--sl:1;--sw:1;--si:1");
  });

  it("une gerbe par source, chacune avec ses réglages", () => {
    const sans = html("etincelles");
    const deux = html("etincelles", {
      sources: [
        { x: 10, y: 80, angle: -60, length: 1.5, width: 0.5, intensity: 1.8 },
        { x: 90, y: 80, angle: -120 },
      ],
    });
    const jets = count(sans, "tcg-vfx-etincelles-j");
    expect(count(deux, "tcg-vfx-etincelles-src")).toBe(2);
    expect(count(deux, "tcg-vfx-etincelles-j")).toBe(2 * jets);
    expect(count(deux, "tcg-vfx-etincelles-c")).toBe(2);
    expect(deux).toContain("--sx:10%;--sy:80%;--ss:1;--sa:-60deg;--sl:1.5;--sw:0.5;--si:1.8");
    expect(deux).toContain("--sx:90%;--sy:80%;--ss:1;--sa:-120deg;--sl:1;--sw:1;--si:1");
  });

  it("deux ou trois rayons de poussière, chacun posé et réglé", () => {
    const trois = html("poussiere", {
      sources: [
        { x: 10, y: 0, angle: 60, length: 2 },
        { x: 50, y: 0, angle: 90, width: 0.4 },
        { x: 90, y: 0, angle: 120, intensity: 0.3 },
      ],
    });
    expect(count(trois, "tcg-vfx-poussiere-faisceau")).toBe(3);
    expect(trois).toContain("--sl:2;");
    expect(trois).toContain("--sw:0.4;");
    expect(trois).toContain("--si:0.3;");
  });
});

describe("effets placés empilés et 12 nouveaux effets plaçables (demande du 05/12)", () => {
  const ART = { ...CARD, imageUrl: "/essai.webp" };
  const html = (key: string, tuning?: object, full = false) =>
    renderToStaticMarkup(
      <VisualEffectLayer effectKey={key} card={ART} tuning={tuning} full={full} />,
    );
  const count = (s: string, cls: string) => s.split(`class="${cls}"`).length - 1;
  const NOUVEAUX = [
    "faisceaux",
    "gyrophare",
    "phare",
    "lampe",
    "lueurfeu",
    "braises",
    "feuxartifice",
    "bulles",
    "mouches",
    "boum",
    "halo",
    "neon",
  ];

  it("sans réglage, chaque effet placé est rendu exactement comme avant (empreintes relevées sur main)", () => {
    // Empreintes du rendu (normale et full art) relevées avant ce changement ; à refaire seulement
    // si le rendu d'un effet change exprès.
    const empreintes = EMPREINTES as Record<string, string>;
    for (const [cle, attendu] of Object.entries(empreintes)) {
      const [key = "", version] = cle.split(":");
      const rendu = html(key, undefined, version === "full");
      expect(createHash("sha256").update(rendu).digest("hex").slice(0, 16), cle).toBe(attendu);
    }
    for (const key of NOUVEAUX) {
      expect(PLACED_EFFECTS[key], key).toBeDefined();
      expect(empreintes[key], key).toBeDefined();
      expect(html(key, { sources: [] })).toBe(html(key));
      expect(html(key, { force: 1 })).toBe(html(key));
    }
  });

  it("deux effets placés cochés : celui du dessus ne recouvre plus celui du dessous", () => {
    const base = CARTES_TEST.find((t) => t.card.rarity === "sr")?.card;
    if (!base) throw new Error("carte SR de test absente");
    const card = {
      ...base,
      imageUrl: "/essai.webp",
      visualEffectKeys: ["poussiere", "etincelles"],
      effectTuning: {},
    };
    const rendu = renderToStaticMarkup(
      <GameCard card={card} imageUrl="/essai.webp" layout="normal" />,
    );
    const couche = (key: string) => {
      const debut = rendu.indexOf(`data-effect="${key}"`);
      const fin = rendu.indexOf('class="tcg-vfx"', debut + 1);
      return rendu.slice(debut, fin < 0 ? undefined : fin);
    };
    // la poussière (dessous) redessine l'illustration ; la gerbe (dessus) ne la redessine pas,
    // elle ne cache donc plus la poussière ; les deux effets gardent tous leurs calques
    expect(couche("poussiere")).toContain("/essai.webp");
    expect(couche("etincelles")).not.toContain("/essai.webp");
    expect(count(couche("poussiere"), "tcg-vfx-poussiere-faisceau")).toBe(1);
    expect(count(couche("etincelles"), "tcg-vfx-etincelles-c")).toBe(1);
    // seul, chaque effet garde son illustration
    expect(artDrawnBelow(["etincelles"], 0)).toBe(false);
    expect(artDrawnBelow(["poussiere", "etincelles"], 1)).toBe(true);
    // un effet sans illustration (halo) en dessous ne retire rien
    expect(artDrawnBelow(["halo", "etincelles"], 1)).toBe(false);
  });

  it("deux sources : deux copies de l'effet, chacune déplacée depuis la source par défaut", () => {
    for (const key of NOUVEAUX.filter((k) => k !== "lampe")) {
      const deux = html(key, {
        sources: [
          { x: 20, y: 30, angle: 45, length: 1.5, width: 0.5, intensity: 0.6 },
          { x: 80, y: 70 },
        ],
      });
      expect(count(deux, "tcg-vfx-src"), key).toBe(2);
      const d = PLACED_EFFECTS[key]?.defaults[0];
      expect(deux, key).toContain(`--ax:${d?.x}%;--ay:${d?.y}%;--a0:${d?.angle ?? 0}deg`);
      expect(deux, key).toContain("--sx:20%;--sy:30%;--ss:1;--sa:45deg;--sl:1.5;--sw:0.5;--si:0.6");
      // l'illustration n'est redessinée qu'une fois, pas dans chaque copie
      expect(deux.split("/essai.webp").length, key).toBe(html(key).split("/essai.webp").length);
    }
    // lampe : des ronds fixes dans une même pénombre, plus de rond qui suit le pointeur
    const lampe = html("lampe", {
      sources: [
        { x: 20, y: 30 },
        { x: 70, y: 60, size: 2 },
      ],
    });
    expect(lampe).toContain("tcg-vfx-lamp-placee");
    expect(lampe.split("radial-gradient(circle at").length - 1).toBe(2);
    expect(lampe).toContain("at 70% 60%, rgb(0 0 0 / 0) 140px, #000 300px");
  });
});
