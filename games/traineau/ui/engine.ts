import { distanceAt, speedAt, speedAtDistance } from "../src/rules";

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

export type ObstacleKind = "chimney" | "tree" | "snowman" | "gifts";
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

/**
 * Obstacles : hauteur du sujet (m) et rapport largeur/hauteur de l'image (`aspect`, celui des PNG
 * de l'illustrateur) ; la largeur suit l'image, donc la collision colle à ce qui est affiché.
 */
export const OBSTACLE_KINDS: readonly {
  kind: ObstacleKind;
  h: [number, number];
  aspect: number;
}[] = [
  { kind: "tree", h: [1.0 * SIZE, 1.15 * SIZE], aspect: 219 / 381 },
  { kind: "chimney", h: [0.85 * SIZE, 1.0 * SIZE], aspect: 179 / 313 },
  { kind: "snowman", h: [0.85 * SIZE, 1.0 * SIZE], aspect: 173 / 316 },
  { kind: "gifts", h: [0.6 * SIZE, 0.75 * SIZE], aspect: 292 / 221 },
];

/** Largeur (m) du sujet d'un obstacle de hauteur de sujet `h`. */
export function obstacleWidth(aspect: number, h: number): number {
  return (h / SPRITE_SUBJECT_H) * aspect * SPRITE_SUBJECT_W;
}

const KINDS = OBSTACLE_KINDS;

/** Plus grand obstacle possible (m) : sert aux tests de franchissabilité. */
export const MAX_OBSTACLE_W = Math.max(...KINDS.map((k) => obstacleWidth(k.aspect, k.h[1])));
export const MAX_OBSTACLE_H = Math.max(...KINDS.map((k) => k.h[1]));

/**
 * Écart minimal (m) entre deux obstacles à la vitesse `v` : proportionnel à la vitesse, plus long
 * qu'un saut complet (0,69 s × v) + la longueur du traîneau : jamais d'enchaînement impossible.
 */
export function minGap(v: number): number {
  return v * 0.8 + SLED_W + 0.5;
}

/** Obstacles d'une partie, créés au fur et à mesure (`until`). */
export class Course {
  readonly obstacles: Obstacle[] = [];
  private readonly next: () => number;
  private end = FIRST_OBSTACLE;

  constructor(seed: number) {
    this.next = rng(seed);
  }

  /** Crée les obstacles jusqu'à `until` mètres. */
  ensure(until: number): void {
    while (this.end < until) {
      const r = this.next;
      const spec = KINDS[Math.floor(r() * KINDS.length) % KINDS.length] as (typeof KINDS)[number];
      const h = spec.h[0] + r() * (spec.h[1] - spec.h[0]);
      const w = obstacleWidth(spec.aspect, h);
      this.obstacles.push({ x: this.end, w, h, kind: spec.kind });
      // vitesse surestimée (un peu plus loin) : l'écart reste franchissable
      const v = speedAtDistance(this.end + 30);
      this.end += w + minGap(v) + r() * (v * 1.1 + 6);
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
