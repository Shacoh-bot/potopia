import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DriftNoiseFilter, driftTile, driftValues } from "../ui/drift-noise";
import { GameCard } from "../ui/GameCard";
import { pacedValues } from "../ui/visual-effects";
import { CARTES_TEST, carte } from "./rendu/cartes";

/**
 * « On voit le moment où l'animation repart » (06/12) : les effets « Eau » (lumière `water`) et
 * « Distorsion de chaleur » (`mirage`) animaient `baseFrequency` en aller-retour (a ; b ; a) : le
 * bruit s'étirait puis revenait en arrière. Maintenant le bruit est périodique sur une tuile et
 * glisse d'une tuile entière par cycle : l'image de fin de cycle est celle du début.
 */
const ART = "https://art.test/illustration.png";
const RARETE = CARTES_TEST[0]?.card.rarity ?? "common";
const src = (f: string) => readFileSync(join(__dirname, "..", "ui", f), "utf8");
/** Corps d'une fonction du fichier (jusqu'à la fonction suivante au même niveau). */
const corps = (texte: string, nom: string) => {
  const debut = texte.indexOf(`function ${nom}(`);
  const fin = texte.indexOf("\nfunction ", debut + 1);
  return texte.slice(debut, fin < 0 ? undefined : fin);
};

function mirage(): string {
  const card = { ...carte(RARETE, []), visualEffectKeys: ["mirage"], visualEffectKeysFull: [] };
  return renderToStaticMarkup(<GameCard card={card} imageUrl={ART} layout="normal" />);
}

/** Attributs des `<animate>` d'un `<feOffset>` : [attribut, valeurs]. */
const decalages = (html: string) =>
  [...html.matchAll(/<animate attributeName="(d[xy])" dur="[^"]+" values="([^"]+)"/g)].map(
    ([, a, v]) => [a, (v ?? "").split(";").map(Number)] as const,
  );

describe("boucles sans raccord : Eau et Distorsion de chaleur", () => {
  it("plus aucune animation de baseFrequency dans ces 2 effets", () => {
    expect(corps(src("visual-effects.tsx"), "HeatHaze")).not.toMatch(
      /attributeName="baseFrequency"/,
    );
    expect(corps(src("GlowPoints.tsx"), "Water")).not.toMatch(/attributeName="baseFrequency"/);
    expect(corps(src("GlowPoints.tsx"), "Water")).toMatch(/<DriftNoiseFilter/);
    expect(mirage()).not.toMatch(/baseFrequency"/);
  });

  it("la tuile tient un nombre entier de périodes (bruit périodique, stitch)", () => {
    for (const [f, cible] of [
      [0.012, 250],
      [0.06, 400],
      [0.006, 90],
      [0.006, 400],
      [0.09, 37],
    ] as const) {
      const t = driftTile(f, cible);
      expect(Number.isInteger(t.size)).toBe(true);
      expect(t.periods).toBeGreaterThanOrEqual(1);
      expect(Math.abs(t.freq * t.size - t.periods)).toBeLessThan(1e-3);
      // Fréquence presque inchangée quand la tuile peut tenir plusieurs périodes.
      if (f * cible >= 2.5) expect(Math.abs(t.freq / f - 1)).toBeLessThan(0.2);
    }
    // Chaleur : 2 × 13 périodes exactes, fréquences à 0,2 % près de celles d'origine.
    expect(driftTile(0.012, 167)).toEqual({ size: 167, freq: 0.011976, periods: 2 });
    expect(driftTile(0.06, 217)).toEqual({ size: 217, freq: 0.059908, periods: 13 });
  });

  it("chaque décalage parcourt exactement une tuile par cycle (fin = début)", () => {
    const html = mirage();
    expect(html).toMatch(/stitchTiles="stitch"/);
    expect(html).toMatch(/<feTile/);
    const tuile = { dx: 167, dy: 217 };
    const anims = decalages(html);
    expect(anims).toHaveLength(2);
    expect(corps(src("GlowPoints.tsx"), "Water")).toMatch(/y=\{\{ tile: waveY, dur: null/);
    for (const [a, v] of anims) {
      const premier = v[0] ?? 0;
      const dernier = v[v.length - 1] ?? 0;
      expect(Math.abs(dernier - premier)).toBe(tuile[a === "dx" ? "dx" : "dy"]);
    }
    expect(driftValues(250, 1)).toBe("-375;-125");
    // La fenêtre décalée reste dans les 3 × 3 tuiles, elles-mêmes dans la région (168 % × 156 %).
    expect(html).toMatch(/<feTile in="n" x="-15" y="-21" width="501" height="651"/);
    expect(501 - 15).toBeLessThanOrEqual(300 * 1.63);
    expect(651 - 21).toBeLessThanOrEqual(420 * 1.51);
    expect(driftValues(400, -1)).toBe("-200;-600");
    // Jamais 0 ni changement de signe (Firefox saute), lecture à ½ tuile des 3 tuiles.
    for (const [, v] of anims) for (const x of v) expect(x).toBeLessThan(0);
  });

  it("par paliers : pas égaux, le dernier palier rejoint le premier sans saut", () => {
    const tile = driftTile(0.06, 400);
    const html = renderToStaticMarkup(
      <svg>
        <DriftNoiseFilter
          id="t"
          x={{ tile: driftTile(0.012, 167), dur: 24, dir: 1 }}
          y={{ tile, dur: 12, dir: -1 }}
          seed={4}
          scale={9}
          paced
          pace={pacedValues}
          region={{}}
          at={[0, 0]}
        />
      </svg>,
    );
    expect(html).toMatch(/calcMode="discrete"/);
    const dy = decalages(html).find(([a]) => a === "dy")?.[1] ?? [];
    expect(dy).toHaveLength(24);
    const pas = dy.slice(1).map((v, i) => v - (dy[i] ?? 0));
    for (const p of pas) expect(p).toBeCloseTo(-400 / 24, 3);
    // Du dernier palier au premier (raccord) : le même pas, modulo une tuile.
    expect((dy[0] ?? 0) - (dy[23] ?? 0) - 400).toBeCloseTo(-400 / 24, 3);
  });

  it("carte figée / mouvement réduit : ondulation fixe d'origine (aucune animation)", () => {
    const fixe = (texte: string) => texte.slice(texte.indexOf(") : ("), texte.indexOf("</filter>"));
    const chaleur = fixe(corps(src("visual-effects.tsx"), "HeatHaze"));
    expect(chaleur).toMatch(/baseFrequency="0.012 0.06"/);
    expect(chaleur).toMatch(/scale=\{5\}/);
    const eau = fixe(corps(src("GlowPoints.tsx"), "Water"));
    expect(eau).toMatch(/baseFrequency="0.006 0.09"/);
    for (const f of [chaleur, eau]) expect(f).not.toMatch(/<animate|stitchTiles/);
  });
});
