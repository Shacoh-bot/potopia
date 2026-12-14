import { db, type DbTx, withTx } from "@app/db";
import { resetCardHistory } from "@app/tcg";

/** Clé de la date de départ dans `achievements.meta`. */
export const TRACKING_START_KEY = "tracking_start";

/**
 * Date de départ des hauts-faits, qui sert d'interrupteur : null (éteint) tant qu'un admin ne les
 * a pas démarrés (`startAchievementTracking`). Éteint : rien n'est évalué, aucun compteur ni chose
 * vue n'est noté, aucun toast n'est lu, le recalcul ne fait rien. Allumé : rien n'est rétroactif,
 * seules les actions faites après cette date comptent, recalcul compris.
 */
export async function getTrackingStart(opts?: { tx?: DbTx }): Promise<Date | null> {
  const row = await (opts?.tx ?? db).achievementMeta.findUnique({
    where: { key: TRACKING_START_KEY },
    select: { value: true },
  });
  return row?.value ?? null;
}

/** Hauts-faits allumés : date de départ posée et atteinte (`now`, maintenant par défaut). */
export async function isTrackingOn(opts?: { tx?: DbTx; now?: Date }): Promise<boolean> {
  const since = await getTrackingStart(opts);
  return since !== null && (opts?.now ?? new Date()) >= since;
}

/**
 * Allume les hauts-faits (bouton admin « Démarrer les hauts-faits »), dans une transaction et dans
 * cet ordre : vide l'historique des cartes obtenues (`resetCardHistory` du module tcg : une carte
 * obtenue avant l'allumage ne compte jamais), puis pose `tracking_start = now()`. Idempotent : déjà
 * allumés, rien n'est vidé et la date ne change pas (`ON CONFLICT DO NOTHING`). `started` : vrai si
 * cet appel les a allumés. Pas d'extinction par le site : supprimer la ligne `tracking_start` de
 * `achievements.meta` à la main.
 */
export async function startAchievementTracking(opts?: {
  tx?: DbTx;
}): Promise<{ start: Date; started: boolean }> {
  return withTx(async (tx) => {
    const existing = await getTrackingStart({ tx });
    if (existing) return { start: existing, started: false };
    await resetCardHistory({ tx });
    const inserted = await tx.$executeRaw`
      INSERT INTO "achievements"."meta" ("key", "value") VALUES (${TRACKING_START_KEY}, now())
      ON CONFLICT DO NOTHING`;
    const start = await getTrackingStart({ tx });
    if (!start) throw new Error("date de départ des hauts-faits non enregistrée");
    return { start, started: inserted === 1 };
  }, opts);
}
