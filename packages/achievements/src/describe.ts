import { BRAND } from "@app/config/brand";
import type { AchievementDef } from "./types";

/*
 * Texte visible d'une condition de haut-fait, avec le chiffre exact du palier (demande de
 * l'utilisateur, 21/12 : « avoir obtenu N cartes » ne doit plus s'afficher).
 * Le catalogue (généré hors dépôt) écrit le seuil « N » (ou `{n}`) : il est remplacé ici par le
 * seuil du palier concerné. Seule fonction de rendu : page des hauts-faits, toast et historique.
 */

/** « N » isolé (pas dans un mot) ou gabarit `{n}`. */
const PLACEHOLDER = /\{n\}|(?<![\p{L}\p{N}])N(?![\p{L}\p{N}])/gu;

const numberFormat = new Intl.NumberFormat(BRAND.locale);

/**
 * Condition du haut-fait pour le palier de rang `tier` (0 = haut-fait simple ou 1er palier) :
 * « Avoir obtenu 10 cartes Rares différentes… ». Palier dynamique (seuil 0, « tous les … ») :
 * « tous les ». Rang hors limites : ramené au dernier palier.
 */
export function conditionText(def: AchievementDef, tier: number): string {
  const t = def.tiers[Math.min(Math.max(tier, 0), def.tiers.length - 1)];
  if (!t) return def.condition;
  const value = t.dynamic ? "tous les" : numberFormat.format(t.threshold);
  return def.condition.replace(PLACEHOLDER, value);
}

/**
 * Palier dont la page parle : le prochain pas encore débloqué, sinon (tout débloqué) le plus haut.
 */
export function describedTier(def: AchievementDef, unlockedTiers: readonly number[]): number {
  const next = def.tiers.findIndex((_, k) => !unlockedTiers.includes(k));
  if (next >= 0) return next;
  return Math.max(0, def.tiers.length - 1);
}

/** Première phrase d'une condition, sans point final (ligne courte de l'historique). */
export function shortCondition(text: string): string {
  const end = text.search(/\.(\s|$)/);
  return end >= 0 ? text.slice(0, end) : text;
}
