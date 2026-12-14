"use client";

import { type ActiveToast, AchievementToaster, pushAchievementToasts } from "@app/achievements/ui";
import { usePathname } from "next/navigation";
import { useCallback, useEffect } from "react";
import { getUnseenAchievements, markAchievementsSeen } from "@/app/actions/achievements";

/**
 * Toast des hauts-faits, monté par le layout seulement si `achievementsVisible` est vrai côté
 * serveur (admins tant que les hauts-faits sont fermés). À chaque navigation, il lit les
 * déblocages pas encore vus et les met en file ; chaque toast entré à l'écran est marqué « vu ».
 * Hauts-faits pas encore démarrés (interrupteur éteint) : le serveur ne renvoie rien, aucun toast.
 * Un composant client peut aussi pousser les déblocages renvoyés par une action serveur avec
 * `pushAchievementToasts(unlocks)` (de `@app/achievements/ui`).
 */
export function AchievementToasterHost() {
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    getUnseenAchievements().then(
      (unlocks) => {
        if (!cancelled) pushAchievementToasts(unlocks);
      },
      () => undefined, // réseau ou session : on réessaiera à la prochaine navigation
    );
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const markSeen = useCallback((toasts: ActiveToast[]) => {
    const ids = toasts.filter((t) => t.markSeen).map((t) => t.unlock.unlockId);
    if (ids.length > 0) void markAchievementsSeen(ids).catch(() => undefined);
  }, []);

  return <AchievementToaster onShown={markSeen} />;
}
