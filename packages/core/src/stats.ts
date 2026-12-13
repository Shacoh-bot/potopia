import { db, type DbTx } from "@app/db";
import { z } from "zod";

/**
 * Ce que les hauts-faits lisent du portail pour un membre, rien d'antérieur à `since` (date de
 * départ des hauts-faits). Ni l'ancienneté ni la phrase de profil (états actuels, non datés).
 */
export type CoreStats = {
  /** Avatars enregistrés depuis `since` (événements « avatar/updated » du fil d'activité). */
  avatarUpdates: number;
};

/** Statistiques du portail d'un membre pour les hauts-faits. */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<CoreStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const avatarUpdates = await (opts.tx ?? db).activityEvent.count({
    where: { userId, app: "avatar", type: "updated", createdAt: { gte: since } },
  });
  return { avatarUpdates };
}
