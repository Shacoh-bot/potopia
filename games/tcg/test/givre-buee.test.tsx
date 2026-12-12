import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FROST_GROUPS, Frost } from "../ui/vfx-givre";
import { effectPlace } from "../ui/effect-places";

/**
 * Effet « Givre » refait le 12/12/2026 (choix de l'utilisateur : « buée qui gèle »). Les cristaux des
 * coins qui grossissaient et rétrécissaient ne doivent pas revenir ; la boucle reste sans couture et
 * seule l'opacité des calques du front de gel s'anime (pas de filtre repeint à chaque image).
 */
const css = readFileSync(new URL("../ui/tcg.css", import.meta.url), "utf8");
const regles = (sel: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, s]) => (s ?? "").split(",").some((x) => x.trim() === sel))
    .map(([, , corps]) => corps ?? "");
const keyframes = (nom: string) => css.split(`@keyframes ${nom} {`)[1]?.split("\n}")[0] ?? "";

describe("givre : buée qui gèle", () => {
  it("rend le voile, les gouttelettes et un calque par segment du front", () => {
    const html = renderToStaticMarkup(<Frost />);
    expect(html).toContain("tcg-vfx-buee-veil");
    expect(html).toContain("tcg-vfx-buee-drops");
    expect(html.match(/tcg-vfx-buee-front/g)).toHaveLength(FROST_GROUPS);
    expect(html).not.toMatch(/tcg-vfx-frost/);
    expect(renderToStaticMarkup(<Frost />)).toBe(html);
  });

  it("l'ancien givre des coins a disparu du CSS", () => {
    expect(css).not.toMatch(/tcg-vfx-frost|@keyframes tcg-vfx-frost/);
  });

  it("garde sa place : le cadre", () => {
    expect(effectPlace("givre")).toBe("frame");
  });

  it("boucle sans couture : même opacité au début et à la fin, aucun aller-retour", () => {
    expect(keyframes("tcg-vfx-buee-front")).toMatch(/0%,\s*100% \{\s*opacity: 0;/);
    const front = regles(".tcg-vfx-buee-front").join("\n");
    expect(front).toMatch(/animation: tcg-vfx-buee-front 6s linear infinite;/);
    expect(front).not.toMatch(/alternate|filter/);
  });

  it("rien n'anime la carte : seule l'opacité change, la lueur est peinte une fois", () => {
    expect(keyframes("tcg-vfx-buee-front")).not.toMatch(/transform|filter|mask|translate|scale/);
    expect(regles(".tcg-vfx-buee-drops").join("\n")).not.toMatch(/animation/);
    expect(regles(".tcg-vfx-buee-veil").join("\n")).not.toMatch(/animation/);
    expect(css).not.toMatch(/preserve-3d/.source + "[^}]*buee");
  });
});
