import { existsSync, readFileSync } from "node:fs";
import { HI_RES, SPRITE_NAMES } from "@app/traineau/ui/sprites";
import { describe, expect, it } from "vitest";

/*
 * Images de HO! HO! HOP! (créations originales de l'illustrateur, en WebP) : toutes présentes
 * dans `public/event/noel-2026/`. Ce test reste rouge tant qu'elles ne sont pas déposées : le jeu
 * ne part pas en production avec ses formes simples de secours.
 */
const DIR = new URL("../public/event/noel-2026/", import.meta.url);
const FILES = [...SPRITE_NAMES, "tuile-accueil", ...[...HI_RES].map((n) => `${n}@2x`)];

describe("images de l'event de Noël", () => {
  it("31 images attendues (19 du jeu + la tuile de l'accueil + 11 versions 2×)", () => {
    expect(SPRITE_NAMES).toHaveLength(19);
    expect(new Set(FILES).size).toBe(31);
  });

  it("tuile carrée de l'accueil : apps/hohohop.webp, WebP 480 × 480 comme les autres apps", () => {
    const file = new URL("../public/apps/hohohop.webp", import.meta.url);
    expect(existsSync(file)).toBe(true);
    const buf = readFileSync(file);
    expect(buf.subarray(8, 12).toString("latin1")).toBe("WEBP");
  });

  it.each(FILES)("%s.webp est là et c'est un WebP", (name) => {
    const file = new URL(`${name}.webp`, DIR);
    expect(existsSync(file), `${name}.webp manquant`).toBe(true);
    const head = readFileSync(file).subarray(0, 12);
    expect(head.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(head.subarray(8, 12).toString("latin1")).toBe("WEBP");
  });
});
