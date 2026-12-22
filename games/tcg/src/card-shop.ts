import { randomUUID } from "node:crypto";
import { formatCurrency } from "@app/config/brand";
import { isAdmin } from "@app/core";
import { db, type DbTx, withTx } from "@app/db";
import { credit, debit, InsufficientFundsError } from "@app/economy";
import { z } from "zod";
import { lockPlayer } from "./boosters";
import { CARD_LAYOUTS, type CardLayout, type CardRarityId, isDuplicateNote } from "./card-rules";
import { type Admin, isSetPublished } from "./cards";
import { recordCardGains } from "./history";
import { TcgShopError } from "./shop-errors";

/*
 * Achat d'une carte manquante et désenchantement (réglages retenus le 13/12/2026), pour tout membre
 * connecté, cartes des sets publiés seulement. Solde débité ou crédité par @app/economy dans la
 * même transaction que la collection (`owned_cards`) et l'historique (`card_history`).
 */

/**
 * Prix d'achat d'une carte manquante (sa version normale), par rareté. Barème C choisi par
 * l'utilisateur le 19/12 (avant : 200 / 400 / 1 000 / 2 400 / 6 000 / 15 000 / 40 000).
 */
export const CARD_PRICES: Readonly<Record<CardRarityId, number>> = {
  common: 2_000,
  uncommon: 4_000,
  rare: 6_000,
  epic: 10_000,
  legendary: 20_000,
  sr: 40_000,
  ssr: 80_000,
};

/**
 * Gain du désenchantement d'un exemplaire en version normale, par rareté. 19/12 : tout ×1,25
 * (arrondi à 5) quand les cartes 4 et 5 ont perdu des épiques et des légendaires, pour garder la
 * valeur moyenne d'un paquet désenchanté (≈ 729 avant, ≈ 588 sans ajustement, ≈ 740 après).
 */
export const DISENCHANT_VALUES: Readonly<Record<CardRarityId, number>> = {
  common: 20,
  uncommon: 40,
  rare: 95,
  epic: 225,
  legendary: 560,
  sr: 1_400,
  ssr: 3_750,
};

/** Une full art se désenchante ce multiple de la version normale. */
export const FULL_ART_DISENCHANT_FACTOR = 4;

/** Gain du désenchantement d'un exemplaire de cette rareté dans cette version. */
export function disenchantValue(rarity: CardRarityId, version: CardLayout): number {
  return DISENCHANT_VALUES[rarity] * (version === "fullart" ? FULL_ART_DISENCHANT_FACTOR : 1);
}

type Player = Admin & { id: string };

const playerSchema = z.object({ id: z.string().min(1), discordId: z.string().nullable() });

/** Carte d'un set que ce joueur peut voir (publié, ou tout set pour un admin), hors corbeille. */
async function findShopCard(tx: DbTx, player: Player, cardId: string) {
  const card = await tx.tcgCard.findFirst({
    where: { id: cardId, deletedAt: null },
    select: { id: true, rarity: true, hasNormal: true, number: true, setId: true, adminNote: true },
  });
  const visible =
    card?.setId != null &&
    card.number !== null &&
    !isDuplicateNote(card.adminNote) &&
    (isAdmin(player.discordId) || (await isSetPublished(card.setId, { tx })));
  if (!card || !visible) throw new TcgShopError("NOT_FOR_SALE", 404, "Carte introuvable.");
  return card;
}

function insufficient(amount: number): TcgShopError {
  return new TcgShopError(
    "INSUFFICIENT_FUNDS",
    402,
    `Solde insuffisant : il faut ${formatCurrency(amount)}.`,
  );
}

const buyInput = z.object({ cardId: z.string().trim().min(1).max(64) });

/**
 * Achète la version NORMALE d'une carte d'un set publié que le membre n'a pas en normale, au prix
 * de sa rareté (`CARD_PRICES`). Refus (`TcgShopError`) : `NOT_FOR_SALE` (404 carte introuvable,
 * 409 carte qui n'existe qu'en full art), `ALREADY_OWNED` (409), `INSUFFICIENT_FUNDS` (402).
 */
export async function buyMissingCard(
  player: Player,
  input: z.input<typeof buyInput>,
  opts?: { tx?: DbTx },
): Promise<{ cardId: string; version: "normal"; price: number; balance: number }> {
  const checked = playerSchema.parse(player);
  const { cardId } = buyInput.parse(input);
  const userId = checked.id;
  return withTx(async (tx) => {
    await lockPlayer(tx, userId);
    const card = await findShopCard(tx, checked, cardId);
    if (!card.hasNormal) {
      throw new TcgShopError(
        "NOT_FOR_SALE",
        409,
        "Cette carte n'existe qu'en full art : elle ne s'achète pas.",
      );
    }
    const owned = await tx.tcgOwnedCard.findUnique({
      where: { userId_cardId_version: { userId, cardId, version: "normal" } },
      select: { count: true },
    });
    if (owned) throw new TcgShopError("ALREADY_OWNED", 409, "Tu as déjà cette carte.");
    const price = CARD_PRICES[card.rarity];
    let balance: number;
    try {
      const transaction = await debit(
        {
          userId,
          amount: price,
          reason: "Achat d'une carte manquante",
          ref: `carte:${cardId}`,
          // une clé par achat (le verrou et la ligne possédée empêchent le double achat)
          idempotencyKey: `carte:${userId}:${cardId}:${randomUUID()}`,
        },
        { tx },
      );
      balance = transaction.balanceAfter;
    } catch (error) {
      if (error instanceof InsufficientFundsError) throw insufficient(price);
      throw error;
    }
    await tx.tcgOwnedCard.create({ data: { userId, cardId, version: "normal", count: 1 } });
    await recordCardGains({ userId, gains: [{ cardId, version: "normal", n: 1 }] }, { tx });
    return { cardId, version: "normal" as const, price, balance };
  }, opts);
}

const disenchantInput = z.object({
  cardId: z.string().trim().min(1).max(64),
  version: z.enum(CARD_LAYOUTS),
});

/**
 * Désenchante UN doublon d'une version possédée en 2 exemplaires ou plus (carte d'un set publié) :
 * un exemplaire de moins (jamais sous 1) et `disenchantValue` crédité. L'historique des cartes
 * obtenues n'est pas touché. Refus `NO_DUPLICATE` (409) sans doublon, `NOT_FOR_SALE` (404) si la
 * carte est introuvable. Renvoie les exemplaires restants, le gain et le nouveau solde.
 */
export async function disenchantCard(
  player: Player,
  input: z.input<typeof disenchantInput>,
  opts?: { tx?: DbTx },
): Promise<{
  cardId: string;
  version: CardLayout;
  count: number;
  gained: number;
  balance: number;
}> {
  const checked = playerSchema.parse(player);
  const { cardId, version } = disenchantInput.parse(input);
  const userId = checked.id;
  const noDuplicate = () =>
    new TcgShopError(
      "NO_DUPLICATE",
      409,
      "Seuls les doublons se désenchantent : tu gardes toujours un exemplaire.",
    );
  return withTx(async (tx) => {
    await lockPlayer(tx, userId);
    const card = await findShopCard(tx, checked, cardId);
    const where = { userId, cardId, version };
    // un exemplaire de moins, seulement s'il en reste au moins un après
    const { count } = await tx.tcgOwnedCard.updateMany({
      where: { ...where, count: { gte: 2 } },
      data: { count: { decrement: 1 } },
    });
    if (count !== 1) throw noDuplicate();
    const gained = disenchantValue(card.rarity, version);
    const transaction = await credit(
      {
        userId,
        amount: gained,
        reason: "Désenchantement d'une carte",
        ref: `carte:${cardId}:${version}`,
        // une clé par désenchantement : deux doublons de suite sont deux opérations
        idempotencyKey: `desenchantement:${userId}:${randomUUID()}`,
      },
      { tx },
    );
    const left = await tx.tcgOwnedCard.findUnique({
      where: { userId_cardId_version: where },
      select: { count: true },
    });
    return { cardId, version, count: left?.count ?? 0, gained, balance: transaction.balanceAfter };
  }, opts);
}

/** Doublons désenchantables d'un membre, pour « Tout désenchanter » : exemplaires et gain total. */
export type DuplicatesSummary = { cards: number; total: number };

/**
 * Raison au grand livre d'un « Tout désenchanter », lisible telle quelle (« Désenchantement de 23
 * doublons ») ; apps/web/lib/transaction-label.ts la reconnaît.
 */
export function disenchantAllReason(cards: number): string {
  return cards === 1 ? "Désenchantement d'un doublon" : `Désenchantement de ${cards} doublons`;
}

/**
 * Versions possédées en 2 exemplaires ou plus, cartes numérotées (hors doublons de l'admin) des
 * sets PUBLIÉS seulement (ce que montre le Potodex des membres, admins compris), hors corbeille :
 * chacune avec les exemplaires en trop (tout sauf un) et leur gain (`disenchantValue`).
 */
async function listDuplicates(client: DbTx, userId: string) {
  const rows = await client.tcgOwnedCard.findMany({
    where: { userId, count: { gte: 2 }, card: { deletedAt: null, number: { not: null } } },
    orderBy: [{ cardId: "asc" }, { version: "asc" }],
    select: {
      cardId: true,
      version: true,
      count: true,
      card: { select: { rarity: true, setId: true, adminNote: true } },
    },
  });
  const setIds = [...new Set(rows.flatMap((r) => (r.card.setId ? [r.card.setId] : [])))];
  const published = new Set(
    (
      await client.tcgSet.findMany({
        where: { id: { in: setIds }, publishedAt: { not: null } },
        select: { id: true },
      })
    ).map((s) => s.id),
  );
  return rows.flatMap((r) =>
    r.card.setId && published.has(r.card.setId) && !isDuplicateNote(r.card.adminNote)
      ? [
          {
            cardId: r.cardId,
            version: r.version,
            extra: r.count - 1,
            gained: (r.count - 1) * disenchantValue(r.card.rarity, r.version),
          },
        ]
      : [],
  );
}

function summarize(rows: { extra: number; gained: number }[]): DuplicatesSummary {
  return {
    cards: rows.reduce((n, r) => n + r.extra, 0),
    total: rows.reduce((n, r) => n + r.gained, 0),
  };
}

/** Nombre de doublons désenchantables et gain total, pour le bouton et sa confirmation. */
export async function getDuplicatesSummary(
  player: Player,
  opts?: { tx?: DbTx },
): Promise<DuplicatesSummary> {
  const { id } = playerSchema.parse(player);
  return summarize(await listDuplicates(opts?.tx ?? db, id));
}

const disenchantAllInput = z.object({
  /** Ce que la confirmation a annoncé : refus `DUPLICATES_CHANGED` si les doublons ont bougé. */
  expected: z.object({ cards: z.number().int().min(1), total: z.number().int().min(1) }).optional(),
});

/**
 * « Tout désenchanter » : chaque version possédée en 2 exemplaires ou plus redescend à 1 (la
 * normale et l'Alt Art d'une carte gardent chacune la leur), et le gain total (`disenchantValue`
 * par exemplaire) est crédité en UNE transaction de pièces, le tout dans une seule transaction
 * (composable) sous le verrou du joueur. Refus `NO_DUPLICATE` (409) sans doublon : un second
 * clic ne fait donc rien. Refus `DUPLICATES_CHANGED` (409) si `expected` ne correspond plus.
 */
export async function disenchantAllDuplicates(
  player: Player,
  input: z.input<typeof disenchantAllInput> = {},
  opts?: { tx?: DbTx },
): Promise<DuplicatesSummary & { balance: number }> {
  const checked = playerSchema.parse(player);
  const { expected } = disenchantAllInput.parse(input);
  const userId = checked.id;
  return withTx(async (tx) => {
    await lockPlayer(tx, userId);
    const rows = await listDuplicates(tx, userId);
    const summary = summarize(rows);
    if (summary.cards === 0) {
      throw new TcgShopError("NO_DUPLICATE", 409, "Aucun doublon à désenchanter.");
    }
    if (expected && (expected.cards !== summary.cards || expected.total !== summary.total)) {
      throw new TcgShopError(
        "DUPLICATES_CHANGED",
        409,
        "Tes doublons ont changé depuis l'affichage : vérifie le nouveau total et recommence.",
      );
    }
    const { count } = await tx.tcgOwnedCard.updateMany({
      where: {
        userId,
        count: { gte: 2 },
        OR: rows.map((r) => ({ cardId: r.cardId, version: r.version })),
      },
      data: { count: 1 },
    });
    // sous le verrou, rien n'a pu bouger entre la lecture et l'écriture
    if (count !== rows.length) throw new Error("Désenchantement : collection modifiée en cours.");
    const transaction = await credit(
      {
        userId,
        amount: summary.total,
        reason: disenchantAllReason(summary.cards),
        ref: `doublons:${summary.cards}`,
        idempotencyKey: `desenchantement-tout:${userId}:${randomUUID()}`,
      },
      { tx },
    );
    return { ...summary, balance: transaction.balanceAfter };
  }, opts);
}

/** Une carte manquante à acheter, pour une case du Potodex : sa version normale et son prix. */
export type CardOffer = { cardId: string; number: number; price: number };

const offersInput = z.object({ setCode: z.string().trim().min(1).max(12) });

/**
 * Cartes manquantes d'un set que ce joueur peut voir (publié, ou tout set pour un admin), pour le
 * bouton « Acheter » du Potodex : chaque carte numérotée (hors doublons) qui existe en normale et
 * que le joueur n'a pas en normale, avec son prix (`CARD_PRICES`). Le prix laisse deviner la rareté
 * d'une carte jamais trouvée (choix de l'interface : le prix est affiché avant l'achat). Set
 * introuvable ou non visible : aucune offre.
 */
export async function listCardOffers(
  player: Player,
  input: z.input<typeof offersInput>,
  opts?: { tx?: DbTx },
): Promise<CardOffer[]> {
  const checked = playerSchema.parse(player);
  const { setCode } = offersInput.parse(input);
  const client = opts?.tx ?? db;
  const set = await client.tcgSet.findUnique({ where: { code: setCode }, select: { id: true } });
  if (!set) return [];
  if (!isAdmin(checked.discordId) && !(await isSetPublished(set.id, { tx: client }))) return [];
  const cards = await client.tcgCard.findMany({
    where: { setId: set.id, deletedAt: null, number: { not: null }, hasNormal: true },
    orderBy: { number: "asc" },
    select: { id: true, number: true, rarity: true, adminNote: true },
  });
  const owned = await client.tcgOwnedCard.findMany({
    where: { userId: checked.id, version: "normal", cardId: { in: cards.map((c) => c.id) } },
    select: { cardId: true },
  });
  const have = new Set(owned.map((o) => o.cardId));
  return cards.flatMap((c) =>
    c.number === null || isDuplicateNote(c.adminNote) || have.has(c.id)
      ? []
      : [{ cardId: c.id, number: c.number, price: CARD_PRICES[c.rarity] }],
  );
}
