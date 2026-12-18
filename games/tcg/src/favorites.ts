import { db, type DbTx, withTx } from "@app/db";
import { z } from "zod";
import { type Admin, CardInputError } from "./cards";

/*
 * Cartes favorites d'un membre (`favorite_cards`) et petit Potodex de l'accueil : les favorites en
 * premier, puis les dernières cartes obtenues.
 */

type Player = Admin & { id: string };

/** Nombre de cartes favorites au plus. */
export const MAX_FAVORITES = 3;

const cardIdInput = z.object({ cardId: z.string().trim().min(1).max(64) });

/** Ids des cartes favorites du membre, de la plus ancienne à la plus récente. */
export async function listFavoriteCardIds(player: Player): Promise<string[]> {
  const rows = await db.tcgFavoriteCard.findMany({
    where: { userId: player.id },
    orderBy: { createdAt: "asc" },
    select: { cardId: true },
  });
  return rows.map((r) => r.cardId);
}

/**
 * Ajoute ou retire une carte des favorites. Seule une carte possédée peut devenir favorite ; à la
 * 4e, refus avec un message (« retire-en une d'abord »), rien n'est remplacé en silence.
 */
export async function toggleFavoriteCard(
  player: Player,
  input: z.input<typeof cardIdInput>,
  opts?: { tx?: DbTx },
): Promise<{ favorite: boolean }> {
  const { cardId } = cardIdInput.parse(input);
  return withTx(async (tx) => {
    // une bascule à la fois par membre : deux clics simultanés ne dépassent pas MAX_FAVORITES
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tcg-favorites-${player.id}`}))`;
    const key = { userId_cardId: { userId: player.id, cardId } };
    const existing = await tx.tcgFavoriteCard.findUnique({ where: key });
    if (existing) {
      await tx.tcgFavoriteCard.delete({ where: key });
      return { favorite: false };
    }
    const owned = await tx.tcgOwnedCard.findFirst({ where: { userId: player.id, cardId } });
    if (!owned) throw new CardInputError("Seule une carte que tu possèdes peut être favorite.");
    const count = await tx.tcgFavoriteCard.count({ where: { userId: player.id } });
    if (count >= MAX_FAVORITES) {
      throw new CardInputError(`${MAX_FAVORITES} favorites au plus : retire-en une d'abord.`);
    }
    await tx.tcgFavoriteCard.create({ data: { userId: player.id, cardId } });
    return { favorite: true };
  }, opts);
}

/** Carte du petit Potodex de l'accueil. */
export type MiniDexCard = {
  id: string;
  name: string;
  rarity: string;
  number: number | null;
  imageKey: string | null;
  favorite: boolean;
};

/** Petit Potodex de l'accueil : les favorites d'abord, puis les dernières cartes obtenues. */
export async function getMiniPotodex(player: Player, size = 9): Promise<MiniDexCard[]> {
  const take = Math.min(Math.max(Math.trunc(size), 1), 30);
  const [favIds, recent] = await Promise.all([
    listFavoriteCardIds(player),
    db.tcgOwnedCard.findMany({
      where: { userId: player.id, card: { deletedAt: null } },
      orderBy: { firstAt: "desc" },
      take: take * 3,
      select: { cardId: true },
    }),
  ]);
  const ids = [...new Set([...favIds, ...recent.map((r) => r.cardId)])].slice(0, take);
  const cards = await db.tcgCard.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { id: true, name: true, rarity: true, number: true, imageKey: true },
  });
  const byId = new Map(cards.map((c) => [c.id, c]));
  return ids.flatMap((id) => {
    const c = byId.get(id);
    return c ? [{ ...c, rarity: String(c.rarity), favorite: favIds.includes(id) }] : [];
  });
}
