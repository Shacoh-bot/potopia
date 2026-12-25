import {
  type Course,
  type Obstacle,
  type RunState,
  SLED_OFFSET,
  SLED_W,
  VIEW_METERS,
} from "./engine";

/*
 * Dessin du Traîneau express sur un canvas 2D, en formes simples (aucune image) : nuit étoilée,
 * lune, collines, guirlande lumineuse, neige qui tombe, cheminées, sapins, bonshommes de neige.
 */

export type Scene = {
  run: RunState;
  course: Course;
  phase: "ready" | "starting" | "playing" | "over";
  /** Temps d'affichage (s), pour les animations hors partie. */
  time: number;
};

/** Taille logique du canvas (px), mise à l'échelle de la largeur affichée. */
const W = 960;
const H = 360;
const GROUND = H - 64;
const PX = W / VIEW_METERS;
const BULBS = ["#ff4d4d", "#ffd84d", "#4dff88", "#4dc3ff", "#ff7ae0"];

function fract(n: number): number {
  return n - Math.floor(n);
}

/** Valeur pseudo-aléatoire stable pour un indice (étoiles, flocons). */
function hash(i: number): number {
  return fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);
}

function fit(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  const width = Math.round(W * dpr);
  if (canvas.width !== width) {
    canvas.width = width;
    canvas.height = Math.round(H * dpr);
  }
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
}

function sky(ctx: CanvasRenderingContext2D, time: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, "#070b1f");
  g.addColorStop(1, "#1c2a5c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const a = 0.35 + 0.65 * Math.abs(Math.sin(time * (0.5 + hash(i + 9)) + i));
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
    ctx.fillRect(hash(i) * W, hash(i + 100) * (GROUND - 120) + 30, 2, 2);
  }
  ctx.fillStyle = "#f4f1c9";
  ctx.beginPath();
  ctx.arc(W - 130, 80, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a2654";
  ctx.beginPath();
  ctx.arc(W - 118, 72, 26, 0, Math.PI * 2);
  ctx.fill();
}

function hills(
  ctx: CanvasRenderingContext2D,
  d: number,
  factor: number,
  base: number,
  color: string,
): void {
  const shift = d * PX * factor;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  for (let x = 0; x <= W; x += 16) {
    const u = (x + shift) / 140;
    ctx.lineTo(x, base - 26 * Math.sin(u) - 14 * Math.sin(u * 2.3 + 1));
  }
  ctx.lineTo(W, GROUND);
  ctx.fill();
}

function garland(ctx: CanvasRenderingContext2D, time: number): void {
  const span = 120;
  ctx.strokeStyle = "#2f5d34";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x < W; x += span) {
    ctx.moveTo(x, 8);
    ctx.quadraticCurveTo(x + span / 2, 40, x + span, 8);
  }
  ctx.stroke();
  let n = 0;
  for (let x = 0; x < W; x += span) {
    for (const k of [0.2, 0.4, 0.6, 0.8]) {
      const t = k;
      const bx = x + span * t;
      const by = (1 - t) * (1 - t) * 8 + 2 * (1 - t) * t * 40 + t * t * 8 + 6;
      const on = Math.floor(time * 2 + n) % 3 !== 0;
      ctx.fillStyle = BULBS[n % BULBS.length] ?? "#fff";
      ctx.globalAlpha = on ? 1 : 0.35;
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
      n++;
    }
  }
  ctx.globalAlpha = 1;
}

function snow(ctx: CanvasRenderingContext2D, time: number, d: number): void {
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 90; i++) {
    const speed = 30 + hash(i + 7) * 50;
    const x = fract(hash(i) - (d * PX * 0.6) / W / 3 + Math.sin(time + i) * 0.01) * W;
    const y = fract(hash(i + 50) + (time * speed) / H) * H;
    ctx.beginPath();
    ctx.arc(x, y, 1 + hash(i + 3) * 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function obstacle(ctx: CanvasRenderingContext2D, o: Obstacle, x: number): void {
  const w = o.w * PX;
  const h = o.h * PX;
  const top = GROUND - h;
  if (o.kind === "chimney") {
    ctx.fillStyle = "#a8322d";
    ctx.fillRect(x, top, w, h);
    ctx.strokeStyle = "#6e1f1c";
    ctx.lineWidth = 1;
    for (let y = top + 8; y < GROUND; y += 8) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.stroke();
    }
    ctx.fillStyle = "#f2f6ff";
    ctx.fillRect(x - 3, top - 5, w + 6, 8);
  } else if (o.kind === "tree") {
    ctx.fillStyle = "#5b3a22";
    ctx.fillRect(x + w / 2 - 4, GROUND - 8, 8, 8);
    ctx.fillStyle = "#1f7a3d";
    for (let k = 0; k < 3; k++) {
      const y0 = GROUND - 6 - (k * (h - 6)) / 3;
      const half = (w / 2) * (1 - k * 0.25);
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - half, y0);
      ctx.lineTo(x + w / 2 + half, y0);
      ctx.lineTo(x + w / 2, y0 - (h - 6) / 1.6);
      ctx.fill();
    }
    ctx.fillStyle = "#ffd84d";
    ctx.beginPath();
    ctx.arc(x + w / 2, top + 2, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const r1 = Math.min(w / 2, h * 0.3);
    const r2 = r1 * 0.68;
    ctx.fillStyle = "#f2f6ff";
    ctx.beginPath();
    ctx.arc(x + w / 2, GROUND - r1, r1, 0, Math.PI * 2);
    ctx.arc(x + w / 2, GROUND - 2 * r1 - r2 + 4, r2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff8c1a";
    ctx.fillRect(x + w / 2, GROUND - 2 * r1 - r2 + 3, 7, 3);
    ctx.fillStyle = "#222";
    ctx.fillRect(x + w / 2 - r2 * 0.6, top - 2, r2 * 1.2, 6);
  }
}

function sled(ctx: CanvasRenderingContext2D, y: number): void {
  const x = SLED_OFFSET * PX;
  const w = SLED_W * PX;
  const base = GROUND - y * PX;
  ctx.strokeStyle = "#e9c46a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 2, base - 2);
  ctx.lineTo(x + w, base - 2);
  ctx.quadraticCurveTo(x + w + 10, base - 2, x + w + 8, base - 12);
  ctx.stroke();
  ctx.fillStyle = "#c1272d";
  ctx.fillRect(x, base - 18, w, 13);
  ctx.fillStyle = "#2a9d4b";
  ctx.fillRect(x + 6, base - 34, 18, 16);
  ctx.fillStyle = "#ffd84d";
  ctx.fillRect(x + 13, base - 34, 4, 16);
  ctx.fillStyle = "#4d7cff";
  ctx.fillRect(x + 27, base - 28, 14, 10);
}

/** Dessine une image du jeu. */
export function draw(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: Scene): void {
  fit(canvas, ctx);
  const d = s.run.d;
  sky(ctx, s.time);
  hills(ctx, d, 0.15, GROUND - 70, "#16224a");
  hills(ctx, d, 0.4, GROUND - 30, "#22356b");
  ctx.fillStyle = "#e8efff";
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = "#c9d6f2";
  ctx.fillRect(0, GROUND, W, 3);
  const left = d - SLED_OFFSET;
  for (const o of s.course.between(left - 2, left + VIEW_METERS + 2)) {
    obstacle(ctx, o, (o.x - left) * PX);
  }
  sled(ctx, s.run.y);
  snow(ctx, s.time, d);
  garland(ctx, s.time);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${Math.floor(d)} m`, 20, 76);
  if (s.phase !== "playing") {
    ctx.fillStyle = "rgba(7,11,31,0.55)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "bold 34px system-ui, sans-serif";
    const text =
      s.phase === "starting"
        ? "C'est parti…"
        : s.phase === "over"
          ? "Boum ! Rejouer ?"
          : "Traîneau express";
    ctx.fillText(text, W / 2, H / 2 - 6);
    ctx.font = "20px system-ui, sans-serif";
    if (s.phase !== "starting") ctx.fillText("Espace, clic ou tap pour partir", W / 2, H / 2 + 30);
  }
}
