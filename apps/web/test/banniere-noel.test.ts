import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EVENT_END } from "@app/traineau";
import { BANNIERE_NOEL_FIN, banniereNoelVisible } from "@/lib/banniere-noel";
import {
  BANNIERE_NOEL_IMAGES,
  BANNIERE_NOEL_MEDIA_LARGE,
  BANNIERE_NOEL_MEDIA_ULTRA,
  BANNIERE_NOEL_REPERES,
} from "@/lib/banniere-noel-fond";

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
 * Cadrage du fond : sur téléphone, l'image 12:5 entière (`contain`) bornée entre 140 et 180 px de haut ;
 * sur PC, l'image remplit toute la largeur du cadre (`cover`), 6:1 tant que le cadre est à 6:1, 14:1
 * au-delà. On refait par le calcul le cadrage du navigateur, avec les valeurs lues dans le CSS et les
 * repères mesurés sur l'image, pour prouver que le titre et Garnet restent visibles et que le panneau
 * « 2 boosters / Jouer » tient dans la zone calme de droite.
 */
describe("bannière de Noël : cadrage", () => {
  const css = readFileSync(
    fileURLToPath(new URL("../components/BanniereNoel.module.css", import.meta.url)),
    "utf8",
  );
  const bloc = (selecteur: string) => {
    const debut = css.indexOf(`\n${selecteur} {`);
    return css.slice(debut, css.indexOf("}", debut));
  };
  /** Règle de `selecteur` dans un bloc @media ou @container. */
  const blocDans = (regle: string, selecteur: string) => {
    for (let r = css.indexOf(`${regle} {\n`); r >= 0; r = css.indexOf(`${regle} {\n`, r + 1)) {
      const fin = css.indexOf("\n}\n", r);
      const debut = css.indexOf(`\n  ${selecteur} {`, r);
      if (debut >= 0 && debut < fin) return css.slice(debut, css.indexOf("}", debut));
    }
    return "";
  };
  const nombre = (texte: string, motif: RegExp) => {
    const m = motif.exec(texte);
    if (!m) throw new Error(`introuvable : ${motif}`);
    return Number(m[1]);
  };
  // hauteur de l'image : clamp(MIN, calc(100cqw * a / b) ou calc(100cqw / r), MAX)
  const HAUTEUR =
    /height:\s*clamp\((\d+)px,\s*calc\(100cqw\s*(?:\*\s*(\d+)\s*)?\/\s*(\d+)\),\s*(\d+)px\)/;
  const lire = (texte: string) => {
    const m = HAUTEUR.exec(texte);
    if (!m) throw new Error("hauteur clamp() de l'image introuvable");
    return { min: Number(m[1]), ratio: Number(m[3]) / Number(m[2] ?? 1), max: Number(m[4]) };
  };
  const mediaUltra = `@media ${BANNIERE_NOEL_MEDIA_ULTRA}`;
  const panneau = "@container (min-width: 1360px)";
  const { min, max, ratio: ratioMobile } = lire(bloc(".media"));
  const ratioLarge = lire(blocDans(`@media ${BANNIERE_NOEL_MEDIA_LARGE}`, ".media")).ratio;
  const ultra = blocDans(mediaUltra, ".cadre");
  const hauteurUltraMin = nombre(ultra, /--h:\s*max\((\d+)px,\s*calc\(100cqw \/ 14\)\)/);
  const cadre = bloc(".cadre");
  const posBande = nombre(cadre, /--pos:\s*([\d.]+);/);
  const posPanneau = nombre(cadre, /--ultra-pos:\s*([\d.]+);/);
  const calmeFin = nombre(cadre, /--calme-fin:\s*([\d.]+);/);
  const largeurPanneau = nombre(blocDans(panneau, ".appel"), /width:\s*([\d.]+)rem/) * 16;
  const { ultra: repUltra, large: repLarge } = BANNIERE_NOEL_REPERES;
  const largeurMin = Number(/(\d+)px/.exec(BANNIERE_NOEL_MEDIA_LARGE)?.[1]);
  const ultraMin = Number(/(\d+)px/.exec(BANNIERE_NOEL_MEDIA_ULTRA)?.[1]);

  /**
   * Cadrage du navigateur pour un écran de `largeurEcran` px (barre de défilement de `barre` px comprise) :
   * cadre, image choisie, taille affichée en `cover` et décalage de son bord gauche (≤ 0).
   */
  const cadrage = (largeurEcran: number, barre = 0) => {
    // marges du contenu : 16 px de chaque côté, 24 px à partir de 1024 px (px-4 / lg:px-6) ;
    // le conteneur mesuré par `cqw` est l'intérieur du cadre, sans sa bordure de 1 px
    const largeur = largeurEcran - (largeurEcran >= 1024 ? 48 : 32) - barre - 2;
    const estUltra = largeurEcran >= ultraMin;
    const ratio = estUltra ? 14 : ratioLarge;
    const hauteur = estUltra
      ? Math.max(hauteurUltraMin, largeur / 14)
      : Math.min(max, Math.max(min, largeur / ratioLarge));
    const pos = estUltra && largeur >= 1360 ? posPanneau : posBande;
    const affichee = Math.max(largeur, hauteur * ratio); // `cover`
    return {
      largeur,
      hauteur,
      reperes: estUltra ? repUltra : repLarge,
      affichee,
      hauteurAffichee: affichee / ratio,
      decalage: pos * (largeur - affichee),
      panneau: largeur >= 1360,
    };
  };
  const ecrans = [1280, 1440, 1920, 2560].flatMap((l) => [
    [l, 0],
    [l, 17],
  ]);

  it("est mesuré sur la largeur du cadre (unités de conteneur)", () => {
    expect(bloc(".conteneur")).toMatch(/container-type:\s*inline-size/);
  });

  it("garde le ratio des images : 12:5 sur téléphone, 6:1 puis 14:1 sur PC", () => {
    expect(ratioMobile).toBeCloseTo(1200 / 500);
    expect(ratioLarge).toBeCloseTo(2400 / 400);
    expect(nombre(bloc(".scene"), /aspect-ratio:\s*(\d+)\s*\/\s*5/)).toBe(12);
    expect(ultra).toMatch(/--l:\s*calc\(var\(--h\) \* 14\)/);
    expect(blocDans(mediaUltra, ".media")).toMatch(/height:\s*var\(--h\)/);
  });

  it("téléphone : image entière ; PC : toute la largeur, sans côtés floutés", () => {
    expect(bloc(".image")).toMatch(/object-fit:\s*contain/);
    const pc = blocDans(`@media ${BANNIERE_NOEL_MEDIA_LARGE}`, ".image");
    expect(pc).toMatch(/object-fit:\s*cover/);
    expect(pc).toMatch(/object-position:\s*calc\(var\(--pos\) \* 100%\) 50%/);
    expect(blocDans(`@media ${BANNIERE_NOEL_MEDIA_LARGE}`, ".flou")).toMatch(/display:\s*none/);
  });

  it("l'image 6:1 n'est prise que quand le cadre est à 6:1 : rien n'en est rogné", () => {
    for (let l = largeurMin; l < ultraMin; l += 1) {
      const c = cadrage(l);
      expect(c.largeur / c.hauteur, `écran ${l}`).toBeCloseTo(6, 5);
      expect(c.affichee).toBeCloseTo(c.largeur, 5);
    }
    expect(cadrage(ultraMin).largeur / hauteurUltraMin).toBeGreaterThan(6);
  });

  it.each(ecrans)("titre et Garnet visibles à %i px (barre de défilement %i px)", (l, barre) => {
    const c = cadrage(l, barre);
    expect(c.hauteur).toBeGreaterThanOrEqual(140);
    expect(c.hauteur).toBeLessThanOrEqual(180);
    // `cover` ne rogne que sur les côtés : la hauteur affichée est celle du cadre
    expect(c.hauteurAffichee).toBeCloseTo(c.hauteur, 5);
    const x = (f: number) => c.decalage + f * c.affichee; // repère → px dans le cadre
    const marge = 8;
    expect(x(c.reperes.garnet[0]), "Garnet coupé à gauche").toBeGreaterThanOrEqual(marge);
    expect(x(c.reperes.titre[1]), "titre coupé à droite").toBeLessThanOrEqual(c.largeur - marge);
  });

  it("plus large que 14:1 (écran 4K) : la hauteur suit, rien n'est rogné en haut ni en bas", () => {
    const c = cadrage(3840);
    expect(c.hauteurAffichee).toBeCloseTo(c.hauteur, 5);
    expect(c.decalage).toBeCloseTo(0, 5);
  });

  it("panneau posé dans la zone calme, entre le sapin et les cadeaux de droite, de 1440 à 2560 px", () => {
    expect(calmeFin).toBe(repUltra.calme[1]);
    expect(repUltra.calme[0]).toBeGreaterThanOrEqual(repUltra.sapin);
    expect(repUltra.calme[1]).toBeLessThan(repUltra.cadeauxDroite);
    expect(blocDans(panneau, ".appel")).toContain(
      "right: max(1rem, calc(100cqw - var(--pos) * (100cqw - var(--l)) - var(--calme-fin) * var(--l)));",
    );
    expect(cadrage(1440).panneau).toBe(true);
    expect(cadrage(1440, 17).panneau).toBe(true);
    expect(cadrage(1400, 17).panneau).toBe(false);
    for (let l = 1440; l <= 2560; l += 8) {
      for (const barre of [0, 17]) {
        const c = cadrage(l, barre);
        if (!c.panneau) continue;
        const droite = Math.max(16, c.largeur - (c.decalage + calmeFin * c.affichee));
        const gauche = c.largeur - droite - largeurPanneau;
        const f = (px: number) => (px - c.decalage) / c.affichee; // px du cadre → repère de l'image
        expect(f(gauche), `écran ${l} : panneau sur le sapin`).toBeGreaterThanOrEqual(
          repUltra.sapin + 16 / c.affichee,
        );
        expect(f(c.largeur - droite), `écran ${l} : panneau sur les cadeaux`).toBeLessThanOrEqual(
          repUltra.calme[1] + 1e-9,
        );
      }
    }
  });

  it("téléphone : bande sous l'image d'environ 38 px (deux lignes serrées, bouton compact)", () => {
    const appel = bloc(".appel");
    const padding = nombre(appel, /padding:\s*([\d.]+)rem/) * 16;
    const bouton = nombre(bloc(".jouer"), /height:\s*([\d.]+)rem/) * 16;
    const ligne = bloc(".ligne");
    const texte =
      2 * nombre(ligne, /font-size:\s*([\d.]+)rem/) * 16 * nombre(ligne, /line-height:\s*([\d.]+)/);
    const bande = 2 * padding + Math.max(bouton, texte) + 1; // + bordure du haut
    expect(bande).toBeGreaterThanOrEqual(36);
    expect(bande).toBeLessThanOrEqual(40);
  });

  it("propose le fond en WebP 1x et 2x : ultra, large et mobile", () => {
    expect(BANNIERE_NOEL_IMAGES.ultra).toEqual([
      "/event/noel-2026/banniere-v3-ultra-1x.webp 2800w",
      "/event/noel-2026/banniere-v3-ultra.webp 5600w",
    ]);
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

/* Fichiers du fond : v2 (variante B) large et mobile, v3 ultra (14:1), en WebP 2x et 1x. */
const FICHIERS_V2 = [
  ["banniere-v2-large.webp", 2400, 400],
  ["banniere-v2-large-1x.webp", 1200, 200],
  ["banniere-v2-mobile.webp", 1200, 500],
  ["banniere-v2-mobile-1x.webp", 600, 250],
] as const;
const FICHIERS_V3 = [
  ["banniere-v3-ultra.webp", 5600, 400],
  ["banniere-v3-ultra-1x.webp", 2800, 200],
] as const;
const chemin = (nom: string) =>
  fileURLToPath(new URL(`../public/event/noel-2026/${nom}`, import.meta.url));

describe("bannière de Noël : fichiers du fond", () => {
  it.each(FICHIERS_V2)("%s mesure %i × %i", (nom, largeur, hauteur) => {
    expect(existsSync(chemin(nom)), nom).toBe(true);
    expect(tailleWebp(readFileSync(chemin(nom)))).toEqual([largeur, hauteur]);
  });

  it.each(FICHIERS_V3)("%s mesure %i × %i", (nom, largeur, hauteur) => {
    expect(existsSync(chemin(nom)), nom).toBe(true);
    expect(tailleWebp(readFileSync(chemin(nom)))).toEqual([largeur, hauteur]);
  });
});
