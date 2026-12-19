import { ForbiddenError, getUser, isAdmin, notify } from "@app/core";
import { db, type DbTx, withTx } from "@app/db";
import { z } from "zod";

/*
 * Dons de boosters par un admin (page « Dons aux membres », /admin/dons), « au cas où bug » :
 * `count` boosters ajoutés à l'inventaire du membre (lignes ADMIN de `booster_credits`, période =
 * id du don), hors limite d'achat de la semaine (qui ne compte que les PURCHASE). Chaque don est
 * noté au journal `booster_gifts` (qui, à qui, combien, quand, motif facultatif).
 */

/** Boosters donnés en une fois, au plus. */
export const MAX_BOOSTER_GIFT = 50;

const giftInput = z.object({
  actor: z.object({ id: z.string().min(1), discordId: z.string().nullable() }),
  userId: z.string().min(1),
  count: z.number().int().min(1).max(MAX_BOOSTER_GIFT),
  reason: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((r) => (r ? r : null)),
});

/** Don de boosters noté au journal. */
export type BoosterGift = {
  id: string;
  actorId: string;
  userId: string;
  count: number;
  reason: string | null;
  createdAt: Date;
};

/**
 * Donne `count` boosters à un membre (admins seulement, revérifié ici côté serveur), dans une
 * transaction : don au journal, boosters dans l'inventaire, notification du membre.
 */
export async function giftBoosters(
  input: z.input<typeof giftInput>,
  opts?: { tx?: DbTx },
): Promise<BoosterGift> {
  const { actor, userId, count, reason } = giftInput.parse(input);
  if (!isAdmin(actor.discordId)) throw new ForbiddenError("Réservé aux admins.");
  if (!(await getUser(userId))) throw new Error("Membre introuvable.");
  return withTx(async (tx) => {
    const gift = await tx.tcgBoosterGift.create({
      data: { actorId: actor.id, userId, count, reason },
    });
    await tx.tcgBoosterCredit.createMany({
      data: Array.from({ length: count }, (_, seq) => ({
        userId,
        kind: "ADMIN" as const,
        period: gift.id,
        seq,
      })),
    });
    const what = count === 1 ? "1 booster" : `${count} boosters`;
    await notify(
      {
        userId,
        title: `Un admin t'a offert ${what}${reason ? ` : ${reason}` : ""}`,
        link: "/boosters",
      },
      { tx },
    );
    return gift;
  }, opts);
}

/** Derniers dons de boosters, du plus récent au plus ancien (page admin). */
export async function listBoosterGifts(limit = 20): Promise<BoosterGift[]> {
  return db.tcgBoosterGift.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
  });
}

const actorInput = z.object({ discordId: z.string().nullable() });

/** Boosters d'un membre : à ouvrir (stock actuel) et déjà ouverts (hors ouvertures d'essai). */
export type MemberBoosterCount = { userId: string; toOpen: number; opened: number };

/**
 * Nombre de boosters par membre pour la page admin des dons (admins seulement, revérifié ici côté
 * serveur) : `toOpen` = boosters de l'inventaire pas encore ouverts, `opened` = ouvertures hors
 * essais (`is_test`). Seuls les membres qui ont au moins un booster (à ouvrir ou ouvert) figurent.
 */
export async function listMemberBoosterCounts(
  actor: z.input<typeof actorInput>,
): Promise<MemberBoosterCount[]> {
  if (!isAdmin(actorInput.parse(actor).discordId)) throw new ForbiddenError("Réservé aux admins.");
  const [stock, openings] = await Promise.all([
    db.tcgBoosterCredit.groupBy({
      by: ["userId"],
      where: { openedAt: null },
      _count: { _all: true },
    }),
    db.tcgBoosterOpening.groupBy({
      by: ["userId"],
      where: { isTest: false },
      _count: { _all: true },
    }),
  ]);
  const counts = new Map<string, MemberBoosterCount>();
  const entry = (userId: string) => {
    const found = counts.get(userId) ?? { userId, toOpen: 0, opened: 0 };
    counts.set(userId, found);
    return found;
  };
  for (const row of stock) entry(row.userId).toOpen = row._count._all;
  for (const row of openings) entry(row.userId).opened = row._count._all;
  return [...counts.values()];
}
