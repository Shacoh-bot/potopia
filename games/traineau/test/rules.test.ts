import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EVENT_END, EVENT_START, isEventActive } from "../src/event";
import {
  distanceAt,
  MAX_SPEED,
  maxPlausibleDistance,
  REWARD_DISTANCE,
  speedAt,
  START_SPEED,
  timeForDistance,
} from "../src/rules";
import { Course, newRun, SLED_W, step } from "../ui/engine";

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
  it("du 25/12 00:00 au 27/12 00:00, heure de Paris", () => {
    expect(EVENT_START.toISOString()).toBe("2026-12-24T23:00:00.000Z");
    expect(EVENT_END.toISOString()).toBe("2026-12-26T23:00:00.000Z");
    expect(isEventActive(new Date("2026-12-24T22:59:59Z"))).toBe(false);
    expect(isEventActive(new Date("2026-12-25T12:00:00Z"))).toBe(true);
    expect(isEventActive(new Date("2026-12-26T22:59:59Z"))).toBe(true);
    expect(isEventActive(new Date("2026-12-26T23:00:00Z"))).toBe(false);
  });
});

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

  it("chaque parcours est franchissable : un joueur parfait tient 90 s (plusieurs graines)", () => {
    for (const seed of [1, 2, 3, 99, 123456, 2 ** 31 - 1]) {
      const course = new Course(seed);
      let run = newRun();
      for (let i = 0; i < 60 * 90 && !run.over; i++) {
        const v = speedAt(run.t);
        const front = run.d + SLED_W - 0.2;
        const next = course.obstacles.find((o) => o.x + o.w > run.d);
        const jump = !!next && next.x - front > 0 && next.x - front <= v * 0.17;
        run = step(run, course, 1 / 60, jump);
      }
      expect(run.over, `graine ${seed} à ${Math.floor(run.d)} m`).toBe(false);
      expect(run.d).toBeGreaterThan(1899);
    }
  });
});

describe("mobile", () => {
  it("pas de zoom au double tap sur le jeu", () => {
    const css = readFileSync(new URL("../ui/traineau.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.traineau-canvas \{[^}]*touch-action:\s*manipulation/);
  });
});
