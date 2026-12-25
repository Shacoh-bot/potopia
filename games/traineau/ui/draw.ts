import {
  type Course,
  type Obstacle,
  type RunState,
  OBSTACLE_KINDS,
  SLED_DISPLAY_H,
  SLED_DISPLAY_W,
  SLED_OFFSET,
  SLED_W,
  SPRITE_SUBJECT_H,
  SPRITE_SUBJECT_W,
  VIEW_METERS,
} from "./engine";
import { type SpriteName, type Sprites, sharpen } from "./sprites";

/*
 * Dessin de HO! HO! HOP! sur un canvas 2D. Avec les images de l'illustrateur (`sprites.ts`) :
 * ciel fixe, montagnes, village et sol qui défilent (parallaxe), traîneau animé (2 images au sol,
 * 1 en l'air), obstacles, titre. Chaque image manquante est remplacée par des formes simples
 * (nuit étoilée, lune, collines, guirlande, cheminées, sapins, bonshommes de neige, cadeaux).
 */

export type Scene = {
  run: RunState;
  course: Course;
  phase: "ready" | "starting" | "playing" | "over";
  /** Temps d'affichage (s), pour les animations hors partie. */
  time: number;
  sprites: Sprites;
};

/** Taille logique du canvas (px), mise à l'échelle de la largeur affichée. */
const W = 960;
/**
 * Hauteur logique : suit la forme du canvas à l'écran (CSS : 2:1 sur téléphone et tablette, 8:3 sur
 * ordinateur ou écran peu haut), entre
 * `H_MIN` et `H_MAX` ; le sol reste à 64 px du bas, le ciel prend la hauteur en plus.
 */
const H_MIN = 330;
const H_MAX = 520;
let H = 360;
let GROUND = H - 64;
const PX = W / VIEW_METERS;
const BULBS = ["#ff4d4d", "#ffd84d", "#4dff88", "#4dc3ff", "#ff7ae0"];
/** Distance parcourue (m) par image de la course du traîneau : l'animation suit la vitesse. */
const STRIDE = 1.4;

const OBSTACLE_SPRITES = Object.fromEntries(
  OBSTACLE_KINDS.map((k) => [k.kind, k.sprite]),
) as Record<Obstacle["kind"], SpriteName>;

function fract(n: number): number {
  return n - Math.floor(n);
}

/** Valeur pseudo-aléatoire stable pour un indice (étoiles, flocons). */
function hash(i: number): number {
  return fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);
}

/** Pixels réels par pixel logique, fixé à chaque image par `fit`. */
let scale = 1;

/**
 * Canvas à la résolution réelle de l'écran : largeur affichée (CSS) × devicePixelRatio, recalculée à
 * chaque image (redimensionnement, rotation, zoom). Le dessin garde ses coordonnées logiques W × H.
 */
function fit(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
  const cssW = canvas.clientWidth || W;
  const cssH = canvas.clientHeight || (cssW * 3) / 8;
  H = Math.round(Math.min(H_MAX, Math.max(H_MIN, (W * cssH) / cssW)));
  GROUND = H - 64;
  const width = Math.max(1, Math.round(cssW * dpr));
  const height = Math.round((width * H) / W);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  scale = width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}

/** Copies réduites des sprites, par image et par hauteur (px réels, paliers de `STEP`). */
const reduced = new WeakMap<HTMLImageElement, Map<number, HTMLCanvasElement>>();
const STEP = 16;

/**
 * Sprite réduit à `height` px réels au moins (palier supérieur), jamais plus grand que l'image
 * source : réduction par moitiés successives, nette même pour un grand écart de taille (un
 * `drawImage` direct de 745 px vers 90 px crénelle). Le dernier pas (< 1 palier) est lissé.
 */
function crisp(img: HTMLImageElement, height: number): CanvasImageSource {
  const target = Math.min(img.naturalHeight, Math.ceil(height / STEP) * STEP);
  if (target >= img.naturalHeight || typeof document === "undefined") return img;
  let byHeight = reduced.get(img);
  if (!byHeight) {
    byHeight = new Map();
    reduced.set(img, byHeight);
  }
  const cached = byHeight.get(target);
  if (cached) return cached;
  let src: CanvasImageSource = img;
  let h = img.naturalHeight;
  let w = img.naturalWidth;
  while (h > target) {
    const nh = Math.max(target, Math.ceil(h / 2));
    const nw = Math.max(1, Math.round((w * nh) / h));
    const c = document.createElement("canvas");
    c.width = nw;
    c.height = nh;
    const cx = c.getContext("2d");
    if (!cx) return img;
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = "high";
    cx.drawImage(src, 0, 0, nw, nh);
    src = c;
    h = nh;
    w = nw;
  }
  if (byHeight.size > 12) byHeight.clear();
  byHeight.set(target, src as HTMLCanvasElement);
  return src;
}

/** Dessine un sprite dans la boîte logique donnée, depuis sa copie réduite à la bonne taille. */
function sprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  sharpen(img, h * scale);
  ctx.drawImage(crisp(img, h * scale), x, y, w, h);
}

/** Image répétée à l'horizontale (raccord parfait), décalée de `shift` px, bas à `bottom`. */
function tiled(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  shift: number,
  bottom: number,
  height: number,
): void {
  sharpen(img, height * scale);
  const w = (height * img.naturalWidth) / img.naturalHeight;
  // +1 px de recouvrement : pas de fine ligne entre deux copies
  for (let x = -fract(shift / w) * w; x < W; x += w) {
    ctx.drawImage(img, Math.floor(x), bottom - height, Math.ceil(w) + 1, height);
  }
}

function sky(ctx: CanvasRenderingContext2D, time: number, img?: HTMLImageElement): void {
  if (img) {
    // couvre le canvas, ancré en haut (lune et aurore visibles ; le bas passe sous le sol)
    const cover = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * cover;
    const h = img.naturalHeight * cover;
    sharpen(img, h * scale);
    ctx.drawImage(img, (W - w) / 2, 0, w, h);
    return;
  }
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
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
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

/**
 * Image d'un sprite posé au sol : son sujet (image moins ses marges) recouvre exactement la boîte
 * `x`..`x + w` (px), de hauteur `h` (px), bas à `bottom`.
 */
function spriteOnBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  w: number,
  h: number,
  bottom: number,
): void {
  const iw = w / SPRITE_SUBJECT_W;
  const ih = h / SPRITE_SUBJECT_H;
  sprite(ctx, img, x - (iw - w) / 2, bottom - ih, iw, ih);
}

function obstacleShape(ctx: CanvasRenderingContext2D, o: Obstacle, x: number): void {
  const w = o.w * PX;
  const h = o.h * PX;
  const top = GROUND - h;
  if (o.kind === "tree") {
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
  } else if (o.kind === "gifts") {
    const colors = ["#c1272d", "#2a9d4b", "#4d7cff"];
    const boxes = [
      { x: 0, w: 0.55, y: 0, h: 0.55 },
      { x: 0.5, w: 0.5, y: 0, h: 0.5 },
      { x: 0.2, w: 0.5, y: 0.55, h: 0.45 },
    ];
    boxes.forEach((b, i) => {
      const bx = x + b.x * w;
      const by = GROUND - (b.y + b.h) * h;
      ctx.fillStyle = colors[i] ?? "#c1272d";
      ctx.fillRect(bx, by, b.w * w, b.h * h);
      ctx.fillStyle = "#ffd84d";
      ctx.fillRect(bx + (b.w * w) / 2 - 2, by, 4, b.h * h);
    });
  } else if (o.kind === "snowman") {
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
  } else {
    // nouveau type sans dessin de secours : bloc neutre
    ctx.fillStyle = "#c1272d";
    ctx.fillRect(x, top, w, h);
  }
}

function sledShape(ctx: CanvasRenderingContext2D, x: number, w: number, base: number): void {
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

function sled(ctx: CanvasRenderingContext2D, s: Scene): void {
  const x = SLED_OFFSET * PX;
  const w = SLED_W * PX;
  const base = GROUND - s.run.y * PX;
  const { sprites } = s;
  const airborne = s.run.y > 0.02;
  const frame = Math.floor(s.run.d / STRIDE) % 2 === 0 ? "traineau-1" : "traineau-2";
  const img = airborne
    ? (sprites["traineau-saut"] ?? sprites["traineau-1"])
    : (sprites[frame] ?? sprites["traineau-1"]);
  if (img) {
    // image entière de SLED_DISPLAY_W × SLED_DISPLAY_H m, sujet sur la boîte de collision
    const iw = SLED_DISPLAY_W * PX;
    const ih = SLED_DISPLAY_H * PX;
    sprite(ctx, img, x - (iw - w) / 2, base - ih, iw, ih);
  } else {
    sledShape(ctx, x, w, base);
  }
}

/** Dessine une image du jeu. */
export function draw(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, s: Scene): void {
  fit(canvas, ctx);
  const { sprites } = s;
  const d = s.run.d;
  sky(ctx, s.time, sprites["fond-ciel"]);
  const mountains = sprites["fond-montagnes"];
  // montagnes dessinées sur la moitié basse de l'image, village sur y 200-436 de 512, sol sur le bas
  if (mountains) tiled(ctx, mountains, d * PX * 0.15, GROUND + 10, 240);
  else hills(ctx, d, 0.15, GROUND - 70, "#16224a");
  const village = sprites["fond-village"];
  if (village) tiled(ctx, village, d * PX * 0.4, GROUND + 22, 150);
  else hills(ctx, d, 0.4, GROUND - 30, "#22356b");
  const ground = sprites["sol-neige"];
  if (ground) {
    tiled(ctx, ground, d * PX, H, 104);
  } else {
    ctx.fillStyle = "#e8efff";
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = "#c9d6f2";
    ctx.fillRect(0, GROUND, W, 3);
  }
  const left = d - SLED_OFFSET;
  for (const o of s.course.between(left - 2, left + VIEW_METERS + 2)) {
    const x = (o.x - left) * PX;
    const img = sprites[OBSTACLE_SPRITES[o.kind]];
    if (img) spriteOnBox(ctx, img, x, o.w * PX, o.h * PX, GROUND);
    else obstacleShape(ctx, o, x);
  }
  sled(ctx, s);
  snow(ctx, s.time, d);
  if (!sprites["fond-ciel"]) garland(ctx, s.time);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px system-ui, sans-serif";
  // en haut à droite : la lune du ciel est à gauche
  ctx.textAlign = "right";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4;
  ctx.fillText(`${Math.floor(d)} m`, W - 20, 76);
  ctx.shadowBlur = 0;
  if (s.phase !== "playing") {
    ctx.fillStyle = "rgba(7,11,31,0.55)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    const title = sprites.titre;
    if (s.phase === "ready" && title) {
      const tw = 540;
      const th = (tw * title.naturalHeight) / title.naturalWidth;
      sharpen(title, th * scale);
      ctx.drawImage(title, (W - tw) / 2, H / 2 - th + 10, tw, th);
    } else {
      ctx.font = "bold 34px system-ui, sans-serif";
      const text =
        s.phase === "starting"
          ? "C'est parti…"
          : s.phase === "over"
            ? "Boum ! Rejouer ?"
            : "HO! HO! HOP!";
      ctx.fillText(text, W / 2, H / 2 - 6);
    }
    ctx.font = "20px system-ui, sans-serif";
    if (s.phase !== "starting") ctx.fillText("Espace, clic ou tap pour partir", W / 2, H / 2 + 34);
  }
}
