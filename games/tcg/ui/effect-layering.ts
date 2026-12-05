/**
 * Empilement des effets placés, sans React : module ordinaire (pas « use client ») pour que les
 * composants serveur (`FinalCard` dans v5.tsx) puissent l'appeler. Une fonction exportée d'un
 * module « use client » n'est, côté serveur, qu'une référence client : l'appeler fait planter le
 * rendu serveur (React #441, /admin/cartes le 05/12).
 */

/**
 * Vrai quand un effet placé plus bas dans la même pile (`keys`, du dessous au dessus) a déjà
 * redessiné l'illustration : l'effet `keys[i]` se pose alors sans la sienne (`ArtBelow`).
 */
export function artDrawnBelow(keys: readonly string[], i: number): boolean {
  return keys.slice(0, i).some((k) => SCENE_ART.has(k));
}

/** Effets placés qui redessinent l'illustration sous leurs calques (`SceneArt`). */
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
]);
