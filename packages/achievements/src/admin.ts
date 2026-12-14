import { db } from "@app/db";
import { ACHIEVEMENTS } from "./catalog";
import { ACHIEVEMENT_COINS_ENABLED } from "./rewards";
import { getTrackingStart } from "./start";
import type { AchievementTracking } from "./types";
import { achievementsOpen } from "./visibility";

export interface AchievementAdminRow {
  id: string;
  name: string;
  category: string;
  /** Condition (l'admin voit aussi celle des cachés). */
  condition: string;
  hidden: boolean;
  /** Noms des paliers (vide pour un haut-fait simple). */
  tierNames: string[];
  tracking: AchievementTracking;
  tierCount: number;
  /** Paliers débloqués, tous membres confondus. */
  unlocks: number;
  /** Membres qui en ont au moins un palier. */
  members: number;
}

export interface AchievementAdminStats {
  open: boolean;
  coinsEnabled: boolean;
  /** Date de départ (interrupteur) : null tant que les hauts-faits ne sont pas démarrés. */
  trackingStart: Date | null;
  /** Hauts-faits du catalogue par état de suivi (serveur, navigateur à venir, en pause). */
  byTracking: Record<AchievementTracking, number>;
  totalUnlocks: number;
  /** Membres qui ont au moins un déblocage. */
  members: number;
  /** Un par haut-fait du catalogue, dans l'ordre du catalogue. */
  rows: AchievementAdminRow[];
}

/**
 * État des hauts-faits pour la page admin : ouverture, date de départ, nombre de déblocages par
 * haut-fait. Lecture seule ; aucun contenu ni identité de membre, seulement des comptes.
 */
export async function achievementAdminStats(): Promise<AchievementAdminStats> {
  const [trackingStart, perAchievement, pairs, users] = await Promise.all([
    getTrackingStart(),
    db.achievementUnlock.groupBy({ by: ["achievementId"], _count: { _all: true } }),
    db.achievementUnlock.groupBy({ by: ["achievementId", "userId"] }),
    db.achievementUnlock.groupBy({ by: ["userId"] }),
  ]);
  const unlocks = new Map(perAchievement.map((g) => [g.achievementId, g._count._all]));
  const holders = new Map<string, number>();
  for (const p of pairs) holders.set(p.achievementId, (holders.get(p.achievementId) ?? 0) + 1);

  const byTracking: Record<AchievementTracking, number> = { server: 0, client: 0, paused: 0 };
  for (const def of ACHIEVEMENTS) byTracking[def.tracking]++;

  return {
    open: achievementsOpen(),
    coinsEnabled: ACHIEVEMENT_COINS_ENABLED,
    trackingStart,
    byTracking,
    totalUnlocks: perAchievement.reduce((sum, g) => sum + g._count._all, 0),
    members: users.length,
    rows: ACHIEVEMENTS.map((def) => ({
      id: def.id,
      name: def.name,
      category: def.category,
      condition: def.condition,
      hidden: def.hidden,
      tierNames: def.tiers.map((t) => t.name),
      tracking: def.tracking,
      tierCount: Math.max(1, def.tiers.length),
      unlocks: unlocks.get(def.id) ?? 0,
      members: holders.get(def.id) ?? 0,
    })),
  };
}
