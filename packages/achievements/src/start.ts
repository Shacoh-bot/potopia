import { db, type DbTx } from "@app/db";

/** Clé de la date de départ dans `achievements.meta`. */
export const TRACKING_START_KEY = "tracking_start";

/**
 * Date de départ des hauts-faits (le déploiement, posée par la migration) : rien n'est
 * rétroactif, seules les actions faites après elle comptent, recalcul compris. null si elle
 * manque (aucune évaluation n'a lieu).
 */
export async function getTrackingStart(opts?: { tx?: DbTx }): Promise<Date | null> {
  const row = await (opts?.tx ?? db).achievementMeta.findUnique({
    where: { key: TRACKING_START_KEY },
    select: { value: true },
  });
  return row?.value ?? null;
}
