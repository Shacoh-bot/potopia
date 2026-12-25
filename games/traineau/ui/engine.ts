import { distanceAt, speedAt, speedAtDistance } from "../src/rules";

/*
 * Moteur du Traîneau express, sans dessin (testable) : obstacles tirés d'une graine fournie par le
 * serveur, saut, collisions. Unités : mètres et secondes. La distance ne dépend que du temps de jeu
 * (`distanceAt`, règles partagées avec le serveur).
 */

/** Largeur de monde visible (m) et position du traîneau depuis le bord gauche (m). */
// 33 m visibles devant le traîneau : plus de 1,1 s pour réagir même à la vitesse maximale.
export const VIEW_METERS = 36;
export const SLED_OFFSET = 3;
export const SLED_W = 1.6;
export const SLED_H = 0.6;
/** Vitesse verticale au saut (m/s) et gravité (m/s²) : saut de ~0,69 s, ~1,56 m de haut. */
export const JUMP_SPEED = 9;
export const GRAVITY = 26;
/** Appui reçu juste avant l'atterrissage : le saut part dès le contact (s). */
const JUMP_BUFFER = 0.12;
/** Tolérance des collisions (m) : un frôlement ne compte pas. */
export const FORGIVE = 0.2;
/** Premier obstacle (m). */
const FIRST_OBSTACLE = 40;

export type ObstacleKind = "chimney" | "tree" | "snowman";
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

const KINDS: readonly { kind: ObstacleKind; w: [number, number]; h: [number, number] }[] = [
  { kind: "chimney", w: [0.9, 1.3], h: [0.8, 1.1] },
  { kind: "tree", w: [1.0, 1.6], h: [0.9, 1.15] },
  { kind: "snowman", w: [0.8, 1.1], h: [0.8, 1.05] },
];

/** Plus grand obstacle possible (m) : sert aux tests de franchissabilité. */
export const MAX_OBSTACLE_W = Math.max(...KINDS.map((k) => k.w[1]));
export const MAX_OBSTACLE_H = Math.max(...KINDS.map((k) => k.h[1]));

/**
 * Écart minimal (m) entre deux obstacles à la vitesse `v` : proportionnel à la vitesse, plus long
 * qu'un saut complet (0,69 s × v) + la longueur du traîneau : jamais d'enchaînement impossible.
 */
export function minGap(v: number): number {
  return v * 0.8 + 2.5;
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
      const w = spec.w[0] + r() * (spec.w[1] - spec.w[0]);
      const h = spec.h[0] + r() * (spec.h[1] - spec.h[0]);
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
