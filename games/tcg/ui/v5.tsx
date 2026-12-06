import type { CSSProperties, ReactNode } from "react";
import { type CardData, font } from "./cards";
import { PremiumArt } from "./premium";
import { ImageCost, ImagePower, SNAP_FINISH_LABELS, type SnapFinish } from "./snap";
import { GlowPoints } from "./GlowPoints";
import { Art, fill, Layer, R, Shell } from "./v2";
import { effectTextSize, FOOTER_GAP, footerFontSize } from "./card-fit";
import { effectPlace, isRetiredEffect } from "./effect-places";
import { FrameRing, type RingSpec } from "./frame-ring";
import { artDrawnBelow, stackImageEffects } from "./effect-layering";
import { VisualEffectLayer } from "./visual-effects";
import {
  BADGE,
  cardBackground,
  FRAME_THIN,
  panelStyle,
  SIDE,
  TEXT,
  TITLE,
  type TopLayout,
  type TopStyle,
  TYPE,
  windowBox,
  windowRelief,
} from "./v4";

/*
 * Cinquième vague : on affine le gagnant de la quatrième, le 65 (titre en bandeau, encadrés
 * ardoise, puissance en bas), avec le cadre fin du 66. Une carte normale et une full art.
 *
 * Changements par rapport au 65 :
 * - le bandeau du titre est au même plan que la bordure et glisse dessous : il épouse le cadre
 *   au pixel près, coins compris ;
 * - l'effet en haut de l'encadré, la description en italique, un peu plus petite, en bas ;
 * - pas de symbole d'édition : la rareté se verra à la bordure et aux effets ;
 * - en pied de carte, le numéro et la rareté, avec des étoiles à partir de la légendaire
 *   (1 pour la légendaire, 2 pour la SR, 3 pour la SSR) ;
 * - le cadre prend la couleur de la rareté (`RARITY_FRAME`), uni et sans effet de lumière d'un
 *   côté, pour une épaisseur égale tout autour ;
 * - bandeau court (n°70) : titre à la hauteur du mana, centré sur toute la largeur de la carte.
 *
 * Le 65 et le 66 gardent leur rendu (`ui/v4.tsx`) : seules des exportations y ont été ajoutées.
 */

/**
 * Raretés des cartes du jeu : celles des anciennes planches (`SnapFinish`), plus l'épique, entre
 * la rare et la légendaire.
 */
export type CardFinish = SnapFinish | "epic";
const FINISH_LABELS: Record<CardFinish, string> = { ...SNAP_FINISH_LABELS, epic: "Épique" };
/** Rareté abrégée du pied des vraies cartes. */
const FINISH_SHORT: Record<CardFinish, string> = {
  common: "C",
  uncommon: "PC",
  rare: "R",
  epic: "E",
  legendary: "L",
  sr: "SR",
  ssr: "SSR",
};

const STYLE: TopStyle = { window: "creusee", panel: "ardoise", title: "bandeau", thin: true };
const FRAME = FRAME_THIN;
/**
 * Couleur du cadre selon la rareté : c'est elle qui montre la rareté. Teintes unies (ou dégradé
 * conique centré, pour la SR et la SSR) : le cadre a la même épaisseur apparente sur ses quatre
 * côtés, là où un dégradé en biais assombrissait le bord droit.
 */
export const RARITY_FRAME: Record<CardFinish, string> = {
  common: "#a7aebb",
  uncommon: "#3dbb78",
  rare: "#4688f0",
  epic: "#9b55ec",
  legendary: "#e0ac34",
  sr: "conic-gradient(from 0deg at 50% 50%, #b0063a, #6d0026, #e0003c, #6d0026, #b0063a)",
  ssr: "conic-gradient(from 0deg at 50% 50%, #ff6ab5, #ffd36a, #7dffb0, #6ad5ff, #b88bff, #ff6ab5)",
};
/** Cadre animé selon la rareté : SSR = deux comètes d'énergie (`SsrComets`), SR = carmin étoilé d'or (`SrCarmine`). */
/**
 * Raretés qui ont une aura simple (lueur fixe autour de la carte, `.tcg-aura`, sans animation) : épique très
 * légère, légendaire, SR, SSR. Commune, peu commune et rare n'en ont pas.
 */
export const CARD_AURA_FINISHES: readonly CardFinish[] = ["epic", "legendary", "sr", "ssr"];

export const FRAME_MOTION: Partial<Record<CardFinish, FrameMotion>> = {
  sr: "carmine",
  ssr: "comets",
};
/** Liseré clair, le même tout autour du cadre (aucun effet de lumière venant d'un côté). */
const FRAME_EDGE = "inset 0 0 0 1px rgb(255 255 255 / 0.45)";

/** Étoiles de rareté : aucune jusqu'à la rare, puis une par palier. */
export const RARITY_STARS: Record<CardFinish, number> = {
  common: 0,
  uncommon: 0,
  rare: 0,
  epic: 0,
  legendary: 1,
  sr: 2,
  ssr: 3,
};

/**
 * Forme du bandeau du titre autour du mana (le n°67 est « plein ») :
 * - plein : tout le haut de la carte ; un coin du bandeau dépasse sous le mana, à gauche ;
 * - echancre : creusé en arc autour du mana, avec un liseré ; rien à gauche du mana ;
 * - serti : le mana est serti dans un anneau du métal de la bordure, qui recouvre le coin ;
 * - court : bandeau moins haut, le mana déborde en dessous ;
 * - aucun : pas de bandeau, le titre est posé sur la carte.
 */
export type BandShape = "plein" | "echancre" | "serti" | "court" | "aucun";

/** Centre et rayon du rond du mana (`Cost` réduit de `BADGE`, posé à -2 px du coin). */
const MANA = { x: -2 + 34 * BADGE, y: -2 + 33 * BADGE, r: 29.75 * BADGE };
/**
 * Fenêtre d'illustration de la carte normale avec le bandeau court (cartes du jeu) : collée au
 * trait sous le titre et pleine largeur contre la bordure ; en bas au même endroit qu'avant
 * (y = 232). Coins droits.
 */
export const FINAL_ART = {
  top: 46,
  height: 186,
  inset: FRAME_THIN,
  width: 300 - 2 * FRAME_THIN,
} as const;

/**
 * Encadrés de la carte retenue (bandeau du titre, ligne de type, effet) : l'ardoise, plus
 * transparente en full art pour laisser voir l'illustration.
 */
/**
 * Contour du texte posé directement sur l'illustration (full art sans encadrés) : lisible sur
 * n'importe quel fond, clair ou sombre.
 */
const TEXT_OUTLINE =
  "1px 0 0 #05060c, -1px 0 0 #05060c, 0 1px 0 #05060c, 0 -1px 0 #05060c, 1px 1px 0 #05060c, -1px -1px 0 #05060c, 1px -1px 0 #05060c, -1px 1px 0 #05060c, 0 2px 6px rgb(0 0 0 / 0.9)";
/** Même contour pour le titre en dégradé (une ombre de texte le noircirait). */
const TITLE_OUTLINE =
  "drop-shadow(1px 0 0 #05060c) drop-shadow(-1px 0 0 #05060c) drop-shadow(0 1px 0 #05060c) drop-shadow(0 -1px 0 #05060c) drop-shadow(0 2px 4px rgb(0 0 0 / 0.8))";

function finalPanel(card: CardData, layout: TopLayout, bare = false): CSSProperties {
  const style = panelStyle(card, STYLE.panel, layout);
  if (bare && layout === "fullart") {
    return {
      ...style,
      background: "transparent",
      boxShadow: "none",
      backdropFilter: "none",
      color: "#fff",
      textShadow: TEXT_OUTLINE,
    };
  }
  return layout === "fullart"
    ? { ...style, background: "rgb(30 34 44 / 0.35)", backdropFilter: "blur(3px)" }
    : style;
}

/** Rayon de l'échancrure (4 px d'écart autour du mana) et de l'anneau serti. */
const NOTCH = MANA.r + 4.5;
const SOCKET = 34.5;

/**
 * Bandeau du titre : au plan de la bordure, dessiné juste avant elle, et prolongé de 2 px sous le
 * métal. Le bord visible est donc celui de la bordure elle-même.
 */
function Band({
  card,
  layout,
  shape,
  bare = false,
}: {
  card: CardData;
  layout: TopLayout;
  shape: BandShape;
  /** Full art sans encadrés : pas de bandeau, le titre seul avec son contour. */
  bare?: boolean;
}) {
  const plain = bare && layout === "fullart";
  const under = 2;
  const left = FRAME - under;
  const top = FRAME - under;
  if (shape === "aucun") {
    return (
      <Layer
        z={30}
        style={{
          left: TITLE.inset,
          right: TITLE.inset,
          top: TITLE.top,
          height: TITLE.height,
          display: "grid",
          placeItems: "center",
          color: "#f4f1ea",
          textShadow: "0 1px 3px rgb(0 0 0 / 0.9), 0 0 10px rgb(0 0 0 / 0.6)",
        }}
      >
        <FitTitle title={card.title} width={300 - 2 * TITLE.inset} />
      </Layer>
    );
  }
  const cut = shape === "echancre" ? NOTCH : shape === "serti" ? SOCKET : 0;
  // Centre du mana dans le repère du bandeau.
  const cx = MANA.x - left;
  const cy = MANA.y - top;
  const mask = cut
    ? `radial-gradient(circle at ${cx}px ${cy}px, transparent ${cut}px, #000 ${cut + 0.5}px)`
    : undefined;
  const short = shape === "court";
  const height = (short ? 46 : TITLE.top + TITLE.height) - top;
  return (
    <Layer
      z={10}
      style={{
        left,
        right: left,
        top,
        height,
        display: "grid",
        placeItems: "center",
        // Bandeau court : le titre se centre sur toute la largeur de la carte, avec la même marge
        // des deux côtés pour ne jamais passer sous le mana, à la hauteur du centre du mana.
        padding: short
          ? `${FRAME - top}px ${Math.round(MANA.x + MANA.r) + 2 - left}px 0`
          : `0 ${TITLE.inset - left}px`,
        overflow: "hidden",
        ...finalPanel(card, layout, bare),
        // Contour du titre sans bandeau : chaîne de drop-shadow gardée (étape 5 : en ombres de
        // texte, le contour autour du halo n'était pas le même ; full art sans encadrés seulement).
        ...(plain ? { textShadow: "none", filter: TITLE_OUTLINE } : null),
        border: 0,
        borderBottom: plain ? 0 : "1px solid rgb(255 255 255 / 0.14)",
        borderRadius: `${R - left}px ${R - left}px 0 0`,
        WebkitMaskImage: mask,
        maskImage: mask,
      }}
    >
      {shape === "echancre" && (
        // Liseré le long de l'arc, comme le bord bas du bandeau.
        <div
          aria-hidden
          style={{
            position: "absolute",
            left: cx - cut - 1,
            top: cy - cut - 1,
            width: 2 * (cut + 1),
            height: 2 * (cut + 1),
            borderRadius: "50%",
            border: "1px solid rgb(255 255 255 / 0.22)",
          }}
        />
      )}
      <FitTitle
        title={card.title}
        width={300 - 2 * (short ? Math.round(MANA.x + MANA.r) + 2 : TITLE.inset)}
      />
    </Layer>
  );
}

/**
 * Cadres animés (choisis par l'utilisateur le 22/11) : une lumière fait le tour du cadre.
 * - SSR « SSR-2 » : deux comètes d'énergie à cœur blanc (traînes cyan et violette, tête rose)
 *   sur le cadre RGB, 2,6 s par tour, avec une lueur qui déborde un peu hors de la carte.
 * - SR « SR-2 » (carmin étoilé d'or) : un carmin vif tourne (3,2 s), des éclats dorés
 *   scintillent tout autour et un halo carmin respire autour de la carte.
 *
 * Fluidité (cible : 60 im/s dans Firefox) : rien ne tourne et rien n'est masqué. Le cadre est
 * fait de 4 bandes droites, une par bord (`overflow: hidden`, découpe rapide), tournées le long
 * de leur bord ; dans chacune, le même dégradé de période `period` défile (translation seule),
 * décalé de la longueur des bords déjà parcourus : la lumière passe d'un bord à l'autre sans
 * saut. (Un disque conique qui tourne dans les bandes tombait à ~20 im/s par carte, Firefox
 * invisible ; un anneau masqué, à ~14.) Les angles intérieurs arrondis ne sont pas traversés :
 * on y voit la couleur fixe du cadre (`RARITY_FRAME`), de la même teinte.
 *
 * Étape 6 de la refonte : le coût est le NOMBRE d'éléments animés par carte (Chrome GPU, planche
 * de 40 SSR : 8 bandes 29-33 im/s, 4 bandes 47-54, 1 bande 60 ; ni la découpe arrondie ni la forme
 * de l'animation n'y changent rien). La lueur extérieure de la SSR n'a donc plus ses 4 bandes à
 * elle : chaque bande de bord porte les deux, lueur (les `out` px du dehors, couleurs à 45 %) et
 * lumière du cadre, et une seule découpe en chemin garde les formes d'avant (`frameRunClip`).
 */
/** Points d'un arc de cercle (centre `cx`,`cy`, rayon `r`), de l'angle `a0` à `a1` (degrés). */
function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, steps = 8): string[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)}px ${(cy + r * Math.sin(a)).toFixed(2)}px`;
  });
}
/**
 * Découpe exacte d'une bande du cadre, dans son repère (le long de +x, bord extérieur en y = 0,
 * boîte de `len + 2 * out` × `out + R`) : la part de l'anneau du cadre (et de la lueur de la SSR,
 * `out` px dehors) entre les diagonales de ses deux coins. Même forme que `frameRunClip`, mais posée
 * sur la bande elle-même : la lumière animée (calque du compositeur) sortait de la découpe d'un
 * parent plus haut, et montrait un coin carré pendant qu'elle tournait (vu par l'utilisateur, 27/11).
 */
export function bandClip(len: number, out: number, thick: number = FRAME): string {
  const c = out + R;
  const L = len + 2 * out;
  const ri = R - thick;
  const k = Math.SQRT1_2;
  // Lueur (SSR) : elle naît au bout de l'arrondi de la carte (épaisseur 0) et prend toute son
  // épaisseur `out` sur 2 × `out` px, en biseau. Avant, un arc de rayon R + out la prolongeait au-dessus
  // du coin arrondi : fin croissant de lueur hors de l'arrondi (vu par l'utilisateur, 27/11).
  const start = [
    // coin de départ : diagonale, arc du bord de la carte, (lueur : biseau jusqu'à son épaisseur)
    `${(c - R * k).toFixed(2)}px ${(c - R * k).toFixed(2)}px`,
    ...arcPoints(c, c, R, 225, 270).slice(1),
    ...(out ? [`${c + 2 * out}px 0px`] : []),
  ];
  const end = [...(out ? [`${L - c - 2 * out}px 0px`] : []), ...arcPoints(L - c, c, R, 270, 315)];
  const inner = [...arcPoints(L - c, c, ri, 315, 270), ...arcPoints(c, c, ri, 270, 225)];
  // Diagonales poussées de 0,75 px vers le coin : les deux bandes s'y chevauchent d'un trait, sinon
  // l'anticrénelage de leurs bords laisse un fil sombre sur la diagonale (même teinte des deux côtés).
  const push = (pt: string | undefined, dx: number) => {
    const [x = "0", y = "0"] = (pt ?? "").replace(/px/g, "").split(" ");
    return `${(Number(x) + dx).toFixed(2)}px ${y}px`;
  };
  start[0] = push(start[0], -0.75);
  inner[inner.length - 1] = push(inner.at(-1), -0.75);
  end[end.length - 1] = push(end.at(-1), 0.75);
  inner[0] = push(inner[0], 0.75);
  return `polygon(${[...start, ...end, ...inner].join(", ")})`;
}
/**
 * Recalage de la lumière aux coins : deux bandes se rejoignent sur la diagonale du coin, où la
 * phase de l'une monte quand celle de l'autre descend (saut de teinte visible, 27/11). Chaque bande
 * reprend la phase de la précédente au milieu de l'anneau sur la diagonale (à `CORNER_T` px du coin,
 * ≈ R - (R + rayon intérieur) / 2 × √½ = 8,9) : le tour de lumière compte 2 × CORNER_T de moins
 * par coin. Tour entier : FRAME_LOOP px (1368), période des dégradés (SSR 1368, SR la moitié).
 */
export const CORNER_T = 9;
/** 2 × (W + H) - 8 × CORNER_T (W et H sont définis plus bas ; test rendu/coins.rendu.test.tsx). */
export const FRAME_LOOP = 1368;
type FrameMotion = "comets" | "carmine";
/** Les 4 bords dans le sens horaire : coin de départ, angle, longueur (W et H sont définis plus bas). */
function frameEdges(): [x: number, y: number, rot: number, len: number][] {
  return [
    [0, 0, 0, W],
    [W, 0, 90, H],
    [W, H, 180, W],
    [0, H, 270, H],
  ];
}
function FrameRun({
  light,
  period,
  seconds,
  out = 0,
}: {
  /** Classe du dégradé (`tcg-frame-run__light--…`). */
  light: string;
  /** Période du dégradé, en px de tour de cadre (1440 = un tour). */
  period: number;
  /** Durée pour parcourir une période. */
  seconds: number;
  /** Lueur hors de la carte, de `out` px, portée par la même bande (dégradé du dessus, à 45 %). */
  out?: number;
}) {
  let along = 0;
  // Avec lueur : 2 fonds superposés dans la bande, la lueur sur les `out` px du dehors, la lumière
  // du cadre sur les `thick` px suivants (même phase : le décalage est compté depuis le coin de la
  // lueur, comme l'étaient les 2 jeux de bandes).
  const background = out
    ? {
        backgroundSize: `${period}px ${out}px, ${period}px ${R}px`,
        backgroundPosition: `0 0, 0 ${out}px`,
      }
    : { backgroundSize: `${period}px 100%` };
  return frameEdges().map(([x, y, rot, len]) => {
    const shift = (((along - out) % period) + period) % period;
    along += len - 2 * CORNER_T;
    return (
      // Bande d'un bord : posée au coin, tournée vers son bord (une seule boîte qui découpe ; avant
      // l'étape 4, une boîte tournée vide contenait la boîte qui découpe, même géométrie).
      <div
        key={rot}
        className="tcg-frame-run__cut"
        style={{
          left: x + out,
          top: y + out,
          width: len + 2 * out,
          // Épaisseur R : la bande couvre tout l'angle arrondi du cadre, et ses deux bouts sont
          // coupés en biais (45°, de l'angle de la carte vers l'intérieur) : chaque coin est partagé
          // par ses deux bandes le long de sa diagonale, sans recouvrement. Avant (épaisseur `thick`,
          // bouts droits), la lumière s'arrêtait dans l'angle sur des lignes droites et deux bandes
          // s'y recouvraient : petit carré aux coins (vu par l'utilisateur, 27/11 ; test
          // rendu/coins.rendu.test.tsx). La découpe du cadre (`frameRunClip`) garde l'anneau.
          height: out + R,
          clipPath: bandClip(len, out),
          transform: `rotate(${rot}deg) translate(${-out}px, ${-out}px)`,
        }}
      >
        <div
          className={`tcg-frame-run__light ${light}`}
          // Le décalage du bord est porté par `left` (fixe) : l'animation n'a plus de var() à
          // résoudre à chaque image, elle fait glisser la bande d'une période (classe du
          // dégradé). Largeur juste suffisante : de -période à 0, la bande couvre toujours le bord.
          style={{
            left: -period - shift,
            width: len + 2 * out + period + shift,
            ...background,
            animationDuration: `${seconds}s`,
          }}
        />
      </div>
    );
  });
}
/** Contour d'un rectangle arrondi (décalé de `o`, rayon `r`), sens horaire. */
const roundRect = (o: number, r: number, w: number, h: number) =>
  `M${o + r},${o}H${o + w - r}A${r},${r} 0 0 1 ${o + w},${o + r}V${o + h - r}` +
  `A${r},${r} 0 0 1 ${o + w - r},${o + h}H${o + r}A${r},${r} 0 0 1 ${o},${o + h - r}` +
  `V${o + r}A${r},${r} 0 0 1 ${o + r},${o}Z`;
/** Même contour en sens inverse : avec la règle « nonzero », il retire sa zone. */
const roundRectBack = (o: number, r: number, w: number, h: number) =>
  `M${o + r},${o}A${r},${r} 0 0 0 ${o},${o + r}V${o + h - r}` +
  `A${r},${r} 0 0 0 ${o + r},${o + h}H${o + w - r}A${r},${r} 0 0 0 ${o + w},${o + h - r}` +
  `V${o + r}A${r},${r} 0 0 0 ${o + w - r},${o}Z`;
/**
 * Découpe des bandes du cadre (boîte agrandie de `out` px de chaque côté pour la lueur de la SSR) :
 * l'ancienne boîte de la lueur (rayon R + out) moins le rectangle de la carte, plus la carte
 * arrondie (rayon R), moins l'intérieur du cadre arrondi (épaisseur `thick`, rayon R - thick).
 * Sans ce dernier retrait, le bord intérieur droit des bandes débordait dans l'angle intérieur
 * arrondi du cadre : petit carré de lumière aux coins (vu par l'utilisateur, 27/11).
 * Règle « nonzero » : contours dans le sens horaire, rectangle et intérieur en sens inverse.
 */
export function frameRunClip(out: number, thick: number = FRAME): string {
  const inner = roundRectBack(out + thick, R - thick, W - 2 * thick, H - 2 * thick);
  if (!out) return `path("${roundRect(0, R, W, H)}${inner}")`;
  const outer = roundRect(0, R + out, W + 2 * out, H + 2 * out);
  const card = `M${out},${out}V${out + H}H${out + W}V${out}Z`;
  return `path("${outer}${card}${roundRect(out, R, W, H)}${inner}")`;
}
const SSR_GLOW = 4;
function SsrComets() {
  return (
    <div
      aria-hidden
      className="tcg-frame-run tcg-frame-run--glow tcg-strate-cadre"
      style={{ inset: -SSR_GLOW, clipPath: frameRunClip(SSR_GLOW) }}
    >
      <FrameRun
        light="tcg-frame-run__light--comets"
        period={FRAME_LOOP}
        seconds={2.6}
        out={SSR_GLOW}
      />
    </div>
  );
}
/**
 * Éclats dorés de la SR-2 : [x, y, taille, départ (s), durée (s)], posés sur le cadre. Source de
 * l'image pré-calculée (`games/tcg/scripts/eclats-sr-sprite.mjs` relit ce tableau) : la carte ne
 * les dessine plus un par un.
 */
export const SR_SPARKS: [number, number, number, number, number][] = [
  [86.1, 3.5, 9, -0.27, 2.36],
  [131.4, 3.5, 12, -0.75, 2.21],
  [222.9, 3.5, 9, -3.0, 2.64],
  [296.5, 84.9, 12, -1.63, 2.44],
  [296.5, 148.0, 9, -2.61, 2.36],
  [296.5, 295.7, 12, -1.27, 2.88],
  [296.5, 342.4, 9, -0.71, 2.02],
  [258.4, 416.5, 9, -1.53, 2.36],
  [144.2, 416.5, 9, -2.99, 2.45],
  [50.4, 416.5, 12, -2.37, 2.35],
  [3.5, 322.5, 12, -0.48, 2.75],
  [3.5, 240.5, 12, -1.96, 2.25],
  [3.5, 170.4, 12, -1.5, 2.83],
  [3.5, 64.2, 12, -2.7, 2.46],
];
/**
 * Cadre de la SR-2 : liseré carmin qui court, et ses 14 éclats dorés en une image animée
 * pré-calculée (`/tcg/eclats-sr.png`, planche de 30 vues sur 2,4 s,
 * `games/tcg/scripts/eclats-sr-sprite.mjs`) qui avance par paliers (`steps`) : 1 animation par
 * carte au lieu de 14 (choix de l'utilisateur au banc d'essai, 27/11/2026).
 */
function SrCarmine() {
  return (
    <>
      <div
        aria-hidden
        className="tcg-frame-run tcg-strate-cadre"
        style={{ clipPath: frameRunClip(0) }}
      >
        <FrameRun light="tcg-frame-run__light--carmine" period={FRAME_LOOP / 2} seconds={3.2} />
      </div>
      <div aria-hidden className="tcg-sr-spark-sprite" />
    </>
  );
}

/** Anneau de métal autour du mana, du métal de la bordure, rogné à la forme de la carte. */
function Socket({ finish }: { finish: CardFinish }) {
  return (
    <Layer z={10} style={{ ...fill, borderRadius: R, overflow: "hidden", pointerEvents: "none" }}>
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: MANA.x - SOCKET,
          top: MANA.y - SOCKET,
          width: 2 * SOCKET,
          height: 2 * SOCKET,
          borderRadius: "50%",
          background: RARITY_FRAME[finish],
          boxShadow: `${FRAME_EDGE}, 0 0 0 1.5px rgb(0 0 0 / 0.7)`,
        }}
      />
    </Layer>
  );
}

/**
 * Largeur moyenne d'un caractère du titre (Rajdhani gras en majuscules, espacement compris), en
 * fraction de sa taille.
 */
const TITLE_CHAR = 0.6;
const TITLE_SIZE = { max: 17, min: 13, twoLines: 12 } as const;

/**
 * Titre qui tient dans sa place : la taille baisse avec la longueur (jusqu'à 13 px), puis le titre
 * passe sur deux lignes, un peu plus petit. Estimé d'après le nombre de caractères, pour que le
 * rendu serveur soit déjà le bon.
 */
function FitTitle({ title, width }: { title: string; width: number }) {
  const fits = (size: number) => title.length * TITLE_CHAR * size <= width;
  let size: number = TITLE_SIZE.max;
  while (!fits(size) && size > TITLE_SIZE.min) size -= 0.5;
  const twoLines = !fits(size);
  if (twoLines) {
    // Sur deux lignes : la taille qui fait tenir le titre en deux largeurs, bornée.
    size = Math.max(
      TITLE_SIZE.twoLines,
      Math.min(15, Math.floor(((2 * width) / (title.length * TITLE_CHAR)) * 2) / 2),
    );
  }
  return (
    // Halo cyan : ombres de texte d'une copie du titre
    // posée dessous (`.tcg-title::before`, même boîte de grille), plus de filtre `drop-shadow`
    // (étape 5). Sur le titre lui-même, une ombre de texte passerait sur le dégradé et le noircirait.
    <span
      className="tcg-title"
      data-title={title}
      style={{
        // Même police que « POTOMON » au dos de la carte, en majuscules.
        fontFamily: font("rajdhani", "Rajdhani, sans-serif"),
        fontWeight: 700,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        // Effet de « POTOMON » au dos : italique, dégradé blanc → cyan, halo cyan.
        fontStyle: "italic",
        fontSize: size,
        lineHeight: twoLines ? 1.1 : 1.2,
        textAlign: "center",
        maxWidth: "100%",
        display: "grid",
        ["--tcg-title-lines" as string]: twoLines ? 2 : 1,
      }}
    >
      <span
        style={{
          gridArea: "1 / 1",
          backgroundImage: "linear-gradient(180deg, #ffffff 30%, #67e8f9 100%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          // L'italique penche à droite : un peu d'air pour ne pas couper la dernière lettre.
          paddingInline: "0.15em",
          overflow: "hidden",
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: twoLines ? 2 : 1,
          wordBreak: "break-word",
        }}
      >
        {title}
      </span>
    </span>
  );
}

/**
 * Pied de carte : set et numéro, rareté et ses étoiles (collées), AA, puis « idée de … ». La taille
 * du texte s'adapte (`footerFontSize`) pour que tout tienne, auteur compris, sans rien couper.
 */
function Footer({
  card,
  finish,
  game,
}: {
  card: CardData;
  finish: CardFinish;
  /** Pied des vraies cartes : rareté abrégée, puis « idée de … ». */
  game: boolean;
}) {
  const stars = RARITY_STARS[finish];
  const serial = card.serial ?? "—";
  const rarity = game ? FINISH_SHORT[finish] : FINISH_LABELS[finish];
  const author = game ? card.author : undefined;
  const size = footerFontSize({ serial, rarity, stars, altArt: !!card.altArt, author });
  const dot = (
    <span aria-hidden style={{ opacity: 0.5 }}>
      ·
    </span>
  );
  return (
    <Layer
      z={20}
      style={{
        left: SIDE + 4,
        right: 70,
        bottom: 15,
        display: "flex",
        alignItems: "center",
        gap: FOOTER_GAP,
        fontFamily: font("franklin", "sans-serif"),
        fontSize: size,
        letterSpacing: 0.3,
        color: "#d8d2c4",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{serial}</span>
      {dot}
      {/* Rareté et étoiles dans un seul bloc : jamais séparées. */}
      <span
        title={game ? FINISH_LABELS[finish] : undefined}
        style={{ display: "inline-flex", alignItems: "center", gap: 2 }}
      >
        {rarity}
        {stars > 0 && (
          <span
            role="img"
            aria-label={`${stars} étoile${stars > 1 ? "s" : ""}`}
            style={{
              color: "#ffd66b",
              fontSize: size + 1,
              letterSpacing: 1,
              textShadow: "0 0 4px rgb(255 190 60 / 0.7)",
            }}
          >
            {"★".repeat(stars)}
          </span>
        )}
      </span>
      {card.altArt && (
        // Alt Art : mention après la rareté, quelle qu'elle soit.
        <span
          title="Alt Art"
          style={{
            padding: "0 3px",
            borderRadius: 2,
            fontWeight: 800,
            fontSize: size,
            letterSpacing: 0.5,
            lineHeight: `${Math.round(size + 3)}px`,
            color: "#1d1607",
            background: "linear-gradient(135deg, #fff3b8, #f2c24f 45%, #fff6cf 60%, #d9a52e)",
            boxShadow: "0 0 4px rgb(255 205 90 / 0.8)",
          }}
        >
          AA
        </span>
      )}
      {author && (
        <>
          {dot}
          <span>idée de {author}</span>
        </>
      )}
    </Layer>
  );
}

/**
 * Carte de la cinquième vague, en carte normale ou full art. `finish` ne change que le pied de
 * carte : les effets de rareté se votent à part.
 */
/** Facettes d'une gemme octogonale, comme au dos (`CardBack`). */
const GEM_OUTER = "-3.1,-7.5 3.1,-7.5 7.5,-3.1 7.5,3.1 3.1,7.5 -3.1,7.5 -7.5,3.1 -7.5,-3.1";
const GEM_TABLE = "-1.5,-3.6 1.5,-3.6 3.6,-1.5 3.6,1.5 1.5,3.6 -1.5,3.6 -3.6,1.5 -3.6,-1.5";

function Gem({ x, y, color }: { x: number; y: number; color: "c" | "p" }) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.62)`}>
      <polygon
        points={GEM_OUTER}
        fill={`url(#tcg-back-gem-${color})`}
        stroke="url(#tcg-back-gold)"
        strokeWidth={1.4}
      />
      <polygon points={GEM_TABLE} fill="#fff" fillOpacity={0.3} />
    </g>
  );
}

/** Plaque d'angle dorée du dos, dans le coin haut gauche (les autres en miroir). */
const CORNER = "0,48 0,22 22,0 48,0 40,7 24,7 7,24 7,40";
const W = 300;
const H = 420;

/**
 * Cadre repris du dos de la carte, posé sur la bordure de rareté : filet doré, plaques d'angle dorées, gemmes cyan (haut) et magenta (bas) dans les coins libres (le coût et
 * la puissance couvrent les deux autres). La plaque du haut et son losange restent au dos. Le
 * polissage en diagonale (soft-light) est cuit dans l'image du cadre (`FrameRing polish`, étape 5) :
 * il ne passe plus sur les lumières SR/SSR, qui n'ont plus de fusion au-dessus d'elles.
 */
function BackStyleFrame({ refined = false }: { refined?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${W} ${H}`}
      style={{ ...fill, width: "100%", height: "100%", overflow: "visible" }}
    >
      {/* Filet doré le long du bord intérieur. */}
      <rect
        // Carte du jeu : le filet chevauche le bord du cadre de couleur (aucun jour entre les deux).
        x={FRAME + (refined ? 0.25 : 0.75)}
        y={FRAME + (refined ? 0.25 : 0.75)}
        width={W - 2 * FRAME - (refined ? 0.5 : 1.5)}
        height={H - 2 * FRAME - (refined ? 0.5 : 1.5)}
        rx={R - FRAME - (refined ? 0.25 : 0.75)}
        fill="none"
        stroke="url(#tcg-back-gold)"
        strokeWidth={1.5}
      />
      {/* Carte du jeu : ni plaques d'angle dorées, ni gemmes dans les coins. */}
      {!refined && (
        <>
          <g fill="url(#tcg-back-gold)" stroke="rgb(0 0 0 / 0.45)" strokeWidth={0.6}>
            <polygon points={CORNER} />
            <polygon points={CORNER} transform={`translate(${W} 0) scale(-1 1)`} />
            <polygon points={CORNER} transform={`translate(0 ${H}) scale(1 -1)`} />
            <polygon points={CORNER} transform={`translate(${W} ${H}) scale(-1 -1)`} />
          </g>
          <g filter="url(#tcg-back-glow)">
            <Gem x={W - 13} y={13} color="c" />
            <Gem x={13} y={H - 13} color="p" />
          </g>
        </>
      )}
    </svg>
  );
}

/** Or des filets des encadrés : reflets le long du bord, comme le cadre du dos. */
const PANEL_GOLD =
  "linear-gradient(100deg, #8a5a14 0%, #fde68a 22%, #e0a93a 45%, #fff3c4 68%, #9a6418 100%)";

/**
 * Filets très fins des encadrés (ligne de type, effet) dans le style du dos : un filet doré de
 * 1 px à la place de la bordure, doublé à l'intérieur d'un liseré cyan à peine visible.
 */
function trimRing(h: number): RingSpec {
  return { background: PANEL_GOLD, width: 1, radius: 8, w: W - 2 * SIDE, h, segments: 48 };
}
const TEXT_HEIGHT = H - TEXT.top - TEXT.bottom;

/**
 * Anneaux à dégradé des cartes, pré-dessinés en images (bloc généré de tcg.css) : cadres SR et SSR,
 * filets des deux encadrés. Un anneau à dégradé absent de cette liste n'a pas d'image.
 */
export const PREDRAWN_RINGS: RingSpec[] = [
  // Cadres de toutes les raretés, polissage du dos cuit dans l'image (étape 5).
  ...Object.values(RARITY_FRAME).map((background) => ({ background, width: FRAME, polish: true })),
  trimRing(TYPE.height),
  trimRing(TEXT_HEIGHT),
];

function PanelTrim({ h }: { h: number }) {
  return (
    <div className="tcg-strate-filets" style={{ display: "contents" }}>
      {/* Filet dessiné (pas un calque troué par clip-path, qui se peignait parfois plein : aplat
          doré), pré-dessiné en image : un seul élément. */}
      <FrameRing {...trimRing(h)} />
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 1.5,
          borderRadius: 6.5,
          border: "0.5px solid rgb(103 232 249 / 0.3)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

export function FinalCard({
  card,
  layout,
  finish = "common",
  band = "plein",
  typeLine,
  gameFooter = false,
  visualEffects = [],
  refined = false,
  hoverHalo = false,
  pacedEffects,
}: {
  card: CardData;
  layout: TopLayout;
  finish?: CardFinish;
  band?: BandShape;
  /** Ligne de type des vraies cartes (« Instrument — Grenouilles ») ; par défaut « Créature — tag ». */
  typeLine?: string;
  /** Pied des vraies cartes (rareté abrégée, auteur de l'idée) ; les propositions notées gardent le leur. */
  gameFooter?: boolean;
  /** Effets visuels (clés du catalogue, voir `visual-effects.tsx`), le premier en dessous. */
  visualEffects?: string[];
  /**
   * Carte du jeu (`GameCard`) : sans plaques d'angle dorées ni gemmes, filet doré collé au cadre,
   * et en full art les textes sans encadrés, avec un contour. Absent : le design n°70 du vote.
   */
  refined?: boolean;
  /** Halo doux de la couleur de la rareté autour de la carte, au survol seulement. */
  hoverHalo?: boolean;
  /** Mirage et énergie par paliers (banc d'essai, étape 7) ; absent : chaque image. */
  pacedEffects?: boolean;
}) {
  const full = layout === "fullart";
  // Taille du texte d'effet qui fait tout tenir (jamais coupé).
  const fit = effectTextSize(card.effect, card.flavor);
  // Carte normale : chaque effet à sa place (`effectPlace`) : illustration, carte (coche
  // « Reverse »), ou bordure. Effets retirés (ils cachent le cadre de rareté) : plus affichés,
  // réglage gardé.
  const placed = (place: string) =>
    visualEffects.filter(
      (k) => !isRetiredEffect(k) && effectPlace(k, card.effectTuning?.[k]) === place,
    );
  // Les effets qui redessinent l'illustration (`imageEffects`) passent sous ceux posés dessus ;
  // entre eux, ceux qui la transforment d'abord, ceux qui posent une scène dessus ensuite
  // (`stackImageEffects`), quel que soit l'ordre des coches.
  const imageEffects = stackImageEffects(placed("image"));
  const cardEffects = placed("card");
  const frameEffects = placed("frame");
  // Deux effets placés empilés : celui du dessus ne redessine pas l'illustration (`artDrawnBelow`),
  // sinon elle cachait celui du dessous.
  const effects = (keys: string[]) =>
    keys.map((k, i) => (
      <VisualEffectLayer
        key={k}
        effectKey={k}
        card={card}
        full={full}
        paced={pacedEffects}
        tuning={card.effectTuning?.[k]}
        artBelow={artDrawnBelow(keys, i)}
      />
    ));
  // La bordure grise des encadrés laisse la place au filet doré (`PanelTrim`), posé à
  // l'intérieur : l'encadré de l'effet rogne ce qui dépasse.
  const bare = refined && full;
  const panel: CSSProperties = {
    ...finalPanel(card, layout, bare),
    border: 0,
    position: "relative",
  };
  // Parallaxe avec d'autres effets qui redessinent l'illustration (cosmos, mirage…) : toute
  // l'illustration glisse avec elle (même calque `tcg-vfx-plx-back` que les points lumineux), sinon
  // l'effet posé au-dessus montrait une image fixe et les traits semblaient glisser seuls.
  const plx = visualEffects.includes("parallaxe");
  const plxBack = (node: ReactNode) =>
    plx ? <div className="tcg-vfx-plx-back">{node}</div> : node;
  const relief = windowRelief(STYLE);
  const glow = card.imageUrl && card.glowPoints?.length ? card.glowPoints : null;
  // Points lumineux sur une fenêtre donnée. Avec la parallaxe, ils suivent le même mouvement que
  // l'illustration (agrandie, glissant à l'opposé du pointeur) pour rester à leur place sur elle.
  const glowLayer = (width: number, height: number) => {
    if (!glow) return null;
    const points = (
      <GlowPoints
        points={glow}
        imageUrl={card.imageUrl}
        frame={card.imageFrame}
        box={{ width, height }}
      />
    );
    return plxBack(points);
  };

  return (
    <Shell card={card}>
      {hoverHalo && <div aria-hidden className="tcg-hover-halo" data-rarity={finish} />}
      {full ? (
        <>
          {/* Full art : l'illustration redessinée (or, aquarelle…) reste sous le texte. Groupe isolé
              (étape 5) : les fusions des effets (holo « color »…) ne lisent que l'illustration, pas
              toute la carte ; même image, l'illustration couvre la carte. */}
          {imageEffects.length > 0 ? (
            <div style={{ ...fill, borderRadius: R, isolation: "isolate", overflow: "hidden" }}>
              {plxBack(
                <>
                  <Art card={card} />
                  <div style={{ ...fill, borderRadius: R, overflow: "hidden" }}>
                    {effects(imageEffects)}
                  </div>
                </>,
              )}
            </div>
          ) : (
            <Art card={card} />
          )}
          {/* Points lumineux : accrochés à l'image, qui couvre toute la carte. */}
          {glow && (
            <div style={{ ...fill, borderRadius: R, overflow: "hidden" }}>{glowLayer(W, H)}</div>
          )}
          {/* Assombrit le bas de l'image, pour la lisibilité des encadrés transparents. */}
          <div
            aria-hidden
            style={{
              ...fill,
              borderRadius: R,
              background:
                "linear-gradient(to top, rgb(6 7 18 / 0.6) 0%, rgb(6 7 18 / 0.1) 45%, transparent 60%), linear-gradient(to bottom, rgb(6 7 18 / 0.45) 0%, transparent 18%)",
            }}
          />
        </>
      ) : (
        <>
          <div
            aria-hidden
            style={{ ...fill, borderRadius: R, background: cardBackground(STYLE.panel) }}
          />
          <div
            style={{
              ...windowBox(STYLE),
              // Groupe isolé (étape 5) : les fusions des effets de l'illustration (holo « color »…)
              // ne lisent que la fenêtre (fond opaque : même image), pas toute la carte.
              isolation: "isolate",
              ...(band === "court"
                ? {
                    top: FINAL_ART.top,
                    height: FINAL_ART.height,
                    left: FINAL_ART.inset,
                    right: FINAL_ART.inset,
                    borderRadius: 0,
                  }
                : null),
              background: "#0b0d18",
            }}
          >
            {plxBack(
              <>
                <PremiumArt card={card} />
                {effects(imageEffects)}
              </>,
            )}
            {/* Carte normale : les effets « art » ne couvrent que l'illustration. */}
            {effects(placed("art"))}
            {/* Points lumineux, accrochés à l'image (fenêtre du bandeau court seulement). */}
            {band === "court" && glowLayer(FINAL_ART.width, FINAL_ART.height)}
            {relief && <div aria-hidden style={{ ...fill, ...relief, borderRadius: "inherit" }} />}
            {band === "court" && (
              // Même trait que sous le titre, pour fermer l'illustration en bas.
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 1,
                  background: "rgb(255 255 255 / 0.14)",
                }}
              />
            )}
          </div>
        </>
      )}

      {/* `tcg-strate-*` : repères des strates, que le banc d'essai admin peut masquer une à une. */}
      <div className="tcg-strate-bandeau" style={{ display: "contents" }}>
        <Band card={card} layout={layout} shape={band} bare={bare} />
      </div>

      {/* Bordure de la carte, après le bandeau : elle en recouvre le bord. Socle fixe (étape 4) :
          les parties animées (aura, lumières SR/SSR) sont dans des calques frères, le cadre et ses
          filets ne sont jamais repeints. L'aura n'a qu'une ombre extérieure : hors du cadre. */}
      {CARD_AURA_FINISHES.includes(finish) && (
        <div aria-hidden className="tcg-aura tcg-strate-cadre" data-rarity={finish} />
      )}
      <Layer
        z={10}
        className="tcg-strate-cadre tcg-socle"
        style={{ ...fill, borderRadius: R, pointerEvents: "none" }}
      >
        {/* Cadre dessiné (trait SVG ou image pré-dessinée), sans découpe : il ne peut plus se
            peindre sur toute la carte. */}
        <FrameRing background={RARITY_FRAME[finish]} width={FRAME} polish />
      </Layer>
      {FRAME_MOTION[finish] === "comets" && <SsrComets />}
      {FRAME_MOTION[finish] === "carmine" && <SrCarmine />}
      <Layer
        z={10}
        className="tcg-strate-cadre"
        style={{ ...fill, borderRadius: R, pointerEvents: "none" }}
      >
        <div
          style={{
            ...fill,
            borderRadius: R,
            boxShadow: FRAME_EDGE,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: FRAME,
            borderRadius: R - FRAME,
            // Carte du jeu : pas de trait noir entre le cadre et le filet doré (il faisait un jour).
            boxShadow: refined
              ? "inset 0 0 16px rgb(0 0 0 / 0.45)"
              : "0 0 0 1.5px rgb(0 0 0 / 0.7), inset 0 0 16px rgb(0 0 0 / 0.45)",
          }}
        />
        <BackStyleFrame refined={refined} />
      </Layer>
      {band === "serti" && <Socket finish={finish} />}

      {/* Carte normale, effets de cadre (liserés, prisme, halo) : par-dessus la bordure et le
          bandeau du titre (profondeur 20, au-dessus de leurs 10), sous les encadrés (30). */}
      {!full && frameEffects.length > 0 && (
        <Layer z={20} style={{ ...fill, borderRadius: R, pointerEvents: "none" }}>
          {effects(frameEffects)}
        </Layer>
      )}

      <Layer
        z={30}
        className="tcg-strate-encadres"
        style={{ left: SIDE, right: SIDE, top: TYPE.top, height: TYPE.height }}
      >
        <div
          style={{
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 10px",
            ...panel,
          }}
        >
          <span style={{ fontFamily: font("magic", "serif"), fontWeight: 700, fontSize: 12.5 }}>
            {typeLine ?? `Créature — ${card.tag}`}
          </span>
          {!bare && <PanelTrim h={TYPE.height} />}
        </div>
      </Layer>

      <Layer
        z={30}
        className="tcg-strate-encadres"
        style={{ left: SIDE, right: SIDE, top: TEXT.top, bottom: TEXT.bottom }}
      >
        <div
          style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            padding: "8px 40px 8px 12px",
            fontFamily: font("fantasy-text", "serif"),
            fontSize: fit.fontSize,
            lineHeight: `${fit.lineHeight}px`,
            overflow: "hidden",
            ...panel,
          }}
        >
          {!bare && <PanelTrim h={TEXT_HEIGHT} />}
          <div>{card.effect}</div>
          {card.flavor && (
            <div
              style={{
                marginTop: "auto",
                paddingTop: 6,
                fontStyle: "italic",
                fontSize: fit.flavorSize,
                lineHeight: `${fit.flavorLine}px`,
                opacity: 0.8,
              }}
            >
              {card.flavor}
            </div>
          )}
        </div>
      </Layer>

      {/* Carte normale, effets « Reverse » (coche de la fiche) : sur toute la carte, encadrés compris
          (ligne du type et texte), sous le coût et la puissance, comme en full art. */}
      {!full && cardEffects.length > 0 && (
        <Layer z={60} style={{ ...fill, borderRadius: R, pointerEvents: "none" }}>
          {effects(cardEffects)}
        </Layer>
      )}

      {/* Full art : les effets visuels couvrent toute la carte, encadrés compris, sous le coût et la
          puissance. En carte normale, il est plus haut, sous les encadrés : dans la fenêtre
          d'illustration, ou selon la place de l'effet (`effectPlace`). */}
      {full && visualEffects.length > imageEffects.length && (
        <Layer z={60} style={{ ...fill, borderRadius: R, pointerEvents: "none" }}>
          {effects(visualEffects.filter((k) => !imageEffects.includes(k)))}
        </Layer>
      )}

      <div className="tcg-strate-pied" style={{ display: "contents" }}>
        <Footer card={card} finish={finish} game={gameFooter} />
      </div>

      {/* Coût et puissance en dernier : toujours au-dessus du reste, sans sertissage. */}
      <Layer
        z={80}
        className="tcg-strate-pastilles tcg-socle"
        style={{ left: -2, top: -2, zIndex: 5, scale: String(BADGE), transformOrigin: "0 0" }}
      >
        <ImageCost value={card.cost} />
      </Layer>
      <Layer
        z={80}
        className="tcg-strate-pastilles tcg-socle"
        style={{
          right: -2,
          bottom: -2,
          zIndex: 5,
          scale: String(BADGE),
          transformOrigin: "100% 100%",
        }}
      >
        <ImagePower value={card.power} />
      </Layer>
    </Shell>
  );
}

/** La planche du n°67 : normale et full art, puis la carte dans chaque rareté. */
export const FINAL_VARIANTS: { layout: TopLayout; finish: CardFinish; label: string }[] = [
  { layout: "normal", finish: "common", label: "Normale · commune" },
  { layout: "fullart", finish: "common", label: "Full art · commune" },
  { layout: "normal", finish: "uncommon", label: "Peu commune" },
  { layout: "normal", finish: "rare", label: "Rare" },
  { layout: "normal", finish: "epic", label: "Épique" },
  { layout: "normal", finish: "legendary", label: "Légendaire ★" },
  { layout: "normal", finish: "sr", label: "SR ★★" },
  { layout: "normal", finish: "ssr", label: "SSR ★★★" },
];

/** Les variantes du bandeau autour du mana, par id de design (n°68 à 71). */
export const BAND_DESIGNS = {
  "final-echancre": "echancre",
  "final-serti": "serti",
  "final-court": "court",
  "final-sans-bandeau": "aucun",
} as const satisfies Record<string, BandShape>;
