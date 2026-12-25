/*
 * Images de HO! HO! HOP! (créations originales de l'illustrateur, converties en WebP) :
 * `apps/web/public/event/noel-2026/<nom>.webp`. Chacune est facultative : tant qu'une image
 * manque (pas encore déposée, erreur de chargement), le dessin en formes simples la remplace.
 */

export const SPRITE_BASE = "/event/noel-2026/";

export const SPRITE_NAMES = [
  "traineau-1",
  "traineau-2",
  "traineau-saut",
  "obstacle-sapin",
  "obstacle-bonhomme",
  "obstacle-cadeaux",
  "obstacle-booster-potomon",
  "obstacle-carte-potodex",
  "obstacle-trophee",
  "obstacle-pose-originale",
  "obstacle-jeton-douze",
  "obstacle-lettres-trois",
  "obstacle-canard-noel",
  "obstacle-potocoins",
  "fond-ciel",
  "fond-montagnes",
  "fond-village",
  "sol-neige",
  "titre",
] as const;

export type SpriteName = (typeof SPRITE_NAMES)[number];
/** Images chargées ; une image absente ou en erreur n'y est jamais. */
export type Sprites = Partial<Record<SpriteName, HTMLImageElement>>;

/**
 * Images qui ont aussi une version 2× (`<nom>@2x.webp`) : traîneau, obstacles du site et fonds (le sol a
 * une « 2× » en 3×, même proportion). La 1× est
 * chargée d'abord ; dès qu'elle est dessinée plus grande que sa taille réelle (px réels = px logiques
 * × échelle du canvas, devicePixelRatio compris), `sharpen` charge la 2×, qui la remplace à l'arrivée.
 * Une image sans 2× (titre, sapin, bonhomme, cadeaux) reste en 1× : pas de source plus grande.
 */
export const HI_RES: ReadonlySet<SpriteName> = new Set<SpriteName>([
  "traineau-1",
  "traineau-2",
  "traineau-saut",
  "obstacle-booster-potomon",
  "obstacle-carte-potodex",
  "obstacle-trophee",
  "obstacle-pose-originale",
  "obstacle-jeton-douze",
  "obstacle-lettres-trois",
  "obstacle-canard-noel",
  "obstacle-potocoins",
  "fond-ciel",
  "fond-montagnes",
  "fond-village",
  "sol-neige",
]);
/** Adresse d'une image, en 1× ou en 2× (si elle en a une). */
export function spriteUrl(name: SpriteName, hi = false): string {
  return `${SPRITE_BASE}${name}${hi && HI_RES.has(name) ? "@2x" : ""}.webp`;
}

/**
 * Faut-il la 2× ? Oui dès que l'image est affichée plus haute (px réels) que la 1× chargée et
 * qu'une 2× existe. Pur, testé.
 */
export function needsHiRes(name: SpriteName, shownHeight: number, naturalHeight: number): boolean {
  return HI_RES.has(name) && shownHeight > naturalHeight;
}

/** Image 1× chargée -> son nom et l'objet `Sprites` à compléter quand la 2× arrive. */
const origin = new WeakMap<HTMLImageElement, { name: SpriteName; sprites: Sprites }>();

function load(sprites: Sprites, name: SpriteName, hi: boolean): HTMLImageElement {
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    if (img.naturalWidth > 0) sprites[name] = img;
  };
  img.src = spriteUrl(name, hi);
  return img;
}

/** Lance le chargement de toutes les images (1×) ; l'objet rendu se remplit au fil des chargements. */
export function loadSprites(): Sprites {
  const sprites: Sprites = {};
  for (const name of SPRITE_NAMES) origin.set(load(sprites, name, false), { name, sprites });
  return sprites;
}

/**
 * Appelée à chaque dessin d'une image : si elle est affichée à `shownHeight` px réels, plus haute
 * que sa 1×, charge sa 2× (une seule fois). La 1× reste dessinée en attendant (ou si la 2× échoue).
 */
export function sharpen(img: HTMLImageElement, shownHeight: number): void {
  const from = origin.get(img);
  if (!from || !needsHiRes(from.name, shownHeight, img.naturalHeight)) return;
  origin.delete(img);
  load(from.sprites, from.name, true);
}
