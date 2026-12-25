import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EVENT_END } from "@app/traineau";
import { BANNIERE_NOEL_FIN, banniereNoelVisible } from "@/lib/banniere-noel";
import { BANNIERE_NOEL_IMAGES, BANNIERE_NOEL_MEDIA_LARGE } from "@/lib/banniere-noel-fond";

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
});

/*
 * Cadrage du fond v2 : la zone de l'image prend le ratio de l'illustration (12:5 sur téléphone, 6:1 sur grand
 * écran) borné entre 140 et 180 px de haut ; l'image est entière (`contain`) dans une scène au même
 * ratio. On vérifie par le calcul la hauteur aux largeurs courantes, et que rien n'est rogné.
 */
describe("bannière de Noël v2 : cadrage", () => {
  const css = readFileSync(
    fileURLToPath(new URL("../components/BanniereNoel.module.css", import.meta.url)),
    "utf8",
  );
  const bloc = (selecteur: string) => {
    const debut = css.indexOf(`\n${selecteur} {`);
    return css.slice(debut, css.indexOf("}", debut));
  };
  /** Règle de `selecteur` dans le bloc @media du grand écran. */
  const blocLarge = (selecteur: string) => {
    const media = `@media ${BANNIERE_NOEL_MEDIA_LARGE} {\n  ${selecteur} {`;
    const debut = css.indexOf(media);
    return debut < 0 ? "" : css.slice(debut, css.indexOf("}", debut));
  };
  const nombre = (texte: string, motif: RegExp) => {
    const m = motif.exec(texte);
    if (!m) throw new Error(`introuvable : ${motif}`);
    return Number(m[1]) / Number(m[2] ?? 1);
  };
  // hauteur de l'image : clamp(MIN, calc(100cqw * a / b) ou calc(100cqw / r), MAX)
  const HAUTEUR =
    /height:\s*clamp\((\d+)px,\s*calc\(100cqw\s*(?:\*\s*(\d+)\s*)?\/\s*(\d+)\),\s*(\d+)px\)/;
  const lire = (texte: string) => {
    const m = HAUTEUR.exec(texte);
    if (!m) throw new Error("hauteur clamp() de l'image introuvable");
    return { min: Number(m[1]), ratio: Number(m[3]) / Number(m[2] ?? 1), max: Number(m[4]) };
  };
  const { min, max, ratio: ratioMobile } = lire(bloc(".media"));
  const ratioLarge = lire(blocLarge(".media")).ratio;
  const hauteur = (largeurEcran: number) => {
    // marges du contenu : 16 px de chaque côté, 24 px à partir de 1024 px (px-4 / lg:px-6)
    const largeur = largeurEcran - (largeurEcran >= 1024 ? 48 : 32);
    const ratio = largeurEcran >= 900 ? ratioLarge : ratioMobile;
    return Math.min(max, Math.max(min, largeur / ratio));
  };

  it("est mesuré sur la largeur du cadre (unités de conteneur)", () => {
    expect(bloc(".conteneur")).toMatch(/container-type:\s*inline-size/);
  });

  it("garde le ratio des images v2 : 12:5 sur téléphone, 6:1 sur grand écran", () => {
    expect(ratioMobile).toBeCloseTo(1200 / 500);
    expect(ratioLarge).toBeCloseTo(2400 / 400);
    expect(nombre(bloc(".scene"), /aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/)).toBe(ratioMobile);
    expect(nombre(blocLarge(".scene"), /aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/)).toBe(ratioLarge);
  });

  it("montre l'image entière, jamais déformée ni rognée", () => {
    expect(bloc(".image")).toMatch(/object-fit:\s*contain/);
  });

  it.each([1280, 1440, 1920, 2560, 3840])("image de 140 à 180 px de haut à %i px (PC)", (l) => {
    expect(hauteur(l)).toBeGreaterThanOrEqual(140);
    expect(hauteur(l)).toBeLessThanOrEqual(180);
  });

  it.each([375, 390, 412])("image d'environ 150 px de haut à %i px (téléphone)", (l) => {
    expect(Math.abs(hauteur(l) - 150)).toBeLessThanOrEqual(10);
  });

  it("propose le fond en WebP 1x et 2x, large et mobile", () => {
    expect(BANNIERE_NOEL_IMAGES.large).toEqual([
      "/event/noel-2026/banniere-v2-large-1x.webp 1200w",
      "/event/noel-2026/banniere-v2-large.webp 2400w",
    ]);
    expect(BANNIERE_NOEL_IMAGES.mobile).toEqual([
      "/event/noel-2026/banniere-v2-mobile-1x.webp 600w",
      "/event/noel-2026/banniere-v2-mobile.webp 1200w",
    ]);
  });
});

/** Largeur × hauteur d'un fichier WebP (formats VP8, VP8L et VP8X). */
function tailleWebp(octets: Buffer): [number, number] {
  const type = octets.toString("ascii", 12, 16);
  if (type === "VP8X") {
    return [octets.readUIntLE(24, 3) + 1, octets.readUIntLE(27, 3) + 1];
  }
  if (type === "VP8L") {
    const bits = octets.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  return [octets.readUInt16LE(26) & 0x3fff, octets.readUInt16LE(28) & 0x3fff];
}

/*
 * Fichiers de l'illustration v2 : vérifiés dès qu'ils sont dans le dépôt (l'image n'est pas encore
 * livrée ; à rendre obligatoire en l'intégrant).
 */
const FICHIERS_V2 = [
  ["banniere-v2-large.webp", 2400, 400],
  ["banniere-v2-large-1x.webp", 1200, 200],
  ["banniere-v2-mobile.webp", 1200, 500],
  ["banniere-v2-mobile-1x.webp", 600, 250],
] as const;
const chemin = (nom: string) =>
  fileURLToPath(new URL(`../public/event/noel-2026/${nom}`, import.meta.url));

describe.runIf(FICHIERS_V2.every(([nom]) => existsSync(chemin(nom))))(
  "bannière de Noël v2 : fichiers du fond",
  () => {
    it.each(FICHIERS_V2)("%s mesure %i × %i", (nom, largeur, hauteur) => {
      expect(tailleWebp(readFileSync(chemin(nom)))).toEqual([largeur, hauteur]);
    });
  },
);
