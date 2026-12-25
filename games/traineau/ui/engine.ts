import { distanceAt, speedAt, speedAtDistance } from "../src/rules";
import type { SpriteName } from "./sprites";

/*
 * Moteur de HO! HO! HOP!, sans dessin (testable) : obstacles tirés d'une graine fournie par le
 * serveur, saut, collisions. Unités : mètres et secondes. La distance ne dépend que du temps de jeu
 * (`distanceAt`, règles partagées avec le serveur).
 */

/** Largeur de monde visible (m) et position du traîneau depuis le bord gauche (m). */
// 22 m visibles devant le traîneau : ~0,73 s pour réagir à la vitesse maximale (30 m/s, après
// 80 s sans faute), 2,2 s au départ ; assez zoomé pour que traîneau et obstacles se lisent bien.
export const VIEW_METERS = 24;
export const SLED_OFFSET = 2;
/**
 * Sprites : recadrés au plus près du dessin à la conversion (outil event-noel-images.py), posés sur
 * le bord bas, sans marge. La boîte de collision = l'image affichée, réduite de `FORGIVE`.
 */
export const SPRITE_SUBJECT_W = 1;
export const SPRITE_SUBJECT_H = 1;
/**
 * Agrandissement des personnages et des obstacles (traîneau, obstacles, saut et tolérance suivent
 * ensemble) : ×1,4 depuis le pilote Garnet. Les durées (saut, temps de réaction) ne changent pas.
 */
export const SIZE = 1.4;
/** Traîneau affiché (m) : image traîneau + rennes, et sa boîte de collision. */
export const SLED_DISPLAY_W = 2.2 * SIZE;
/** Image du traîneau recadrée (outil event-noel-garnet.py) : 745 × 318 px. */
export const SLED_DISPLAY_H = (SLED_DISPLAY_W * 318) / 745;
export const SLED_W = 2 * SIZE;
export const SLED_H = SLED_DISPLAY_H * SPRITE_SUBJECT_H;
/**
 * Vitesse verticale au saut (m/s) et gravité (m/s²) : saut de ~0,69 s quelle que soit la taille,
 * hauteur ~1,56 m × SIZE (les deux grandissent comme les sprites).
 */
export const JUMP_SPEED = 9 * SIZE;
export const GRAVITY = 26 * SIZE;
/** Appui reçu juste avant l'atterrissage : le saut part dès le contact (s). */
const JUMP_BUFFER = 0.12;
/** Tolérance des collisions (m) : un frôlement ne compte pas. */
export const FORGIVE = 0.2 * SIZE;
/** Premier obstacle (m). */
const FIRST_OBSTACLE = 40;

/**
 * Types d'obstacles. Pour en ajouter un : une ligne ici (nom, image, hauteurs, rapport
 * largeur/hauteur de l'image recadrée), son image dans `SPRITE_NAMES` (`sprites.ts`) et le
 * fichier WebP ; le dessin de secours (formes simples) a un cas par défaut.
 */
export type ObstacleSpec = {
  kind: string;
  /** Image de l'obstacle (`apps/web/public/event/noel-2026/<sprite>.webp`). */
  sprite: SpriteName;
  /** Hauteur du sujet (m), tirée entre ces deux valeurs. */
  h: readonly [number, number];
  /** Rapport largeur/hauteur de l'image : la largeur (et la collision) suit ce qui est affiché. */
  aspect: number;
  /** Petit obstacle : peut venir par deux, rapprochés, à franchir d'un seul saut. */
  small?: boolean;
};

export const OBSTACLE_KINDS = [
  { kind: "tree", sprite: "obstacle-sapin", h: [1.0 * SIZE, 1.15 * SIZE], aspect: 219 / 381 },
  { kind: "snowman", sprite: "obstacle-bonhomme", h: [0.85 * SIZE, 1.0 * SIZE], aspect: 173 / 316 },
  {
    kind: "gifts",
    sprite: "obstacle-cadeaux",
    h: [0.6 * SIZE, 0.75 * SIZE],
    aspect: 292 / 221,
    small: true,
  },
  // obstacles « aux couleurs du site » (outil event-noel-obstacles-site.py ; rapport = image recadrée 2×)
  {
    kind: "booster",
    sprite: "obstacle-booster-potomon",
    h: [0.9 * SIZE, 1.05 * SIZE],
    aspect: 449 / 604,
  },
  {
    kind: "card",
    sprite: "obstacle-carte-potodex",
    h: [0.9 * SIZE, 1.05 * SIZE],
    aspect: 459 / 598,
  },
  { kind: "trophy", sprite: "obstacle-trophee", h: [0.85 * SIZE, 1.0 * SIZE], aspect: 401 / 582 },
  {
    kind: "pose",
    sprite: "obstacle-pose-originale",
    h: [1.0 * SIZE, 1.15 * SIZE],
    aspect: 340 / 605,
  },
  {
    kind: "token",
    sprite: "obstacle-jeton-douze",
    h: [0.75 * SIZE, 0.9 * SIZE],
    aspect: 419 / 485,
  },
  {
    kind: "letters",
    sprite: "obstacle-lettres-trois",
    h: [0.65 * SIZE, 0.8 * SIZE],
    aspect: 384 / 399,
  },
  {
    kind: "duck",
    sprite: "obstacle-canard-noel",
    h: [0.5 * SIZE, 0.62 * SIZE],
    aspect: 337 / 323,
    small: true,
  },
  {
    kind: "coins",
    sprite: "obstacle-potocoins",
    h: [0.48 * SIZE, 0.6 * SIZE],
    aspect: 329 / 312,
    small: true,
  },
] as const satisfies readonly ObstacleSpec[];

export type ObstacleKind = (typeof OBSTACLE_KINDS)[number]["kind"];
export type Obstacle = { x: number; w: number; h: number; kind: ObstacleKind };

/** Générateur pseudo-aléatoire (mulberry32) : même graine, mêmes obstacles. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Largeur (m) du sujet d'un obstacle de hauteur de sujet `h`. */
export function obstacleWidth(aspect: number, h: number): number {
  return (h / SPRITE_SUBJECT_H) * aspect * SPRITE_SUBJECT_W;
}

const KINDS: readonly ObstacleSpec[] = OBSTACLE_KINDS;
const SMALL = KINDS.filter((k) => k.small);

/** Plus grand obstacle possible (m) : sert aux tests de franchissabilité. */
export const MAX_OBSTACLE_W = Math.max(...KINDS.map((k) => obstacleWidth(k.aspect, k.h[1])));
export const MAX_OBSTACLE_H = Math.max(...KINDS.map((k) => k.h[1]));

/** Durée d'un saut complet (s). */
export const AIRTIME = (2 * JUMP_SPEED) / GRAVITY;

/**
 * Écart minimal (m) entre deux obstacles à la vitesse `v` : proportionnel à la vitesse, plus long
 * qu'un saut complet (0,69 s × v) + la longueur du traîneau : jamais d'enchaînement impossible.
 */
export function minGap(v: number): number {
  return v * 0.8 + SLED_W + 0.5;
}

/** Temps (s) passé au-dessus de la hauteur `h` (m) pendant un saut (0 si le saut n'y arrive pas). */
export function timeAbove(h: number): number {
  const disc = JUMP_SPEED ** 2 - 2 * GRAVITY * h;
  return disc > 0 ? (2 * Math.sqrt(disc)) / GRAVITY : 0;
}

/** Marge (s) laissée au joueur pour franchir une paire d'un seul saut (trop tôt ou trop tard). */
export const PAIR_SLACK = 0.2;

/**
 * Longueur au sol (m), du début du premier obstacle à la fin du second, qu'un seul saut franchit à
 * la vitesse `v` quand le plus haut des deux mesure `h` : temps au-dessus de l'obstacle, moins la
 * marge du joueur, fois la vitesse, moins la longueur de la boîte du traîneau.
 */
export function oneJumpSpan(h: number, v: number): number {
  return (timeAbove(h - FORGIVE / 2) - PAIR_SLACK) * v - (SLED_W - 2 * FORGIVE);
}

/** Écart (m) entre deux petits obstacles d'une paire : rapprochés, au plus 2 m. */
const PAIR_GAP: readonly [number, number] = [0.4, 2];

/** Obstacles d'une partie, créés au fur et à mesure (`until`). */
export class Course {
  readonly obstacles: Obstacle[] = [];
  private readonly next: () => number;
  private end = FIRST_OBSTACLE;

  constructor(seed: number) {
    this.next = rng(seed);
  }

  private pick(list: readonly ObstacleSpec[]): Obstacle {
    const r = this.next;
    const spec = list[Math.floor(r() * list.length) % list.length] as ObstacleSpec;
    const h = spec.h[0] + r() * (spec.h[1] - spec.h[0]);
    return { x: this.end, w: obstacleWidth(spec.aspect, h), h, kind: spec.kind as ObstacleKind };
  }

  /**
   * Crée les obstacles jusqu'à `until` mètres. Rythme varié : écarts serrés (juste de quoi
   * retomber puis ressauter), normaux ou longs, et parfois deux petits obstacles rapprochés, que
   * l'on franchit d'un seul saut (paire tirée seulement si elle passe à la vitesse du moment).
   */
  ensure(until: number): void {
    const r = this.next;
    while (this.end < until) {
      const first = this.pick(KINDS);
      this.obstacles.push(first);
      let groupEnd = first.x + first.w;
      if (KINDS.find((k) => k.kind === first.kind)?.small && r() < 0.45) {
        const second = this.pick(SMALL);
        // vitesse au premier obstacle : la plus basse du groupe, donc le cas le plus difficile
        const room =
          oneJumpSpan(Math.max(first.h, second.h), speedAtDistance(first.x)) - first.w - second.w;
        if (room >= PAIR_GAP[0]) {
          const gap = PAIR_GAP[0] + r() * (Math.min(room, PAIR_GAP[1]) - PAIR_GAP[0]);
          second.x = groupEnd + gap;
          this.obstacles.push(second);
          groupEnd = second.x + second.w;
        }
      }
      // vitesse surestimée (un peu plus loin) : l'écart reste franchissable
      const v = speedAtDistance(groupEnd + 30);
      const roll = r();
      let gap = minGap(v);
      if (roll < 0.25)
        gap += r() * 2; // serré
      else if (roll < 0.82)
        gap += r() * (v * 0.9 + 6); // normal
      else gap += v * (1 + r() * 1.2) + 6; // long
      this.end = groupEnd + gap;
    }
  }

  /** Obstacles entre `from` et `to` mètres. */
  between(from: number, to: number): Obstacle[] {
    return this.obstacles.filter((o) => o.x + o.w >= from && o.x <= to);
  }
}

export type RunState = {
  /** Temps de jeu (s). */
  t: number;
  /** Distance (m) : bord gauche du traîneau. */
  d: number;
  /** Hauteur (m) et vitesse verticale (m/s) du traîneau. */
  y: number;
  vy: number;
  buffer: number;
  over: boolean;
};

export function newRun(): RunState {
  return { t: 0, d: 0, y: 0, vy: 0, buffer: 0, over: false };
}

/** Le traîneau touche-t-il un obstacle ? */
export function hits(s: RunState, o: Obstacle): boolean {
  return o.x < s.d + SLED_W - FORGIVE && o.x + o.w > s.d + FORGIVE && s.y < o.h - FORGIVE / 2;
}

/** Avance la partie de `dt` secondes ; `jump` : appui reçu pendant ce pas. */
export function step(s: RunState, course: Course, dt: number, jump: boolean): RunState {
  if (s.over) return s;
  const t = s.t + dt;
  const d = distanceAt(t);
  let { y, vy } = s;
  let buffer = jump ? JUMP_BUFFER : Math.max(0, s.buffer - dt);
  if (y <= 0 && buffer > 0) {
    vy = JUMP_SPEED;
    buffer = 0;
  }
  vy -= GRAVITY * dt;
  y = Math.max(0, y + vy * dt);
  if (y === 0) vy = 0;
  const next = { t, d, y, vy, buffer, over: false };
  course.ensure(d + VIEW_METERS * 2);
  next.over = course.between(d - 1, d + SLED_W + 1).some((o) => hits(next, o));
  return next;
}

/** Vitesse actuelle (m/s), pour l'affichage. */
export function currentSpeed(s: RunState): number {
  return speedAt(s.t);
}
