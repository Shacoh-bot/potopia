import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EVENT_END, EVENT_START, isEventActive } from "../src/event";
import {
  distanceAt,
  speedAtDistance,
  MAX_SPEED,
  maxPlausibleDistance,
  REWARD_DISTANCE,
  speedAt,
  START_SPEED,
  timeForDistance,
} from "../src/rules";
import {
  AIRTIME,
  Course,
  FORGIVE,
  GRAVITY,
  JUMP_SPEED,
  MAX_OBSTACLE_H,
  MAX_OBSTACLE_W,
  minGap,
  newRun,
  obstacleWidth,
  OBSTACLE_KINDS,
  oneJumpSpan,
  type RunState,
  SIZE,
  SLED_DISPLAY_W,
  SLED_W,
  step,
  timeAbove,
} from "../ui/engine";
import { SPRITE_NAMES } from "../ui/sprites";

describe("règles partagées", () => {
  it("vitesse : 10 m/s au départ, +0,25 m/s par seconde, plafonnée à 30 m/s", () => {
    expect(speedAt(0)).toBe(START_SPEED);
    expect(speedAt(40)).toBe(20);
    expect(speedAt(80)).toBe(MAX_SPEED);
    expect(speedAt(500)).toBe(MAX_SPEED);
  });

  it("distance = intégrale de la vitesse, et timeForDistance en est l'inverse", () => {
    expect(distanceAt(10)).toBeCloseTo(112.5);
    expect(distanceAt(80)).toBeCloseTo(1600);
    expect(distanceAt(90)).toBeCloseTo(1900);
    for (const d of [0, 100, 500, 1600, 2500])
      expect(distanceAt(timeForDistance(d))).toBeCloseTo(d);
  });

  it("seuil du 2e booster : 500 m, atteints en ~35 s de jeu", () => {
    expect(REWARD_DISTANCE).toBe(500);
    expect(timeForDistance(REWARD_DISTANCE)).toBeGreaterThan(34);
    expect(timeForDistance(REWARD_DISTANCE)).toBeLessThan(36);
  });

  it("distance plausible : marge de 2 % + 5 m, pas plus", () => {
    expect(maxPlausibleDistance(0)).toBe(5);
    expect(maxPlausibleDistance(10)).toBe(Math.floor(112.5 * 1.02 + 5));
    // 500 m en 20 s : impossible (≈ 255 m au plus)
    expect(maxPlausibleDistance(20)).toBeLessThan(REWARD_DISTANCE);
  });
});

describe("période de l'event (Paris)", () => {
  it("du 25/12/2026 00:00 au 03/01/2027 00:00, heure de Paris", () => {
    expect(EVENT_START.toISOString()).toBe("2026-12-24T23:00:00.000Z");
    expect(EVENT_END.toISOString()).toBe("2027-01-02T23:00:00.000Z");
    expect(isEventActive(new Date("2026-12-24T22:59:59Z"))).toBe(false);
    expect(isEventActive(new Date("2026-12-25T12:00:00Z"))).toBe(true);
    expect(isEventActive(new Date("2027-01-02T22:59:59Z"))).toBe(true);
    expect(isEventActive(new Date("2027-01-02T23:00:00Z"))).toBe(false);
  });
});

/** Joueur aux réflexes parfaits : saute quand l'obstacle suivant arrive à 0,17 s. */
function botJump(run: RunState, course: Course): boolean {
  const v = speedAt(run.t);
  const front = run.d + SLED_W - FORGIVE;
  const next = course.obstacles.find((o) => o.x + o.w > run.d);
  return !!next && next.x - front > 0 && next.x - front <= v * 0.17;
}

describe("moteur", () => {
  it("même graine, mêmes obstacles", () => {
    const a = new Course(42);
    const b = new Course(42);
    a.ensure(2000);
    b.ensure(2000);
    expect(a.obstacles).toEqual(b.obstacles);
    expect(a.obstacles.length).toBeGreaterThan(20);
  });

  it("sans saut, le traîneau perd au premier obstacle", () => {
    const course = new Course(7);
    let run = newRun();
    for (let i = 0; i < 60 * 30 && !run.over; i++) run = step(run, course, 1 / 60, false);
    expect(run.over).toBe(true);
    expect(run.d).toBeLessThan((course.obstacles[0]?.x ?? 0) + 2);
  });

  it("personnages agrandis : traîneau et obstacles 1,4× plus grands qu'au lancement", () => {
    expect(SIZE).toBeGreaterThanOrEqual(1.3);
    expect(SLED_DISPLAY_W).toBeCloseTo(2.2 * SIZE);
    expect(MAX_OBSTACLE_H).toBeCloseTo(1.15 * SIZE);
  });

  it("le saut passe le plus grand obstacle à toutes les vitesses, même la plus lente", () => {
    // temps passé au-dessus de l'obstacle le plus haut (collision sous h - FORGIVE/2)
    const h = MAX_OBSTACLE_H - FORGIVE / 2;
    const disc = JUMP_SPEED ** 2 - 2 * GRAVITY * h;
    expect(disc).toBeGreaterThan(0);
    const above = (2 * Math.sqrt(disc)) / GRAVITY;
    // longueur à survoler : obstacle + traîneau (moins la tolérance des deux côtés)
    const span = MAX_OBSTACLE_W + SLED_W - 2 * FORGIVE;
    for (let v = START_SPEED; v <= MAX_SPEED; v += 0.5) expect(above * v).toBeGreaterThan(span);
  });

  it("rythme : écarts > saut × vitesse + traîneau, ou paire de petits obstacles franchie d'un seul saut", () => {
    const small = new Set<string>(
      OBSTACLE_KINDS.filter((k) => "small" in k && k.small).map((k) => k.kind),
    );
    for (let k = 0; k < 40; k++) {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const course = new Course(seed);
      course.ensure(distanceAt(300)); // 5 min de jeu, dont 220 s à la vitesse maximale
      const obs = course.obstacles;
      let paired = false; // l'obstacle précédent finit une paire : pas de troisième dans le même saut
      for (let i = 1; i < obs.length; i++) {
        const prev = obs[i - 1];
        const next = obs[i];
        if (!prev || !next) continue;
        const gap = next.x - (prev.x + prev.w);
        const where = `graine ${seed}, obstacle ${i}`;
        if (gap > speedAtDistance(next.x) * AIRTIME + SLED_W) {
          paired = false;
          continue;
        }
        // sinon : paire de deux petits, sautable d'un seul saut à la vitesse du premier
        expect(paired, where).toBe(false);
        expect(small.has(prev.kind) && small.has(next.kind), where).toBe(true);
        const span = next.x + next.w - prev.x;
        expect(span, where).toBeLessThanOrEqual(
          oneJumpSpan(Math.max(prev.h, next.h), speedAtDistance(prev.x)) + 1e-9,
        );
        // et ce saut unique a bien la marge annoncée, même calculé à la main
        const above = timeAbove(Math.max(prev.h, next.h) - FORGIVE / 2);
        expect(above * speedAtDistance(prev.x), where).toBeGreaterThan(span + SLED_W - 2 * FORGIVE);
        paired = true;
      }
    }
  });

  it("rythme varié : écarts serrés, longs, et paires rapprochées, y compris à la vitesse maximale", () => {
    let tight = 0;
    let long = 0;
    let pairs = 0;
    const startMax = distanceAt(80);
    for (let k = 0; k < 20; k++) {
      const course = new Course(Math.floor(Math.random() * 2 ** 31));
      course.ensure(distanceAt(300));
      const obs = course.obstacles.filter((o) => o.x > startMax);
      for (let i = 1; i < obs.length; i++) {
        const prev = obs[i - 1];
        const next = obs[i];
        if (!prev || !next) continue;
        const gap = next.x - (prev.x + prev.w);
        const base = minGap(MAX_SPEED);
        if (gap < AIRTIME * MAX_SPEED) pairs++;
        else if (gap < base + 3) tight++;
        else if (gap > base + MAX_SPEED) long++;
      }
    }
    expect(tight).toBeGreaterThan(20);
    expect(long).toBeGreaterThan(20);
    expect(pairs).toBeGreaterThan(20);
  });

  it("types d'obstacles : pas de cheminée, chaque type a son image dans la liste des sprites", () => {
    const kinds = OBSTACLE_KINDS.map((k) => k.kind);
    expect(kinds).toEqual([
      "tree",
      "snowman",
      "gifts",
      "booster",
      "card",
      "trophy",
      "pose",
      "token",
      "letters",
      "duck",
      "coins",
    ]);
    for (const k of OBSTACLE_KINDS) expect(SPRITE_NAMES).toContain(k.sprite);
    expect(SPRITE_NAMES).not.toContain("obstacle-cheminee");
  });

  it.each(OBSTACLE_KINDS.map((k) => [k.kind, k] as const))(
    "%s : le saut passe sa plus grande taille à toutes les vitesses (10 à 30 m/s)",
    (_, k) => {
      const h = k.h[1];
      const w = obstacleWidth(k.aspect, h);
      expect(h).toBeLessThanOrEqual(MAX_OBSTACLE_H);
      const above = timeAbove(h - FORGIVE / 2);
      for (let v = START_SPEED; v <= MAX_SPEED; v += 0.5)
        expect(above * v).toBeGreaterThan(w + SLED_W - 2 * FORGIVE);
    },
  );

  it("chaque type sort dans les parties, et chaque petit type en paire à la vitesse maximale", () => {
    const seen = new Set<string>();
    const paired = new Set<string>();
    for (let k = 0; k < 20; k++) {
      const course = new Course(Math.floor(Math.random() * 2 ** 31));
      course.ensure(distanceAt(300));
      const obs = course.obstacles;
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const n = obs[i + 1];
        if (!o) continue;
        seen.add(o.kind);
        if (n && o.x > distanceAt(80) && n.x - (o.x + o.w) < AIRTIME * MAX_SPEED) {
          paired.add(o.kind);
          paired.add(n.kind);
        }
      }
    }
    expect([...seen].sort()).toEqual(OBSTACLE_KINDS.map((k) => k.kind).sort());
    const small = OBSTACLE_KINDS.filter((k) => "small" in k && k.small).map((k) => k.kind);
    expect([...paired].sort()).toEqual([...small].sort());
  });

  it("vitesse maximale longtemps (5 min, 10 graines) : un joueur parfait ne perd jamais", () => {
    for (let k = 0; k < 10; k++) {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const course = new Course(seed);
      let run = newRun();
      for (let i = 0; i < 60 * 300 && !run.over; i++)
        run = step(run, course, 1 / 60, botJump(run, course));
      expect(run.over, `graine ${seed} à ${Math.floor(run.d)} m`).toBe(false);
    }
  });

  it("parties longues sur des graines aléatoires : un joueur aux réflexes parfaits ne perd jamais", () => {
    for (let k = 0; k < 25; k++) {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const course = new Course(seed);
      let run = newRun();
      // 150 s : bien au-delà de la vitesse maximale (atteinte à 80 s)
      for (let i = 0; i < 60 * 150 && !run.over; i++) {
        run = step(run, course, 1 / 60, botJump(run, course));
      }
      expect(run.over, `graine ${seed} à ${Math.floor(run.d)} m`).toBe(false);
      expect(run.d).toBeGreaterThan(distanceAt(149));
    }
  });
});

describe("mobile", () => {
  it("pas de zoom au double tap sur le jeu", () => {
    const css = readFileSync(new URL("../ui/traineau.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.traineau-canvas \{[^}]*touch-action:\s*manipulation/);
  });
});
