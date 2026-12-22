import { formatCurrency } from "@app/config/brand";
import { hasEventSince, revealEvents } from "@app/core";
import { db, type DbTx, withTx } from "@app/db";
import { debit, InsufficientFundsError } from "@app/economy";
import { z } from "zod";
import { findMemberSet, lockPlayer, openPack, peekMemberBooster, shownSet } from "./boosters";
import type { Card, CardSet } from "./card-rules";
import type { Admin } from "./cards";
import { parisMidnight, parisWeekKey, todayParis } from "./paris";
import { TcgShopError } from "./shop-errors";

/*
 * Inventaire des boosters des membres (`booster_credits`, une ligne par booster à ouvrir), réglages
 * retenus le 13/12/2026 :
 * - 1 booster gratuit par jour (DAILY, jour de Paris), pris d'un clic sur la tuile « Du jour »
 *   (`claimFreeBooster`) : il rejoint l'inventaire, rien n'est donné tout seul ;
 * - 1 booster bonus par jour (BONUS) en finissant une partie du jour de DOUZE, TROIS ou Pose JoJo
 *   (`BONUS_BOOSTER_SOURCES`),
 *   pris d'un clic sur la tuile « Bonus » une fois débloqué ;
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
  /** Boosters déjà ouverts par le membre, au total (tous sets, toutes origines). */
  opened: number;
  /** Boosters achetés cette semaine (heure de Paris, semaine du lundi au dimanche). */
  purchasesThisWeek: number;
  purchaseLimit: number;
  /** Prix d'un booster acheté. */
  price: number;
  /** Le booster gratuit du jour est déjà pris (dans l'inventaire ou ouvert). */
  dailyTaken: boolean;
  /** Le bonus du jour est débloqué : une partie du jour d'un jeu de `BONUS_BOOSTER_SOURCES` finie. */
  bonusUnlocked: boolean;
  /** Le bonus du jour est déjà pris (dans l'inventaire ou ouvert). */
  bonusTaken: boolean;
};

/** Le membre a fini aujourd'hui (Paris) la partie du jour d'un jeu de `BONUS_BOOSTER_SOURCES`. */
async function bonusUnlocked(tx: DbTx, userId: string, now: Date): Promise<boolean> {
  const day = todayParis(now);
  const since = parisMidnight(day);
  for (const { app, type } of BONUS_BOOSTER_SOURCES) {
    // `day` : la partie doit être celle du jour, pas celle de la veille finie après minuit
    if (await hasEventSince({ userId, app, type, since, day }, { tx })) return true;
  }
  return false;
}

async function readStatus(tx: DbTx, userId: string, now: Date): Promise<BoosterStatus> {
  const today = todayParis(now);
  const [toOpen, opened, purchasesThisWeek, todays, unlocked] = await Promise.all([
    tx.tcgBoosterCredit.count({ where: { userId, openedAt: null } }),
    tx.tcgBoosterCredit.count({ where: { userId, openedAt: { not: null } } }),
    tx.tcgBoosterCredit.count({ where: { userId, kind: "PURCHASE", period: parisWeekKey(now) } }),
    tx.tcgBoosterCredit.findMany({
      where: { userId, kind: { in: ["DAILY", "BONUS"] }, period: today },
      select: { kind: true },
    }),
    bonusUnlocked(tx, userId, now),
  ]);
  return {
    toOpen,
    opened,
    purchasesThisWeek,
    purchaseLimit: WEEKLY_PURCHASE_LIMIT,
    price: BOOSTER_PRICE,
    dailyTaken: todays.some((c) => c.kind === "DAILY"),
    bonusUnlocked: unlocked,
    bonusTaken: todays.some((c) => c.kind === "BONUS"),
  };
}

/**
 * Inventaire du membre (tout membre connecté), en lecture seule : les boosters gratuits du jour se
 * prennent d'un clic (`claimFreeBooster`). `now` : pour les tests.
 */
export async function getBoosterStatus(
  player: Player,
  opts?: { tx?: DbTx; now?: Date },
): Promise<BoosterStatus> {
  const { id: userId } = playerSchema.parse(player);
  const now = opts?.now ?? new Date();
  // Pas de transaction verrouillée : la page comme le menu lisent l'inventaire en même temps à
  // chaque affichage ; une transaction verrouillée les mettait en file (P2028 sous charge).
  return readStatus(opts?.tx ?? db, userId, now);
}

const freeKindInput = z.enum(["DAILY", "BONUS"]);

/** Booster gratuit du jour : « Du jour » (DAILY) ou « Bonus » (BONUS). */
export type FreeBoosterKind = z.infer<typeof freeKindInput>;

/**
 * Prend un booster gratuit du jour (tout membre connecté, clic sur sa tuile de l'accueil) : il
 * rejoint l'inventaire, à ouvrir plus tard. « Du jour » chaque jour ; « Bonus » seulement après
 * une partie du jour finie (`BONUS_BOOSTER_SOURCES`, vérifié ici), sinon refus `BONUS_LOCKED`
 * (409). Un seul de chaque par jour de Paris (unicité de la table) : rejouable sans doublon, même
 * en parallèle (un seul INSERT … ON CONFLICT DO NOTHING). Renvoie l'inventaire à jour.
 */
export async function claimFreeBooster(
  player: Player,
  kind: FreeBoosterKind,
  opts?: { tx?: DbTx; now?: Date },
): Promise<BoosterStatus> {
  const { id: userId } = playerSchema.parse(player);
  const parsedKind = freeKindInput.parse(kind);
  const now = opts?.now ?? new Date();
  const client = opts?.tx ?? db;
  if (parsedKind === "BONUS" && !(await bonusUnlocked(client, userId, now))) {
    throw new TcgShopError("BONUS_LOCKED", 409, "Finis un jeu du jour pour débloquer le bonus.");
  }
  await client.tcgBoosterCredit.createMany({
    data: [{ userId, kind: parsedKind, period: todayParis(now), seq: 0 }],
    skipDuplicates: true,
  });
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
    return { status: await readStatus(tx, userId, now), balance };
  }, opts);
}

const setInput = z.object({ setCode: z.string().trim().min(1).max(12) });

const openInput = setInput.extend({
  /** Empreinte du paquet préparé (`packToken`) : l'ouverture refuse un autre paquet. */
  expect: z.string().min(1).max(2000).optional(),
});

/**
 * Empreinte d'un paquet tiré d'avance : ses cartes dans l'ordre, chacune dans sa version. Le
 * navigateur la renvoie à la validation (`openMemberBooster`, `expect`) : le paquet ouvert est
 * celui qu'il a montré, jamais un autre.
 */
export function packToken(cards: readonly Pick<Card, "id" | "layout">[]): string {
  return cards.map((c) => `${c.id}:${c.layout ?? "normal"}`).join(",");
}

/**
 * « NEW » de l'ouverture : pour chaque carte, `true` si le membre n'a jamais eu cette carte dans
 * cette version (ni dans sa collection, ni dans l'historique « obtenue un jour », qui garde les
 * cartes désenchantées). Lecture seule.
 */
export async function newCardFlags(
  userId: string,
  cards: readonly Pick<Card, "id" | "layout">[],
  opts?: { tx?: DbTx },
): Promise<boolean[]> {
  const client = opts?.tx ?? db;
  const where = { userId, cardId: { in: [...new Set(cards.map((c) => c.id))] } };
  const select = { cardId: true, version: true } as const;
  const [owned, history] = await Promise.all([
    client.tcgOwnedCard.findMany({ where, select }),
    client.tcgCardHistory.findMany({ where, select }),
  ]);
  const had = new Set([...owned, ...history].map((r) => `${r.cardId}:${r.version}`));
  return cards.map((c) => !had.has(`${c.id}:${c.layout ?? "normal"}`));
}

/**
 * Prépare l'ouverture d'un booster (tout membre connecté, set publié), SANS rien ouvrir : le paquet
 * tiré d'avance (créé s'il n'existe pas, comme `peekMemberBooster`), son empreinte (`packToken`),
 * ses « NEW » et les boosters à ouvrir. Fermer l'écran sans retourner de carte ne coûte donc rien,
 * et rouvrir montre le même paquet (pas de nouveau tirage). L'ouverture est validée au premier
 * retournement (`openMemberBooster` avec `expect`).
 */
export async function prepareMemberBooster(
  player: Player,
  input: z.input<typeof setInput>,
  opts?: { tx?: DbTx; rnd?: () => number },
): Promise<{ set: CardSet; cards: Card[]; token: string; isNew: boolean[]; toOpen: number }> {
  const checked = playerSchema.parse(player);
  const parsed = setInput.parse(input);
  return withTx(async (tx) => {
    await lockPlayer(tx, checked.id);
    const { set, cards } = await peekMemberBooster(checked, parsed, { tx, rnd: opts?.rnd });
    const [isNew, toOpen] = await Promise.all([
      newCardFlags(checked.id, cards, { tx }),
      tx.tcgBoosterCredit.count({ where: { userId: checked.id, openedAt: null } }),
    ]);
    return { set, cards, token: packToken(cards), isNew, toOpen };
  }, opts);
}

/**
 * Ouvre un booster de l'inventaire dans un set publié (tout membre connecté), règles de tirage des
 * membres. Dans UNE transaction : le plus ancien booster à ouvrir est consommé (mise à jour
 * conditionnelle, une seule ligne), puis le paquet tiré d'avance est ouvert (collection,
 * historique, journal, paquet suivant). Refus `NO_BOOSTER` (409) si l'inventaire est vide. Renvoie
 * les cartes dans l'ordre du paquet, celles du paquet suivant (`next`, à précharger) et le nombre
 * de boosters qui restent à ouvrir.
 *
 * `expect` (validation au premier retournement, `prepareMemberBooster`) : le paquet tiré d'avance
 * doit être celui-là, sinon refus `PACK_CHANGED` (409), rien n'est ouvert. Idempotent : si ce
 * paquet vient déjà d'être ouvert (2e appel, réponse perdue), rien n'est refait et `already` vaut
 * `true`.
 */
export async function openMemberBooster(
  player: Player,
  input: z.input<typeof openInput>,
  opts?: { tx?: DbTx; rnd?: () => number; now?: Date },
): Promise<{ set: CardSet; cards: Card[]; next: Card[]; toOpen: number; already: boolean }> {
  const checked = playerSchema.parse(player);
  const userId = checked.id;
  const parsed = openInput.parse(input);
  const now = opts?.now ?? new Date();
  return withTx(async (tx) => {
    await lockPlayer(tx, userId);
    const set = await findMemberSet(tx, checked, parsed);
    if (parsed.expect !== undefined) {
      const pending = await peekMemberBooster(checked, parsed, { tx, rnd: opts?.rnd });
      if (packToken(pending.cards) !== parsed.expect) {
        const last = await tx.tcgBoosterOpening.findFirst({
          where: { userId, setId: set.id, isTest: false },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { cardIds: true },
        });
        const expectedIds = parsed.expect.split(",").map((part) => part.split(":")[0]);
        if (last && last.cardIds.join(",") === expectedIds.join(",")) {
          const toOpen = await tx.tcgBoosterCredit.count({ where: { userId, openedAt: null } });
          return {
            set: shownSet(checked, set),
            cards: [],
            next: pending.cards,
            toOpen,
            already: true,
          };
        }
        throw new TcgShopError(
          "PACK_CHANGED",
          409,
          "Ce paquet a changé entre-temps (ouvert dans un autre onglet ?). Rien n'a été ouvert : recharge la page.",
        );
      }
    }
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
    // le paquet d'avant est vu : ses sorties rares entrent dans l'activité récente
    await revealEvents({ userId, app: "tcg" }, { tx });
    const { openingId, cards, next } = await openPack(tx, userId, set.id, {
      test: false,
      member: true,
      rnd: opts?.rnd,
    });
    await tx.tcgBoosterCredit.update({ where: { id: credit.id }, data: { openingId } });
    const toOpen = await tx.tcgBoosterCredit.count({ where: { userId, openedAt: null } });
    return { set: shownSet(checked, set), cards, next, toOpen, already: false };
  }, opts);
}

/**
 * Le membre a quitté l'écran d'ouverture (page quittée, onglet fermé, ouverture refermée) : ses
 * sorties rares retenues entrent tout de suite dans l'activité récente. Sans appel, elles y
 * entrent seules après `RARE_REVEAL_DELAY_MS` ou à l'ouverture suivante.
 */
export async function revealRareCards(player: z.input<typeof playerSchema>): Promise<void> {
  const { id } = playerSchema.parse(player);
  await revealEvents({ userId: id, app: "tcg" });
}
