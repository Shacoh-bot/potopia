/**
 * Empilement des effets qui redessinent l'illustration, sans React : module ordinaire (pas « use
 * client ») pour que les composants serveur (`FinalCard` dans v5.tsx) puissent l'appeler. Une
 * fonction exportée d'un module « use client » n'est, côté serveur, qu'une référence client :
 * l'appeler fait planter le rendu serveur (React #441, /admin/cartes le 05/12).
 *
 * Deux familles d'effets `image` :
 * - `SCENE_ART` : l'illustration telle quelle (ou dans un filtre fixe posé sur elle seule) sous des
 *   calques de scène (nuages, faisceaux, neige qui tombe…) ; posés sur un autre effet qui a déjà
 *   dessiné l'illustration, ils retirent la leur (`SceneArt`) et se superposent ;
 * - `ART_TRANSFORMEE` : l'illustration elle-même changée (filtre, déformation, matière : VHS, vieux
 *   film, or, cosmos, mirage…). Ils passent sous les effets de scène. Deux d'entre eux ne se
 *   superposent pas : celui du dessus redessine l'illustration à sa façon et cache l'autre.
 * Depuis le 05/12 (« les effets doivent se superposer, pas s'effacer »), l'ordre des coches ne
 * compte plus : transformée d'abord, scènes ensuite (`stackImageEffects`).
 */

/** Effets qui posent une scène sur l'illustration redessinée telle quelle (`SceneArt`). */
export const SCENE_ART: ReadonlySet<string> = new Set([
  "vapeur",
  "nuagepet",
  "poussiere",
  "cascade",
  "chenillard",
  "etincelles",
  "faisceaux",
  "gyrophare",
  "phare",
  "lueurfeu",
  "feuxartifice",
  "bulles",
  "mouches",
  "boum",
  "nuages",
  "brumesol",
  "sousleau",
  "filante",
  "confettis",
  "embruns",
  "neonpanne",
]);

/** Effets qui redessinent l'illustration transformée (un seul se voit, sous les scènes). */
export const ART_TRANSFORMEE: ReadonlySet<string> = new Set([
  "lenticulaire",
  "vieuxfilm",
  "vieuxfilmsepia",
  "surveillance",
  "pluievitre",
  "filmnoir",
  "orage",
  "vhs",
  "vhsusee",
  "neige",
  "glitch",
  "or",
  "aquarelle",
  "cosmos",
  "vitrail",
  "energie",
  "parallaxe",
  "mirage",
]);

/** Effets `image` du dessous au dessus : l'illustration transformée d'abord, les scènes ensuite. */
export function stackImageEffects(keys: readonly string[]): string[] {
  return [...keys.filter((k) => !SCENE_ART.has(k)), ...keys.filter((k) => SCENE_ART.has(k))];
}

/**
 * Vrai quand un effet plus bas dans la même pile (`keys`, du dessous au dessus) a déjà redessiné
 * l'illustration : l'effet `keys[i]` se pose alors sans la sienne (`ArtBelow`).
 */
export function artDrawnBelow(keys: readonly string[], i: number): boolean {
  return keys.slice(0, i).some((k) => SCENE_ART.has(k) || ART_TRANSFORMEE.has(k));
}
