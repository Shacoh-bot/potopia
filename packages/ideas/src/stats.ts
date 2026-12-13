import { db, type DbTx } from "@app/db";
import { z } from "zod";

/**
 * Ce que les hauts-faits lisent des idées d'un membre : des compteurs sur les idées proposées
 * depuis `since` (date de départ des hauts-faits) et les identifiants de toutes ses idées (pour
 * une carte née de son idée obtenue depuis, côté tcg), jamais leur contenu (boîte noire).
 */
export type IdeasStats = {
  /** Idées proposées depuis `since`. */
  ideas: number;
  withImage: boolean;
  /** Une de ses idées a été marquée « Doublon de… » par un admin. */
  duplicate: boolean;
  /** Une idée avec la rareté suggérée « légendaire », une avec une idée d'effet. */
  legendary: boolean;
  withEffect: boolean;
  ideaIds: string[];
};

/** Statistiques d'idées d'un membre pour les hauts-faits (serveur seulement, jamais affichées). */
export async function statsFor(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<IdeasStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const all = await (opts.tx ?? db).idea.findMany({
    where: { authorId: userId },
    select: {
      id: true,
      createdAt: true,
      imageKey: true,
      duplicateOfId: true,
      suggestedRarity: true,
      effectIdea: true,
    },
  });
  const rows = all.filter((r) => r.createdAt >= since);
  return {
    ideas: rows.length,
    withImage: rows.some((r) => r.imageKey !== null),
    duplicate: rows.some((r) => r.duplicateOfId !== null),
    legendary: rows.some((r) => r.suggestedRarity === "legendary"),
    withEffect: rows.some((r) => (r.effectIdea ?? "").trim() !== ""),
    ideaIds: all.map((r) => r.id),
  };
}
