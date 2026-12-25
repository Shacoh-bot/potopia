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
 * Images qui ont aussi une version 2× (`<nom>@2x.webp`) : traîneau et obstacles du site. La 1×
 * suffit tant que le canvas fait moins de `HI_RES_WIDTH` px réels (largeur × devicePixelRatio) :
 * le sprite y est toujours affiché plus petit que sa source ; au-delà (très grand écran), la 2×.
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
]);
export const HI_RES_WIDTH = 3600;

/** Version à charger pour un canvas de `deviceWidth` px réels. */
export function spriteUrl(name: SpriteName, deviceWidth = 0): string {
  const hi = deviceWidth >= HI_RES_WIDTH && HI_RES.has(name);
  return `${SPRITE_BASE}${name}${hi ? "@2x" : ""}.webp`;
}

/** Lance le chargement de toutes les images ; l'objet rendu se remplit au fil des chargements. */
export function loadSprites(deviceWidth = 0): Sprites {
  const sprites: Sprites = {};
  for (const name of SPRITE_NAMES) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.naturalWidth > 0) sprites[name] = img;
    };
    img.src = spriteUrl(name, deviceWidth);
  }
  return sprites;
}
