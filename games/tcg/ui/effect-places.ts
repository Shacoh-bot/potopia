/*
 * Place de chaque effet visuel en carte normale (voir `visual-effects.tsx`). Module à part, sans
 * « use client » : `FinalCard` (v5.tsx) est rendu côté serveur et choisit la place des effets
 * avant de poser leurs calques. Une fonction importée d'un module client n'y est qu'une référence
 * client : l'appeler côté serveur lève une erreur.
 */

/**
 * - `art` (par défaut) : sur l'illustration seule ;
 * - `card` : sur toute la carte, encadrés compris (ligne du type et texte), sous le coût et la
 *   puissance, comme en full art : seulement un effet « art » dont la coche « Reverse » est
 *   cochée (`EffectTuning.reverse`) ;
 * - `frame` : sur toute la carte, au-dessus de la bordure mais sous les encadrés (effets de cadre) ;
 * - `image` : l'effet redessine l'illustration, posé juste sur elle, sous tout le reste.
 */
export type EffectPlace = "art" | "card" | "frame" | "image";

/**
 * Place des effets qui ne vont pas sur l'illustration seule, par clé du catalogue. Règle du
 * 29/11/2026 : en carte normale, un effet qu'on active d'une simple coche ne couvre que
 * l'illustration (éclair, aurore, particules, brumes, fumées… compris) ; la coche « Reverse » de
 * la fiche l'étend à toute la carte.
 */
const EFFECT_PLACES: Record<string, EffectPlace> = {
  orbite: "frame",
  prisme: "frame",
  flux: "frame",
  halo: "frame",
  neon: "frame",
  lenticulaire: "image",
  vieuxfilm: "image",
  vieuxfilmsepia: "image",
  surveillance: "image",
  pluievitre: "image",
  filmnoir: "image",
  orage: "image",
  faisceaux: "image",
  lueurfeu: "image",
  vhs: "image",
  vhsusee: "image",
  boum: "image",
  gyrophare: "image",
  feuxartifice: "image",
  bulles: "image",
  phare: "image",
  etoiles: "image",
  neonpanne: "image",
  poussiere: "image",
  nuagepet: "image",
  vapeur: "image",
  brumesol: "image",
  sousleau: "image",
  cascade: "image",
  chenillard: "image",
  filante: "image",
  confettis: "image",
  neige: "image",
  etincelles: "image",
  nuages: "image",
  mouches: "image",
  embruns: "image",
  glitch: "image",
  or: "image",
  aquarelle: "image",
  cosmos: "image",
  vitrail: "image",
  energie: "image",
  parallaxe: "image",
  mirage: "image",
  givre: "frame",
};

/**
 * Effets retirés (règle du 25/11/2026) : ils cachent le cadre de rareté, qui montre la rareté.
 * Ils ne se choisissent plus dans l'éditeur et ne s'affichent plus ; le réglage des cartes qui les
 * ont déjà reste enregistré (rien effacé). Halo, givre, orbite et néon restent permis.
 * Embruns : refusé par l'utilisateur (choix du 29/11/2026) alors qu'il était déjà en ligne ;
 * retiré de même, sans toucher à la base.
 */
export const RETIRED_EFFECTS: readonly string[] = ["prisme", "flux", "embruns"];

/** L'effet est-il retiré (ni choisi ni affiché) ? */
export function isRetiredEffect(effectKey: string): boolean {
  return RETIRED_EFFECTS.includes(effectKey);
}

/**
 * L'effet peut-il s'étendre à toute la carte normale (coche « Reverse ») ? Oui pour ceux posés
 * sur l'illustration ; non pour ceux de cadre et ceux qui redessinent l'illustration (étendus,
 * ils poseraient l'illustration sur toute la carte).
 */
export function canReverseEffect(effectKey: string): boolean {
  return (EFFECT_PLACES[effectKey] ?? "art") === "art";
}

/**
 * Effets « art » étendus d'office à toute la carte normale (coche « Reverse » cochée par défaut,
 * décochable) : l'averse doit couvrir toute la carte (demande du 29/11/2026).
 */
export const REVERSE_BY_DEFAULT: readonly string[] = ["averse"];

/** Coche « Reverse » de l'effet sans réglage enregistré. */
export function effectReverseDefault(effectKey: string): boolean {
  return REVERSE_BY_DEFAULT.includes(effectKey);
}

/**
 * Place de l'effet en carte normale : illustration, toute la carte (coche « Reverse » d'un effet
 * qui le permet), par-dessus la bordure, ou l'image redessinée.
 */
export function effectPlace(effectKey: string, tuning?: { reverse?: boolean }): EffectPlace {
  const place = EFFECT_PLACES[effectKey] ?? "art";
  const reverse = tuning?.reverse ?? effectReverseDefault(effectKey);
  return place === "art" && reverse ? "card" : place;
}
