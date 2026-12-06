/**
 * Bruit de turbulence qui DÉFILE à vitesse constante et boucle sans raccord (effets « Eau » et
 * « Distorsion de chaleur »).
 *
 * Avant (jusqu'au 06/12), ces effets animaient `baseFrequency` en aller-retour (a ; b ; a) : le
 * bruit s'étirait puis se resserrait depuis le coin (0, 0), et le mouvement repartait en arrière
 * à mi-cycle et au raccord, ce qui se voyait. Ici le bruit est périodique sur une tuile (fréquences
 * = nombre entier de périodes par tuile, `stitchTiles="stitch"`) et glisse d'une tuile entière par
 * cycle : l'image de fin de cycle est exactement celle du début, sans retour ni saut.
 *
 * Montage (5 primitives, bruit calculé sur une seule petite tuile) : la tuile de bruit (coin `at`)
 * est répétée sur 3 × 3 tuiles (`feTile`), une fenêtre d'une tuile (coin `at`) y est lue décalée
 * de d (seul `feOffset` s'anime), puis cette fenêtre est répétée sur toute la zone. La région du
 * filtre doit contenir les 3 × 3 tuiles depuis `at`.
 *
 * Mesuré le 06/12 (Firefox + Chrome) : d va de -1½ à -½ tuile, jamais 0 (Firefox saute quand un
 * décalage change de signe) et la lecture reste à ½ tuile des bords. Les navigateurs décalent au
 * pixel entier : sur un bruit fin (bandes de l'eau, période 11 px), un défilement lent avance par
 * à-coups visibles d'1 px ; un axe lent et fin ne défile donc pas (`dur: null`).
 */
import type { ReactNode } from "react";

/** Tuile du bruit : un nombre entier de périodes, au pixel près. */
export type DriftTile = {
  /** Taille de la tuile (px de l'élément filtré). */
  size: number;
  /** Fréquence exacte (périodes par px) : `periods / size`. */
  freq: number;
  /** Nombre entier de périodes du bruit dans la tuile. */
  periods: number;
};

/**
 * Tuile la plus proche de `target` px qui tient un nombre entier de périodes de `freq` (au moins
 * une), arrondie au pixel ; la fréquence est recalculée pour tomber juste sur la tuile.
 */
export function driftTile(freq: number, target: number): DriftTile {
  const periods = Math.max(1, Math.round(freq * target));
  const size = Math.max(1, Math.round(periods / freq));
  return { size, freq: Math.round((periods / size) * 1e6) / 1e6, periods };
}

/**
 * Valeurs d'un décalage qui parcourt une tuile entière (`size` px) dans le sens `dir`, de -1½ à
 * -½ tuile (pixels entiers aux 2 bouts, jamais 0).
 */
export function driftValues(size: number, dir: 1 | -1): string {
  const a = -size - Math.floor(size / 2);
  return dir > 0 ? `${a};${a + size}` : `${a + size};${a}`;
}

type Axis = {
  tile: DriftTile;
  /** Durée (s) du défilement d'une tuile entière ; null : immobile sur cet axe. */
  dur: number | null;
  /** +1 : vers la droite / le bas ; -1 : vers la gauche / le haut. */
  dir: 1 | -1;
};

export type DriftNoiseFilterProps = {
  id: string;
  x: Axis;
  y: Axis;
  seed: number;
  scale: number;
  /**
   * Par paliers (banc d'essai, `paced`) : 2 changements par seconde (`calcMode="discrete"`).
   * Les paliers tombent sur des fractions exactes de la tuile : la boucle reste sans saut.
   */
  paced?: boolean;
  /** Région du filtre (attributs de `<filter>` : x, y, width, height, filterUnits). */
  region: Record<string, string | number>;
  /** Coin de la tuile de bruit et de la fenêtre lue (px de l'élément), sur l'élément visible. */
  at: readonly [number, number];
  /** Sous-région du rendu final (px) quand la région déborde de l'élément ; absente : la région. */
  out?: { x: number; y: number; width: number; height: number };
  /** `pacedValues` de visual-effects.tsx, passée en paramètre pour éviter un import circulaire. */
  pace: (values: string, n: number) => string;
};

/** Filtre SVG complet : bruit qui défile + déformation (`feDisplacementMap`) de l'élément. */
export function DriftNoiseFilter({
  id,
  x,
  y,
  seed,
  scale,
  paced,
  region,
  at,
  out,
  pace,
}: DriftNoiseFilterProps): ReactNode {
  const [w, h] = [x.tile.size, y.tile.size];
  const anim = (attr: "dx" | "dy", axis: Axis) => {
    if (axis.dur === null) return null;
    const values = driftValues(axis.tile.size, axis.dir);
    const steps = Math.max(2, Math.round(axis.dur * 2));
    return (
      <animate
        attributeName={attr}
        dur={`${axis.dur}s`}
        values={paced ? pace(values, steps) : values}
        {...(paced ? { calcMode: "discrete" } : null)}
        repeatCount="indefinite"
      />
    );
  };
  return (
    <filter id={id} {...region}>
      <feTurbulence
        type="fractalNoise"
        baseFrequency={`${x.tile.freq} ${y.tile.freq}`}
        numOctaves="2"
        seed={seed}
        stitchTiles="stitch"
        x={at[0]}
        y={at[1]}
        width={w}
        height={h}
        result="n"
      />
      <feTile in="n" x={at[0]} y={at[1]} width={w * 3} height={h * 3} result="n9" />
      {/* Tuile du milieu lue décalée de d ∈ [-½, ½] tuile : toujours à ½ tuile des bords. */}
      <feOffset in="n9" x={at[0]} y={at[1]} width={w} height={h} result="o">
        {anim("dx", x)}
        {anim("dy", y)}
      </feOffset>
      <feTile in="o" {...out} result="t" />
      <feDisplacementMap in="SourceGraphic" in2="t" scale={scale} {...out} />
    </filter>
  );
}
