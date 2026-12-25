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
  "obstacle-cheminee",
  "obstacle-bonhomme",
  "obstacle-cadeaux",
  "fond-ciel",
  "fond-montagnes",
  "fond-village",
  "sol-neige",
  "titre",
] as const;

/** Images attendues plus tard (titre « HO! HO! HOP! ») : l'ancien titre sert de repli. */
export const OPTIONAL_SPRITE_NAMES = ["titre-hohohop"] as const;

export type SpriteName = (typeof SPRITE_NAMES)[number] | (typeof OPTIONAL_SPRITE_NAMES)[number];
/** Images chargées ; une image absente ou en erreur n'y est jamais. */
export type Sprites = Partial<Record<SpriteName, HTMLImageElement>>;

export function spriteUrl(name: SpriteName): string {
  return `${SPRITE_BASE}${name}.webp`;
}

/** Lance le chargement de toutes les images ; l'objet rendu se remplit au fil des chargements. */
export function loadSprites(): Sprites {
  const sprites: Sprites = {};
  for (const name of [...SPRITE_NAMES, ...OPTIONAL_SPRITE_NAMES]) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.naturalWidth > 0) sprites[name] = img;
    };
    img.src = spriteUrl(name);
  }
  return sprites;
}
