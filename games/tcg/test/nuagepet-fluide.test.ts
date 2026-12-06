import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * « Nuage de pet » fluide (05/12) : le gaz était une bande de 73 vues jouée à 12 images/s (6 i/s à
 * Vitesse 0,5), donc par à-coups. Il est maintenant une grille de 181 vues jouée à 30 i/s. Ce test
 * rejoue l'animation CSS milliseconde par milliseconde (images-clés, steps, step-end) et vérifie
 * que chaque vue de la planche passe une fois, dans l'ordre, au bon rythme, sans position
 * intermédiaire (qui montrerait un morceau de deux vues).
 */
/** Valeur présente, sinon le test échoue avec le message (pas d'assertion non nulle). */
function ok<T>(v: T | null | undefined, quoi: string): T {
  if (v === null || v === undefined) throw new Error(`introuvable : ${quoi}`);
  return v;
}

const css = readFileSync(new URL("../ui/tcg.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
const png = readFileSync(new URL("../../../apps/web/public/tcg/nuagepet-gaz.png", import.meta.url));

const regle = ok(css.match(/\.tcg-vfx-nuagepet-gaz \{([^}]*)\}/)?.[1], "règle");
const [, tailleX, tailleY] = ok(
  regle.match(/nuagepet-gaz\.png"\) 0 0 \/ ([\d.]+)% ([\d.]+)%/),
  "règle",
);
const COLS = Number(tailleX) / 100;
const RANGS = Number(tailleY) / 100;
const [, duree, fnAnimation = "linear"] = ok(
  regle.match(/animation: tcg-vfx-nuagepet-gaz ([\d.]+)s (.+) infinite;/),
  "animation",
);
const DUREE = Number(duree) * 1000;
const VUE = 180;

type Cle = { t: number; x: number; y: number; fn: string };
const corps = ok(css.match(/@keyframes tcg-vfx-nuagepet-gaz \{([\s\S]*?\n)\}/)?.[1], "règle");
const cles: Cle[] = [...corps.matchAll(/([\d.]+)% \{([^}]*)\}/g)].map((m) => {
  const corpsCle = ok(m[2], "image-clé");
  const pos = ok(corpsCle.match(/background-position: ([\d.]+)%? ([\d.]+)%?;/), "position");
  const fn = corpsCle.match(/animation-timing-function: ([^;]+);/)?.[1] ?? fnAnimation;
  return { t: Number(m[1]) / 100, x: Number(pos[1]), y: Number(pos[2]), fn };
});

/** Fonction de temps CSS (celles qu'utilise l'effet) appliquée à p dans [0, 1). */
function ease(fn: string, p: number): number {
  if (fn === "step-end") return 0;
  const steps = fn.match(/^steps\((\d+), jump-none\)$/);
  if (steps) {
    const n = Number(steps[1]);
    return Math.min(n - 1, Math.floor(p * n)) / (n - 1);
  }
  if (fn === "linear") return p;
  throw new Error(`fonction de temps non prévue : ${fn}`);
}

/**
 * Vue (index dans la grille) montrée à l'instant t (ms), ou -1 entre deux vues (tolérance : 1/1000
 * de vue, arrondi des % du CSS).
 */
function vueA(t: number): number {
  const u = (t % DUREE) / DUREE;
  const i = cles.findLastIndex((c) => c.t <= u);
  const a = ok(cles[i], "image-clé");
  const b = cles[i + 1] ?? a;
  const e = b === a ? 0 : ease(a.fn, (u - a.t) / (b.t - a.t));
  const x = a.x + (b.x - a.x) * e;
  const y = a.y + (b.y - a.y) * e;
  const col = (x / 100) * (COLS - 1);
  const rang = RANGS === 1 ? 0 : (y / 100) * (RANGS - 1);
  if (Math.abs(col - Math.round(col)) > 1e-3 || Math.abs(rang - Math.round(rang)) > 1e-3) return -1;
  return Math.round(rang) * COLS + Math.round(col);
}

describe("nuage de pet fluide", () => {
  it("planche : une grille de vues de 180 px (textures de moins de 4096 px)", () => {
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBe(COLS * VUE);
    expect(png.readUInt32BE(20)).toBe(RANGS * VUE);
    expect(Math.max(COLS, RANGS) * VUE).toBeLessThanOrEqual(4096);
  });

  it("chaque vue passe une fois, dans l'ordre, à 30 images/s, sans morceau de deux vues", () => {
    const suite: { vue: number; debut: number; fin: number }[] = [];
    for (let t = 0; t < DUREE; t += 1) {
      const v = vueA(t);
      expect(v, `position intermédiaire à ${t} ms`).toBeGreaterThanOrEqual(0);
      const der = suite.at(-1);
      if (der && der.vue === v) der.fin = t;
      else suite.push({ vue: v, debut: t, fin: t });
    }
    expect(suite.map((s) => s.vue)).toEqual(suite.map((_, i) => i));
    // le jet dure 6 s : au moins 24 vues/s (30 visées), chacune tenue ~33 ms (aucun à-coup)
    const jet = suite.filter((s) => s.debut < 6000);
    expect(jet.length / 6).toBeGreaterThanOrEqual(24);
    for (const s of jet.slice(0, -1)) expect(s.fin - s.debut + 1).toBeLessThanOrEqual(36);
    // puis la dernière vue (vide) tient jusqu'à la bouffée suivante
    expect(ok(suite.at(-1), "dernière vue").fin).toBe(DUREE - 1);
  });
});
