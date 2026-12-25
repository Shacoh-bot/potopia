import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EVENT_END } from "@app/traineau";
import { BANNIERE_NOEL_FIN, banniereNoelVisible } from "@/lib/banniere-noel";

describe("bannière de Noël", () => {
  it("reprend la fin de l'event HO! HO! HOP!", () => {
    expect(BANNIERE_NOEL_FIN).toBe(EVENT_END);
  });

  it("est visible jusqu'au 02/01/2027 inclus, heure de Paris", () => {
    expect(banniereNoelVisible(new Date("2026-12-25T10:00:00+01:00"), undefined)).toBe(true);
    expect(banniereNoelVisible(new Date("2027-01-02T23:59:59+01:00"), undefined)).toBe(true);
  });

  it("disparaît d'elle-même le 03/01/2027 à minuit, heure de Paris", () => {
    expect(banniereNoelVisible(new Date("2027-01-03T00:00:00+01:00"), undefined)).toBe(false);
    expect(banniereNoelVisible(new Date("2027-02-01T12:00:00+01:00"), undefined)).toBe(false);
  });

  it("reste fermée quand le membre l'a fermée", () => {
    expect(banniereNoelVisible(new Date("2026-12-26T12:00:00+01:00"), "ferme")).toBe(false);
    expect(banniereNoelVisible(new Date("2026-12-26T12:00:00+01:00"), "autre")).toBe(true);
  });

  it("a son fond, large et mobile, en 1x et 2x", () => {
    for (const nom of [
      "banniere-large.webp",
      "banniere-large-1x.webp",
      "banniere-mobile.webp",
      "banniere-mobile-1x.webp",
    ]) {
      const chemin = fileURLToPath(new URL(`../public/event/noel-2026/${nom}`, import.meta.url));
      expect(existsSync(chemin), nom).toBe(true);
    }
  });
});

/*
 * Cadrage du fond large (2400×300) en grand écran : avec `object-fit: cover`, l'image prend toute la
 * largeur et est rognée en haut et en bas selon `object-position`. Le traîneau occupe les lignes ~82 à
 * 145 de l'image : il doit rester entier à toutes les largeurs d'écran courantes.
 */
describe("bannière de Noël : cadrage du fond large", () => {
  const css = readFileSync(
    fileURLToPath(new URL("../components/BanniereNoel.module.css", import.meta.url)),
    "utf8",
  );
  const grand = css.slice(css.indexOf("@media (min-width: 1024px)"));
  const clamp = /height:\s*clamp\((\d+)px,\s*([\d.]+)vw,\s*(\d+)px\)/.exec(grand);
  const position = /object-position:\s*center\s+(\d+)%/.exec(grand);
  const TRAINEAU = { haut: 82, bas: 145 };

  it.each([1024, 1280, 1440, 1920, 2560, 3840])("montre le traîneau entier à %i px", (largeur) => {
    if (!clamp || !position) throw new Error("hauteur clamp() ou object-position introuvable");
    const [min, vw, max, pourcent] = [clamp[1], clamp[2], clamp[3], position[1]].map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const hauteur = Math.min(max, Math.max(min, (largeur * vw) / 100));
    const echelle = largeur / 2400;
    const surplus = 300 * echelle - hauteur;
    const haut = (surplus * pourcent) / 100 / echelle;
    const bas = haut + hauteur / echelle;
    expect(haut).toBeLessThanOrEqual(TRAINEAU.haut);
    expect(bas).toBeGreaterThanOrEqual(TRAINEAU.bas);
  });
});
