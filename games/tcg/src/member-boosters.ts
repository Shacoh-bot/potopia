import { formatCurrency } from "@app/config/brand";
import { hasEventSince } from "@app/core";
import { db, type DbTx, withTx } from "@app/db";
import { debit, InsufficientFundsError } from "@app/economy";
import { z } from "zod";
import { findMemberSet, lockPlayer, openPack, shownSet } from "./boosters";
import type { Card, CardSet } from "./card-rules";
import type { Admin } from "./cards";
import { parisMidnight, parisWeekKey, todayParis } from "./paris";
import { TcgShopError } from "./shop-errors";

/*
 * Inventaire des boosters des membres (`booster_credits`, une ligne par booster à ouvrir), réglages
 * retenus le 13/12/2026 :
 * - 1 booster gratuit par jour (DAILY, jour de Paris), donné à la première lecture du jour ;
 * - 1 booster bonus par jour (BONUS) en finissant une partie du jour de DOUZE, TROIS ou Pose JoJo
 *   (`BONUS_BOOSTER_SOURCES`),
 *   donné à la première lecture qui suit ;
 * - des boosters achetés (PURCHASE), `BOOSTER_PRICE` chacun, `WEEKLY_PURCHASE_LIMIT` par semaine
 *   (du lundi au dimanche, heure de Paris) au plus.
 * Les boosters non ouverts restent dans l'inventaire (ils s'accumulent) ; un jour sans visite ne
 * donne rien. Chaque ouverture consomme le plus ancien (`openMemberBooster`).
 *
 * L'unicité (membre, origine, période, rang) de la table fait la garantie : un 2e gratuit le même
 * jour ou un 3e achat la même semaine est impossible, même avec des requêtes simultanées.
 */

/** Prix d'un booster acheté. */
export const BOOSTER_PRICE = 10_000;

/** Boosters achetés par semaine (du lundi au dimanche, heure de Paris) au plus. */
export const WEEKLY_PURCHASE_LIMIT = 2;

/**
 * Événements d'activité qui donnent le booster bonus du jour : finir la partie du jour de DOUZE, de
 * TROIS ou de Pose JoJo (règle de l'utilisateur, 19/12), publiés par le serveur du jeu à la fin de
 * la dernière manche. Condition obligatoire, vérifiée ici côté serveur ; un seul bonus par jour,
 * même avec les trois jeux finis. Ajouter un jeu : une ligne ici (`app`, `type` de l'événement
 * publié par ce jeu à la fin d'une partie).
 */
export const BONUS_BOOSTER_SOURCES: readonly { app: string; type: string }[] = [
  { app: "douze", type: "day_completed" },
  { app: "trois", type: "day_completed" },
  { app: "pose", type: "day_completed" },
];

/** Joueur : son id (inventaire) et son id Discord (droits). */
type Player = Admin & { id: string };

const playerSchema = z.object({ id: z.string().min(1), discordId: z.string().nullable() });

/** Où en est l'inventaire d'un membre. */
export type BoosterStatus = {
  /** Boosters à ouvrir (gratuits, bonus et achetés, non ouverts). */
  toOpen: number;
  /** Boosters achetés cette semaine (heure de Paris, semaine du lundi au dimanche). */
  purchasesThisWeek: number;
  purchaseLimit: number;
  /** Prix d'un booster acheté. */
  price: number;
  /** Le booster gratuit du jour est déjà ouvert (il est donné d'office, à ouvrir sinon). */
  dailyClaimed: boolean;
  /** Le bonus du jour est gagné (partie du jour terminée) : dans l'inventaire ou déjà ouvert. */
  bonusEarned: boolean;
  /** Le bonus du jour est déjà ouvert. */
  bonusOpened: boolean;
};

/**
 * Donne les boosters gratuits du jour pas encore donnés : le quotidien, et le bonus si une partie
 * du jour est terminée. Rejouable (rien de plus au 2e appel, même en parallèle).
 */
async function grantFreeBoosters(tx: DbTx, userId: string, now: Date): Promise<void> {
  const today = todayParis(now);
  const since = parisMidnight(today);
  let bonus = false;
  for (const { app, type } of BONUS_BOOSTER_SOURCES) {
    if (await hasEventSince({ userId, app, type, since }, { tx })) {
      bonus = true;
      break;
    }
  }
  await tx.tcgBoosterCredit.createMany({
    data: [
      { userId, kind: "DAILY", period: today, seq: 0 },
      ...(bonus ? [{ userId, kind: "BONUS" as const, period: today, seq: 0 }] : []),
    ],
    skipDuplicates: true,
  });
}

async function readStatus(tx: DbTx, userId: string, now: Date): Promise<BoosterStatus> {
  const today = todayParis(now);
  const [toOpen, purchasesThisWeek, todays] = await Promise.all([
    tx.tcgBoosterCredit.count({ where: { userId, openedAt: null } }),
    tx.tcgBoosterCredit.count({ where: { userId, kind: "PURCHASE", period: parisWeekKey(now) } }),
    tx.tcgBoosterCredit.findMany({
      where: { userId, kind: { in: ["DAILY", "BONUS"] }, period: today },
      select: { kind: true, openedAt: true },
    }),
  ]);
  const daily = todays.find((c) => c.kind === "DAILY");
  const bonus = todays.find((c) => c.kind === "BONUS");
  return {
    toOpen,
    purchasesThisWeek,
    purchaseLimit: WEEKLY_PURCHASE_LIMIT,
    price: BOOSTER_PRICE,
    dailyClaimed: Boolean(daily?.openedAt),
    bonusEarned: bonus !== undefined,
    bonusOpened: Boolean(bonus?.openedAt),
  };
}

/**
 * Inventaire du membre (tout membre connecté). Donne au passage les boosters gratuits du jour pas
 * encore donnés. `now` : pour les tests.
 */
export async function getBoosterStatus(
  player: Player,
  opts?: { tx?: DbTx; now?: Date },
): Promise<BoosterStatus> {
  const { id: userId } = playerSchema.parse(player);
  const now = opts?.now ?? new Date();
  // Pas de transaction interactive ni de verrou : l'octroi est un seul INSERT … ON CONFLICT DO
  // NOTHING (idempotent), et la page comme le menu lisent l'inventaire en même temps à chaque
  // affichage ; une transaction verrouillée les mettait en file (P2028 sous charge).
  const client = opts?.tx ?? db;
  await grantFreeBoosters(client, userId, now);
  return readStatus(client, userId, now);
}

/**
 * Achète un booster (tout membre connecté) : `BOOSTER_PRICE` débité du solde et booster ajouté à
 * l'inventaire, dans la même transaction. Refus (`TcgShopError`) : `WEEKLY_LIMIT` (409) si
 * `WEEKLY_PURCHASE_LIMIT` boosters sont déjà achetés cette semaine, `INSUFFICIENT_FUNDS` (402) si
 * le solde ne suffit pas. Renvoie l'inventaire à jour et le nouveau solde.
 */
export async function buyBooster(
  player: Player,
  opts?: { tx?: DbTx; now?: Date },
): Promise<{ status: BoosterStatus; balance: number }> {
  const { id: userId } = playerSchema.parse(player);
  const now = opts?.now ?? new Date();
  const week = parisWeekKey(now);
  const limitReached = () =>
    new TcgShopError(
      "WEEKLY_LIMIT",
      409,
      `${WEEKLY_PURCHASE_LIMIT} boosters achetés cette semaine : c'est le maximum, reviens lundi.`,
    );
  return withTx(async (tx) => {
    await lockPlayer(tx, userId);
    const seq = await tx.tcgBoosterCredit.count({
      where: { userId, kind: "PURCHASE", period: week },
    });
    if (seq >= WEEKLY_PURCHASE_LIMIT) throw limitReached();
    // le verrou suffit d'habitude ; l'unicité (membre, origine, semaine, rang) garantit le reste
    const { count } = await tx.tcgBoosterCredit.createMany({
      data: [{ userId, kind: "PURCHASE", period: week, seq }],
      skipDuplicates: true,
    });
    if (count !== 1) throw limitReached();
    let balance: number;
    try {
      const transaction = await debit(
        {
          userId,
          amount: BOOSTER_PRICE,
          reason: "Achat d'un booster",
          ref: `booster:${week}:${seq}`,
          // une clé par booster acheté : un rejeu ne débite jamais deux fois
          idempotencyKey: `booster:${userId}:${week}:${seq}`,
        },
        { tx },
      );
      balance = transaction.balanceAfter;
    } catch (error) {
      if (error instanceof InsufficientFundsError) {
        throw new TcgShopError(
          "INSUFFICIENT_FUNDS",
          402,
          `Solde insuffisant : un booster coûte ${formatCurrency(BOOSTER_PRICE)}.`,
        );
      }
      throw error;
    }
    await grantFreeBoosters(tx, userId, now);
    return { status: await readStatus(tx, userId, now), balance };
  }, opts);
}

const setInput = z.object({ setCode: z.string().trim().min(1).max(12) });

/**
 * Ouvre un booster de l'inventaire dans un set publié (tout membre connecté), règles de tirage des
 * membres. Dans UNE transaction : le plus ancien booster à ouvrir est consommé (mise à jour
 * conditionnelle, une seule ligne), puis le paquet tiré d'avance est ouvert (collection,
 * historique, journal, paquet suivant). Refus `NO_BOOSTER` (409) si l'inventaire est vide. Renvoie
 * les cartes dans l'ordre du paquet, celles du paquet suivant (`next`, à précharger) et le nombre
 * de boosters qui restent à ouvrir.
 */
export async function openMemberBooster(
  player: Player,
  input: z.input<typeof setInput>,
  opts?: { tx?: DbTx; rnd?: () => number; now?: Date },
): Promise<{ set: CardSet; cards: Card[]; next: Card[]; toOpen: number }> {
  const checked = playerSchema.parse(player);
  const userId = checked.id;
  const parsed = setInput.parse(input);
  const now = opts?.now ?? new Date();
  return withTx(async (tx) => {
    await lockPlayer(tx, userId);
    const set = await findMemberSet(tx, checked, parsed);
    await grantFreeBoosters(tx, userId, now);
    const credit = await tx.tcgBoosterCredit.findFirst({
      where: { userId, openedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    const empty = () =>
      new TcgShopError(
        "NO_BOOSTER",
        409,
        "Plus aucun booster à ouvrir : reviens demain, finis une partie ou achètes-en un.",
      );
    if (!credit) throw empty();
    // consommé une seule fois : la ligne doit encore être « à ouvrir »
    const { count } = await tx.tcgBoosterCredit.updateMany({
      where: { id: credit.id, openedAt: null },
      data: { openedAt: now },
    });
    if (count !== 1) throw empty();
    const { openingId, cards, next } = await openPack(tx, userId, set.id, {
      test: false,
      member: true,
      rnd: opts?.rnd,
    });
    await tx.tcgBoosterCredit.update({ where: { id: credit.id }, data: { openingId } });
    const toOpen = await tx.tcgBoosterCredit.count({ where: { userId, openedAt: null } });
    return { set: shownSet(checked, set), cards, next, toOpen };
  }, opts);
}
