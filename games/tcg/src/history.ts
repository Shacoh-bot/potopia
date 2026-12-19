import { BRAND } from "@app/config/brand";
import { db, type DbTx } from "@app/db";
import { z } from "zod";
import {
  CARD_LAYOUTS,
  CARD_RARITIES,
  type CardRarityId,
  cardVersions,
  isAltArt,
  type CardLayout,
} from "./card-rules";
import { forcedChance } from "./boosters";

/*
 * Historique « obtenue un jour » (`card_history`) et statistiques des hauts-faits. Une carte
 * désenchantée (convertie en PotoCoins, à venir) reste obtenue : les hauts-faits lisent cet
 * historique, jamais `owned_cards`, et la table n'est jamais décrémentée. Elle n'est vidée qu'au
 * démarrage des hauts-faits (`resetCardHistory`, appelé par `startAchievementTracking`) : une
 * carte obtenue avant ne compte jamais.
 */

const gainsInput = z.object({
  userId: z.string().min(1),
  gains: z.array(
    z.object({
      cardId: z.string().min(1),
      version: z.enum(CARD_LAYOUTS),
      n: z.number().int().positive(),
    }),
  ),
});

/**
 * Note des cartes gagnées dans l'historique : `totalObtained + n`, `firstAt` gardé. À appeler dans
 * la transaction de chaque gain de carte (ouverture de booster, et demain don ou échange).
 */
export async function recordCardGains(
  input: z.input<typeof gainsInput>,
  opts?: { tx?: DbTx },
): Promise<void> {
  const { userId, gains } = gainsInput.parse(input);
  const client = opts?.tx ?? db;
  for (const { cardId, version, n } of gains) {
    await client.tcgCardHistory.upsert({
      where: { userId_cardId_version: { userId, cardId, version } },
      create: { userId, cardId, version, totalObtained: n },
      update: { totalObtained: { increment: n } },
    });
  }
}

/**
 * Vide l'historique des cartes obtenues, pour tous les membres (renvoie le nombre de lignes
 * supprimées). Appelé une seule fois, au démarrage des hauts-faits (`startAchievementTracking`,
 * module achievements), pour repartir propre. `owned_cards` n'est pas touchée.
 */
export async function resetCardHistory(opts?: { tx?: DbTx }): Promise<number> {
  const { count } = await (opts?.tx ?? db).tcgCardHistory.deleteMany();
  return count;
}

/** Ce que les hauts-faits lisent des cartes et des boosters d'un membre. */
export type TcgStats = {
  /** Cartes obtenues en tout, doublons compris. */
  totalObtained: number;
  /** Cartes différentes obtenues (toutes versions confondues), par rareté. */
  distinctByRarity: Record<CardRarityId, number>;
  /** Raretés dont au moins une carte a été obtenue (7 au plus). */
  raritiesObtained: number;
  /** Versions Alt Art obtenues. */
  altArts: number;
  ssrAltArt: boolean;
  /** Plus grand nombre d'exemplaires obtenus d'une même carte (toutes versions). */
  maxSameCard: number;
  /** Meilleure part (en %, arrondie en dessous) des cartes numérotées d'un set obtenues. */
  bestSetPercent: number;
  /** Toutes les versions Alt Art d'un set (qui en a) obtenues. */
  setAltArtComplete: boolean;
  /** Part (en %, arrondie en dessous) des cases du Potodex (versions des cartes numérotées) remplies. */
  potodexPercent: number;
  /** Clés des effets visuels portés par une version obtenue. */
  effects: string[];
  /** Une carte née d'une des idées données (`ideaIds`) a été obtenue. */
  ownIdeaObtained: boolean;
  /**
   * Cartes nées des idées données (`ideaIds`), créées depuis `since` et rangées dans un set (hors
   * corbeille). La date d'entrée dans le set n'est pas gardée : la création de la carte en tient
   * lieu (une carte créée avant `since` ne compte jamais, même rangée plus tard).
   */
  cardsFromIdeas: number;
  boosters: {
    /** Paquets ouverts depuis `since` (hors paquets de test de l'admin, comme pour les garanties). */
    opened: number;
    withSsr: number;
    /** Paquet avec au moins 2 cartes SR ou SSR. */
    doubleSrPlus: boolean;
    /** SR ou mieux obtenue au paquet de la garantie SR, SSR à celui de la garantie SSR. */
    pitySr: boolean;
    pitySsr: boolean;
    /** Paquet dont les 5 cartes étaient toutes nouvelles, ou toutes déjà obtenues. */
    allNew: boolean;
    allSeen: boolean;
    /** Paquet sans rien de mieux qu'une Rare. */
    noBetterThanRare: boolean;
    /** Paquet ouvert un vendredi 13 (heure de Paris). */
    friday13: boolean;
  };
  victorySounds: {
    distinct: number;
    /** Tous les sons actifs de la liste entendus (faux s'il n'y en a aucun). */
    allActive: boolean;
  };
};

const RANK: Record<CardRarityId, number> = Object.fromEntries(
  CARD_RARITIES.map((r, i) => [r, i]),
) as Record<CardRarityId, number>;

const parisDate = new Intl.DateTimeFormat("fr-CA", {
  timeZone: BRAND.timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const parisWeekday = new Intl.DateTimeFormat("en-US", {
  timeZone: BRAND.timeZone,
  weekday: "short",
});

const isFriday13 = (at: Date) =>
  parisDate.format(at).endsWith("-13") && parisWeekday.format(at) === "Fri";

type Obtained = { cardId: string; version: CardLayout; totalObtained: number };

/**
 * Cartes obtenues un jour : l'historique (`card_history`, depuis `since`) plus la collection
 * actuelle (`owned_cards`, le Potodex du membre). La collection rattrape les cartes obtenues avant
 * le démarrage des hauts-faits (boosters en ligne 40 min plus tôt, historique vidé au démarrage) et
 * celles d'avant tout historique. Une carte possédée ne compte que si elle vient d'un paquet de
 * membre (`isTest` faux) ou de l'historique (fabrication) : les cartes des paquets de test de
 * l'admin restent hors hauts-faits. Exemplaires : le plus grand des deux nombres (le
 * désenchantement baisse la collection, jamais l'historique).
 */
export function obtainedCards(
  recorded: readonly Obtained[],
  owned: readonly { cardId: string; version: CardLayout; count: number }[],
  openings: readonly { cardIds: readonly string[]; isTest: boolean }[],
): Obtained[] {
  const real = new Set([
    ...recorded.map((h) => h.cardId),
    ...openings.filter((o) => !o.isTest).flatMap((o) => o.cardIds),
  ]);
  const byVersion = new Map<string, Obtained>();
  for (const h of recorded) byVersion.set(`${h.cardId}:${h.version}`, { ...h });
  for (const o of owned) {
    if (!real.has(o.cardId)) continue;
    const key = `${o.cardId}:${o.version}`;
    const seen = byVersion.get(key);
    if (seen) seen.totalObtained = Math.max(seen.totalObtained, o.count);
    else byVersion.set(key, { cardId: o.cardId, version: o.version, totalObtained: o.count });
  }
  return [...byVersion.values()];
}

const statsInput = z.object({ userId: z.string().min(1), since: z.date() });

/**
 * Statistiques d'un membre pour les hauts-faits, rien d'antérieur à `since` (date de départ des
 * hauts-faits : rien n'est rétroactif) : cartes obtenues un jour (`card_history`, lignes
 * apparues depuis `since`, plus la collection actuelle : `obtainedCards`), paquets ouverts depuis `since` (les précédents servent seulement de
 * contexte : cartes déjà vues, garanties) et sons de victoire découverts depuis `since`.
 * `ideaIds` : ses idées (lues par l'appelant dans le module ideas), pour les cartes nées de ses
 * idées.
 */
export async function statsFor(
  userId: string,
  opts: {
    since: Date;
    tx?: DbTx;
    ideaIds?: readonly string[];
    /**
     * Rattrapage du 19/12 (désactivé tant que le nouveau barème n'est pas validé) : vrai, la
     * collection actuelle compte aussi (`obtainedCards`) ; faux, l'historique seul.
     */
    collection?: boolean;
  },
): Promise<TcgStats> {
  const { since } = statsInput.parse({ userId, since: opts.since });
  const client = opts.tx ?? db;
  const ideaIds = [...new Set(opts.ideaIds ?? [])];
  const [recorded, owned, openings, heard, activeSounds, numbered] = await Promise.all([
    client.tcgCardHistory.findMany({
      where: { userId, firstAt: { gte: since } },
      select: { cardId: true, version: true, totalObtained: true },
    }),
    // collection actuelle (Potodex du membre), quelle que soit la date d'obtention
    opts.collection
      ? client.tcgOwnedCard.findMany({
          where: { userId, count: { gt: 0 } },
          select: { cardId: true, version: true, count: true },
        })
      : [],
    client.tcgBoosterOpening.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { setId: true, cardIds: true, hasSsr: true, isTest: true, createdAt: true },
    }),
    // sons découverts depuis `since` (le nombre d'écoutes n'est pas daté : pas lu)
    client.tcgHeardVictorySound.findMany({
      where: { userId, firstAt: { gte: since } },
      select: { soundId: true },
    }),
    client.tcgVictorySound.findMany({ where: { active: true }, select: { id: true } }),
    client.tcgCard.findMany({
      where: { deletedAt: null, setId: { not: null }, number: { not: null } },
      select: { id: true, setId: true, hasNormal: true, hasFullArt: true },
    }),
  ]);

  const history = obtainedCards(recorded, owned, openings);
  const cardIds = new Set([...history.map((h) => h.cardId), ...openings.flatMap((o) => o.cardIds)]);
  const cards = await client.tcgCard.findMany({
    where: { id: { in: [...cardIds] } },
    select: { id: true, rarity: true, hasNormal: true },
  });
  const cardById = new Map(cards.map((c) => [c.id, c]));

  // cartes obtenues un jour
  const perCard = new Map<string, number>();
  const versions = new Set<string>();
  const distinctByRarity = Object.fromEntries(CARD_RARITIES.map((r) => [r, 0])) as Record<
    CardRarityId,
    number
  >;
  let altArts = 0;
  let ssrAltArt = false;
  for (const h of history) {
    perCard.set(h.cardId, (perCard.get(h.cardId) ?? 0) + h.totalObtained);
    versions.add(`${h.cardId}:${h.version}`);
    const card = cardById.get(h.cardId);
    if (card && isAltArt(card, h.version)) {
      altArts++;
      if (card.rarity === "ssr") ssrAltArt = true;
    }
  }
  for (const id of perCard.keys()) {
    const card = cardById.get(id);
    if (card) distinctByRarity[card.rarity]++;
  }

  // sets et Potodex (cartes numérotées, hors corbeille)
  const bySet = new Map<string, { cards: number; found: number; aa: number; aaFound: number }>();
  let potodexTotal = 0;
  let potodexFound = 0;
  for (const card of numbered) {
    const set = bySet.get(card.setId ?? "") ?? { cards: 0, found: 0, aa: 0, aaFound: 0 };
    set.cards++;
    if (perCard.has(card.id)) set.found++;
    for (const version of cardVersions(card)) {
      const found = versions.has(`${card.id}:${version}`);
      potodexTotal++;
      if (found) potodexFound++;
      if (isAltArt(card, version)) {
        set.aa++;
        if (found) set.aaFound++;
      }
    }
    bySet.set(card.setId ?? "", set);
  }
  const sets = [...bySet.values()];
  const percent = (found: number, total: number) =>
    total > 0 ? Math.floor((found * 100) / total) : 0;

  const effects =
    history.length === 0
      ? []
      : await client.tcgCardVisualEffect.findMany({
          where: {
            OR: history.map((h) => ({ cardId: h.cardId, version: h.version })),
          },
          select: { effectKey: true },
          distinct: ["effectKey"],
        });

  const ideaCards =
    ideaIds.length === 0
      ? []
      : await client.tcgCard.findMany({
          where: { ideaId: { in: ideaIds } },
          select: { id: true, setId: true, deletedAt: true, createdAt: true },
        });

  // paquets, dans l'ordre : les cartes « déjà obtenues » comptent aussi celles des paquets de test
  const boosters: TcgStats["boosters"] = {
    opened: 0,
    withSsr: 0,
    doubleSrPlus: false,
    pitySr: false,
    pitySsr: false,
    allNew: false,
    allSeen: false,
    noBetterThanRare: false,
    friday13: false,
  };
  const seen = new Set<string>();
  const pity = new Map<string, { sinceSr: number; sinceSsr: number }>();
  for (const o of openings) {
    const rarities = o.cardIds.map((id) => cardById.get(id)?.rarity);
    const srPlus = rarities.filter((r) => r === "sr" || r === "ssr").length;
    // paquet compté : ouvert après la date de départ (les précédents ne servent que de contexte :
    // cartes déjà vues, garanties)
    if (!o.isTest && o.createdAt >= since) {
      boosters.opened++;
      if (o.hasSsr) boosters.withSsr++;
      if (srPlus >= 2) boosters.doubleSrPlus = true;
      if (o.cardIds.length > 0 && o.cardIds.every((id) => !seen.has(id))) {
        if (new Set(o.cardIds).size === o.cardIds.length) boosters.allNew = true;
      }
      if (o.cardIds.length > 0 && o.cardIds.every((id) => seen.has(id))) boosters.allSeen = true;
      if (rarities.length > 0 && rarities.every((r) => r !== undefined && RANK[r] <= RANK.rare)) {
        boosters.noBetterThanRare = true;
      }
      if (isFriday13(o.createdAt)) boosters.friday13 = true;
      const counters = pity.get(o.setId) ?? { sinceSr: 0, sinceSsr: 0 };
      const forced = forcedChance(counters.sinceSr, counters.sinceSsr);
      if (forced === "sr" && srPlus > 0) boosters.pitySr = true;
      if (forced === "ssr" && o.hasSsr) boosters.pitySsr = true;
    }
    if (!o.isTest) {
      const counters = pity.get(o.setId) ?? { sinceSr: 0, sinceSsr: 0 };
      counters.sinceSr = srPlus > 0 ? 0 : counters.sinceSr + 1;
      counters.sinceSsr = o.hasSsr ? 0 : counters.sinceSsr + 1;
      pity.set(o.setId, counters);
    }
    for (const id of o.cardIds) seen.add(id);
  }

  const heardIds = new Set(heard.map((h) => h.soundId));
  return {
    totalObtained: history.reduce((n, h) => n + h.totalObtained, 0),
    distinctByRarity,
    raritiesObtained: CARD_RARITIES.filter((r) => distinctByRarity[r] > 0).length,
    altArts,
    ssrAltArt,
    maxSameCard: Math.max(0, ...perCard.values()),
    bestSetPercent: Math.max(0, ...sets.map((s) => percent(s.found, s.cards))),
    setAltArtComplete: sets.some((s) => s.aa > 0 && s.aaFound === s.aa),
    potodexPercent: percent(potodexFound, potodexTotal),
    effects: effects.map((e) => e.effectKey).sort(),
    ownIdeaObtained: ideaCards.some((c) => perCard.has(c.id)),
    cardsFromIdeas: ideaCards.filter(
      (c) => c.setId !== null && c.deletedAt === null && c.createdAt >= since,
    ).length,
    boosters,
    victorySounds: {
      distinct: heardIds.size,
      allActive: activeSounds.length > 0 && activeSounds.every((s) => heardIds.has(s.id)),
    },
  };
}
