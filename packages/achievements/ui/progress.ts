import { BRAND, formatCurrency } from "@app/config/brand";
import { conditionText, describedTier, shortCondition } from "../src/describe";
import {
  type AchievementProgressView,
  type AchievementRank,
  rankOf,
  type UnlockView,
} from "../src/types";

/*
 * Page « Mes hauts-faits » : mise en forme pure des lignes de `getProgress` (sans React).
 */

export interface AchievementRowModel {
  id: string;
  /** « ??? » pour un caché pas encore débloqué. */
  name: string;
  /** Condition, ou l'indice d'un caché pas encore débloqué. */
  description: string;
  category: string;
  /** Noms des paliers ; vide pour un caché pas encore débloqué (rien de son contenu ne sort). */
  tierNames: string[];
  hiddenLocked: boolean;
  locked: boolean;
  /** Rang et palier de l'icône : le plus haut palier débloqué, sinon le premier. */
  rank: AchievementRank;
  tier: number;
  tierCount: number;
  /** Paliers débloqués (1 au plus pour un haut-fait simple). */
  unlockedCount: number;
  /** Prochain palier : « Prochain palier : 15 journées (12 pour l'instant) », null si fini ou caché. */
  next: string | null;
  /** Date du dernier déblocage (jour), null s'il n'y en a pas. */
  lastUnlockedAt: string | null;
  /** Étiquette d'état : « Bientôt » (suivi par le navigateur, à venir) ou « En pause ». */
  status: "Bientôt" | "En pause" | null;
  memberShare: number;
}

const dateFormat = new Intl.DateTimeFormat(BRAND.locale, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: BRAND.timeZone,
});

export function formatUnlockDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export function achievementRow(view: AchievementProgressView): AchievementRowModel {
  const { def } = view;
  const tierCount = Math.max(1, def.tiers.length);
  const unlockedTiers = [...new Set(view.unlocked.map((u) => u.tier))].sort((a, b) => a - b);
  const unlockedCount = Math.min(tierCount, unlockedTiers.length);
  const top = unlockedTiers.at(-1);
  const tier = top ?? 0;
  const coins = def.tiers[tier]?.proposedCoins ?? def.proposedCoins;
  const locked = unlockedCount === 0;
  const hiddenLocked = def.hidden && locked;

  let next: string | null = null;
  const nextTier = def.tiers.find((_, k) => !unlockedTiers.includes(k));
  if (!hiddenLocked && nextTier && !nextTier.dynamic) {
    next =
      view.value === null
        ? `Prochain palier : ${nextTier.label}`
        : `Prochain palier : ${nextTier.label} (${new Intl.NumberFormat(BRAND.locale).format(view.value)} pour l'instant)`;
  }

  const last = view.unlocked.reduce<string | null>(
    (acc, u) => (acc === null || u.unlockedAt > acc ? u.unlockedAt : acc),
    null,
  );

  return {
    id: def.id,
    name: hiddenLocked ? "???" : def.name,
    description: hiddenLocked
      ? (def.hint ?? "Haut-fait secret.")
      : conditionText(def, describedTier(def, unlockedTiers)),
    category: def.category,
    tierNames: hiddenLocked ? [] : def.tiers.map((t) => t.name),
    hiddenLocked,
    locked,
    rank: rankOf(coins),
    tier,
    tierCount,
    unlockedCount,
    next,
    lastUnlockedAt: last,
    status: def.tracking === "client" ? "Bientôt" : def.tracking === "paused" ? "En pause" : null,
    memberShare: view.memberShare,
  };
}

export interface AchievementGroup {
  category: string;
  rows: AchievementRowModel[];
  unlocked: number;
}

/** Groupes par catégorie, dans l'ordre du catalogue. */
export function groupByCategory(views: readonly AchievementProgressView[]): AchievementGroup[] {
  const groups = new Map<string, AchievementGroup>();
  for (const view of views) {
    const row = achievementRow(view);
    let group = groups.get(view.def.category);
    if (!group) {
      group = { category: view.def.category, rows: [], unlocked: 0 };
      groups.set(view.def.category, group);
    }
    group.rows.push(row);
    if (!row.locked) group.unlocked++;
  }
  return [...groups.values()];
}

export interface AchievementTotals {
  /** Hauts-faits dont au moins un palier est débloqué. */
  achievements: number;
  achievementsTotal: number;
  /** Paliers débloqués (un haut-fait simple compte pour un palier). */
  tiers: number;
  tiersTotal: number;
}

export function achievementTotals(views: readonly AchievementProgressView[]): AchievementTotals {
  let achievements = 0;
  let tiers = 0;
  let tiersTotal = 0;
  for (const view of views) {
    const row = achievementRow(view);
    if (!row.locked) achievements++;
    tiers += row.unlockedCount;
    tiersTotal += row.tierCount;
  }
  return { achievements, achievementsTotal: views.length, tiers, tiersTotal };
}

/** Un des derniers déblocages, avec de quoi afficher son détail (haut-fait débloqué : rien de caché). */
export interface RecentUnlockModel extends UnlockView {
  /** Condition du haut-fait au chiffre du palier obtenu (null s'il n'est plus au catalogue). */
  condition: string | null;
  /**
   * Ligne courte de l'historique : « Avoir obtenu 10 cartes Rares différentes · +100 PotoCoins »
   * (pièces réellement versées, lues à la transaction liée), null s'il n'est plus au catalogue.
   */
  summary: string | null;
  /** Seuil du palier (« 7 journées »), null pour un haut-fait simple. */
  tierLabel: string | null;
}

/** Derniers déblocages complétés par la condition et le seuil de leur palier, lus au catalogue. */
export function recentUnlockModels(
  recent: readonly UnlockView[],
  progress: readonly AchievementProgressView[],
): RecentUnlockModel[] {
  const defs = new Map(progress.map((view) => [view.def.id, view.def]));
  return recent.map((unlock) => {
    const def = defs.get(unlock.achievementId);
    const tier = def && def.tiers.length > 0 ? def.tiers[unlock.tier] : undefined;
    const condition = def ? conditionText(def, unlock.tier) : null;
    const gain = unlock.coins > 0 ? `+${formatCurrency(unlock.coins)}` : null;
    const summary = condition
      ? [shortCondition(condition), gain].filter((part) => part !== null).join(" · ")
      : null;
    return { ...unlock, condition, summary, tierLabel: tier?.label ?? null };
  });
}
