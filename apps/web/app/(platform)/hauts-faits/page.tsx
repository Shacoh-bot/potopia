import {
  achievementsVisible,
  getProgress,
  getTrackingStart,
  rewardCoins,
  recentUnlocks,
} from "@app/achievements";
import { AchievementsView } from "@app/achievements/ui";
import { isAdmin } from "@app/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { getCurrentMember } from "@/lib/session";

export const metadata: Metadata = { title: "Mes hauts-faits" };

/**
 * « Mes hauts-faits » : tous les hauts-faits du catalogue, par catégorie, avec les paliers du
 * membre, la part des membres qui les ont et ses 5 derniers déblocages (cliquables), avec
 * recherche et filtre par catégorie. Réservée aux admins tant que les hauts-faits sont fermés
 * (`achievementsVisible`, côté serveur) : 404 pour les autres. Pas encore démarrés (pas de date de
 * départ) : un bandeau le dit.
 */
export default async function AchievementsPage() {
  const user = await getCurrentMember();
  if (!achievementsVisible({ isAdmin: isAdmin(user.discordId) })) notFound();
  const [progress, recent, trackingStart] = await Promise.all([
    getProgress(user.id),
    recentUnlocks(user.id, 5),
    getTrackingStart(),
  ]);
  // PotoCoins versés par les paliers débloqués (barème de rewards.ts, crédité au déblocage).
  const coinsEarned = progress.reduce(
    (sum, p) => sum + p.unlocked.reduce((s, u) => s + rewardCoins(p.def, u.tier), 0),
    0,
  );
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb />
      <AchievementsView
        progress={progress}
        recent={recent}
        coinsEarned={coinsEarned}
        trackingStart={trackingStart?.toISOString() ?? null}
      />
    </div>
  );
}
