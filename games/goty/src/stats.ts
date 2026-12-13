import { db, type DbTx } from "@app/db";
import { z } from "zod";

/**
 * Ce que les hauts-faits lisent de GOTY Party pour un membre : seulement les éditions créées
 * depuis `since` (date de départ des hauts-faits ; ni les pronostics ni les phases ne sont datés).
 */
export type GotyStats = {
  /** Participant d'une édition passée en soirée (phase `live` ou `closed`). */
  partied: boolean;
  /** Pronostics justes : le jeu pronostiqué est bien le choix de la cible, rubrique révélée. */
  correctPredictions: number;
};

/** Statistiques GOTY Party d'un membre pour les hauts-faits. */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<GotyStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const client = opts.tx ?? db;
  const [partied, predictions] = await Promise.all([
    client.gotyMember.count({
      where: {
        userId,
        edition: { phase: { in: ["live", "closed"] }, createdAt: { gte: since } },
      },
    }),
    client.gotyPrediction.findMany({
      where: { userId, round: { status: "done", edition: { createdAt: { gte: since } } } },
      select: { roundId: true, targetId: true, gameId: true },
    }),
  ]);
  const choices =
    predictions.length === 0
      ? []
      : await client.gotyChoice.findMany({
          where: { OR: predictions.map((p) => ({ roundId: p.roundId, userId: p.targetId })) },
          select: { roundId: true, userId: true, gameId: true },
        });
  const chosen = new Map(choices.map((c) => [`${c.roundId}:${c.userId}`, c.gameId]));
  return {
    partied: partied > 0,
    correctPredictions: predictions.filter(
      (p) => chosen.get(`${p.roundId}:${p.targetId}`) === p.gameId,
    ).length,
  };
}
