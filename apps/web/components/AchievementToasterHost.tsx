"use client";

import type { UnlockView } from "@app/achievements";
import { type ActiveToast, AchievementToaster, pushAchievementToasts } from "@app/achievements/ui";
import { usePathname } from "next/navigation";
import { useCallback, useEffect } from "react";
import { markAchievementsSeen } from "@/app/actions/achievements";
import { onSiteWrite } from "@/lib/site-writes";

const UNSEEN_URL = "/api/achievements/unseen";
/** Délai après une action avant de lire les déblocages (regroupe les actions rapprochées). */
const CHECK_DELAY_MS = 250;

export { isSiteWrite } from "@/lib/site-writes";

/**
 * Toast des hauts-faits, monté une fois par le layout seulement si `achievementsVisible` est vrai
 * côté serveur. Les déblocages pas encore vus sont lus :
 * - à chaque navigation ;
 * - juste après chaque action du site (fin d'une partie de DOUZE, TROIS ou Pose JoJo, ouverture
 *   d'un booster, achat, Potodex…), sur la page où se trouve le membre, sans recharger : le host
 *   observe les écritures envoyées par `fetch` (routes /api et server actions, `onSiteWrite`) et relit les
 *   déblocages quand l'une d'elles se termine ;
 * - au retour sur l'onglet.
 * Chaque toast entré à l'écran est marqué « vu » ; un même déblocage n'est jamais affiché deux
 * fois (file dédoublonnée par id). Hauts-faits éteints : le serveur ne renvoie rien.
 */
export function AchievementToasterHost() {
  const pathname = usePathname();

  const check = useCallback(async () => {
    try {
      const res = await fetch(UNSEEN_URL, { cache: "no-store" });
      if (res.ok) pushAchievementToasts((await res.json()) as UnlockView[]);
    } catch {
      // réseau ou session : on réessaiera à la prochaine action ou navigation
    }
  }, []);

  useEffect(() => {
    void check();
  }, [pathname, check]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void check(), CHECK_DELAY_MS);
    };
    // observateur commun des écritures du site (le solde du cadre avatar s'y abonne aussi)
    const unsubscribe = onSiteWrite(schedule);
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
    };
  }, [check]);

  const markSeen = useCallback((toasts: ActiveToast[]) => {
    const ids = toasts.filter((t) => t.markSeen).map((t) => t.unlock.unlockId);
    if (ids.length > 0) void markAchievementsSeen(ids).catch(() => undefined);
  }, []);

  return <AchievementToaster onShown={markSeen} />;
}
