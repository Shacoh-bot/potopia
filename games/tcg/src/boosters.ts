import { createHash } from "node:crypto";
import { getUser, isAdmin, publishEvent } from "@app/core";
import { db, type DbTx, withTx } from "@app/db";
import { z } from "zod";
import {
  ALT_ART_CHANCE,
  CARD_LAYOUTS,
  CARD_RARITIES,
  type Card,
  type CardLayout,
  type CardRarityId,
  type CardSet,
  cardVersions,
  drawVersion,
  drawWeight,
  isAltArt,
  isDuplicateNote,
} from "./card-rules";
import {
  type Admin,
  assertAdmin,
  CardInputError,
  isSetPublished,
  publicSetName,
  toCard,
  withSet,
} from "./cards";
import { recordCardGains } from "./history";
import { resetHeardVictorySounds } from "./victory-sounds";

/*
 * Boosters et Potodex. Un paquet donne 5 cartes d'un set, tirées selon la rareté de chaque
 * emplacement, puis sa version (normale, ou full art plus rarement) ; chaque carte tirée entre dans
 * la collection du joueur (`owned_cards`, une ligne par version), et le paquet est noté dans le
 * journal (`booster_openings`), qui sert aussi aux garanties.
 *
 * Deux règles de tirage :
 * - paquets des MEMBRES (`MEMBER_SLOTS`, réglages retenus le 13/12/2026), sets publiés seulement :
 *   chaque ouverture consomme un booster de l'inventaire du membre (member-boosters.ts) ;
 * - paquets des ADMINS (`BOOSTER_SLOTS`, page admin des boosters, gratuits et illimités, et paquets
 *   de test) : anciennes règles, gardées telles quelles pour les essais.
 *
 * Le prochain paquet est tiré d'avance (`pending_boosters`, un par joueur, set et type de paquet) :
 * la page des boosters connaît ses cartes avant le clic et précharge leurs illustrations ;
 * l'ouverture le consomme et tire aussitôt le suivant (`peekBooster`, `openBooster`).
 */

/** Joueur qui ouvre un paquet : son id (collection) et son id Discord (droits). */
type Player = Admin & { id: string };

/** Poids de tirage d'une rareté pour un emplacement du paquet (en %). */
type SlotWeights = Partial<Record<CardRarityId, number>>;

/**
 * Taux annoncés de la carte chance (en %), garanties comprises : ce sont les taux MOYENS RÉELS sur
 * la durée (décidé le 2026-11-13 : 2 % de SSR ; 2026-11-14 : les garanties n'avantagent pas, elles
 * ne changent pas ces taux). Vérifiés par simulation dans les tests.
 */
export const CHANCE_RATES = { rare: 55, epic: 25, legendary: 12, sr: 6, ssr: 2 } as const;

/**
 * Garanties et poids de base de la carte chance : tout le réglage tient ici. Au plus tard au
 * `srPity`-ième paquet d'un set sans SR ni SSR, la carte chance est une SR ou mieux (SR ou SSR
 * selon leurs poids) ; au plus tard au `ssrPity`-ième sans SSR, une SSR (null : pas de garantie
 * SSR à part). Les garanties ajoutant des SR et des SSR, leurs poids de base sont plus bas que les
 * taux annoncés, calibrés par `pnpm booster:rates` (simulation) pour retomber sur CHANCE_RATES.
 *
 * Option A (confirmée par l'utilisateur le 2026-11-14) : SR ou mieux au 20e paquet,
 * SSR au 90e. Autres options chiffrées : B, sans garantie SSR à part (`ssrPity: null`, poids
 * 3,976 / 1,336) ; C, SSR au 30e comme avant, mais alors 2 % est impossible (au moins 1/30 =
 * 3,33 %) et il faut annoncer les vrais taux (SSR ~4,5 %).
 */
export const BOOSTER_ODDS: {
  srPity: number;
  ssrPity: number | null;
  baseSr: number;
  baseSsr: number;
} = { srPity: 20, ssrPity: 90, baseSr: 3.908, baseSsr: 0.994 };

/** Au plus tard à ce paquet d'un set sans SR ni SSR, la carte chance est une SR ou mieux. */
export const SR_PITY = BOOSTER_ODDS.srPity;
/** Au plus tard à ce paquet d'un set sans SSR, la carte chance est une SSR (null : aucune). */
export const SSR_PITY = BOOSTER_ODDS.ssrPity;

/**
 * Poids de la carte chance : SR et SSR à leur poids de base, le reste réparti entre rare, épique
 * et légendaire au prorata des taux annoncés.
 */
export function chanceWeights(sr: number, ssr: number): SlotWeights {
  const others = CHANCE_RATES.rare + CHANCE_RATES.epic + CHANCE_RATES.legendary;
  const left = 100 - sr - ssr;
  return {
    rare: (left * CHANCE_RATES.rare) / others,
    epic: (left * CHANCE_RATES.epic) / others,
    legendary: (left * CHANCE_RATES.legendary) / others,
    sr,
    ssr,
  };
}

/**
 * Les 5 emplacements d'un paquet : 3 cartes de base, 1 peu commune ou mieux, 1 carte chance (rare
 * ou mieux, avec les garanties).
 */
export const BOOSTER_SLOTS: readonly SlotWeights[] = [
  { common: 75, uncommon: 25 },
  { common: 75, uncommon: 25 },
  { common: 75, uncommon: 25 },
  { uncommon: 70, rare: 25, epic: 5 },
  chanceWeights(BOOSTER_ODDS.baseSr, BOOSTER_ODDS.baseSsr),
];

/** Garantie à appliquer à la carte chance du prochain paquet. */
export type Forced = "sr" | "ssr" | null;

/**
 * Garantie du prochain paquet : `sinceSr` paquets depuis la dernière SR ou mieux, `sinceSsr`
 * depuis la dernière SSR (dans ce set). La SSR passe avant.
 */
export function forcedChance(sinceSr: number, sinceSsr: number): Forced {
  if (SSR_PITY !== null && sinceSsr >= SSR_PITY - 1) return "ssr";
  if (sinceSr >= SR_PITY - 1) return "sr";
  return null;
}

const CHANCE_SLOT = BOOSTER_SLOTS[BOOSTER_SLOTS.length - 1] ?? {};

/** Rareté de la carte chance : tirée selon ses poids, ou imposée par une garantie. */
export function drawChance(
  forced: Forced,
  rnd: () => number,
  weights: SlotWeights = CHANCE_SLOT,
): CardRarityId {
  if (forced === "ssr") return "ssr";
  if (forced === "sr") return pickRarity({ sr: weights.sr ?? 0, ssr: weights.ssr ?? 0 }, rnd);
  return pickRarity(weights, rnd);
}

/** Générateur pseudo-aléatoire à graine (mulberry32) : même graine, mêmes tirages. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Taux moyens réels (en %) de la carte chance sur `packs` paquets d'affilée, garanties
 * comprises : simulation déterministe (graine `seed`), pour le calibrage et les tests.
 */
export function simulateChance(
  packs: number,
  weights: SlotWeights = CHANCE_SLOT,
  seed = 1,
): Record<"rare" | "epic" | "legendary" | "sr" | "ssr", number> {
  const rnd = seeded(seed);
  const counts = { rare: 0, epic: 0, legendary: 0, sr: 0, ssr: 0 };
  let sinceSr = 0;
  let sinceSsr = 0;
  for (let i = 0; i < packs; i++) {
    const rarity = drawChance(forcedChance(sinceSr, sinceSsr), rnd, weights);
    if (rarity in counts) counts[rarity as keyof typeof counts]++;
    sinceSr = rarity === "sr" || rarity === "ssr" ? 0 : sinceSr + 1;
    sinceSsr = rarity === "ssr" ? 0 : sinceSsr + 1;
  }
  const pct = (n: number) => (100 * n) / packs;
  return {
    rare: pct(counts.rare),
    epic: pct(counts.epic),
    legendary: pct(counts.legendary),
    sr: pct(counts.sr),
    ssr: pct(counts.ssr),
  };
}

/**
 * Carte candidate au tirage : son id, sa rareté et, si connues, ses versions (une carte qui
 * n'existe qu'en full art pèse moins dans sa rareté, voir `drawWeight`).
 */
type PoolCard = { id: string; rarity: CardRarityId; hasNormal?: boolean; hasFullArt?: boolean };

/**
 * Choisit une carte parmi celles de la rareté tirée, au poids `drawWeight` (1, ou `altArtChance`
 * pour une carte qui n'existe qu'en full art). Un seul `rnd()` par carte, comme avant : les
 * raretés tirées (taux, garanties) ne changent pas. Poids total nul (chance à 0 et rareté faite
 * de seules cartes full art) : tirage à poids égaux, jamais de rareté vide.
 */
function pickCard<T extends PoolCard>(
  choices: readonly T[],
  rnd: () => number,
  altArtChance: number,
): T | undefined {
  const weights = choices.map((c) => drawWeight(c, altArtChance));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const roll = rnd();
  if (!(total > 0)) return choices[Math.floor(roll * choices.length)];
  let left = roll * total;
  for (const [i, card] of choices.entries()) {
    left -= weights[i] ?? 1;
    if (left < 0) return card;
  }
  return choices.at(-1);
}

/** Tire une rareté selon les poids de l'emplacement (`rnd` dans [0, 1[). */
function pickRarity(weights: SlotWeights, rnd: () => number): CardRarityId {
  const entries = Object.entries(weights) as [CardRarityId, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rnd() * total;
  for (const [rarity, weight] of entries) {
    roll -= weight;
    if (roll < 0) return rarity;
  }
  return entries.at(-1)?.[0] ?? "common";
}

/**
 * Cartes d'une rareté, ou, si le set n'en a aucune, de la rareté juste en dessous (puis encore en
 * dessous) ; à défaut, de la plus proche au-dessus.
 */
function candidates<T extends PoolCard>(pool: T[], rarity: CardRarityId): T[] {
  const rank = CARD_RARITIES.indexOf(rarity);
  const order = [...CARD_RARITIES.slice(0, rank + 1).reverse(), ...CARD_RARITIES.slice(rank + 1)];
  for (const r of order) {
    const found = pool.filter((c) => c.rarity === r);
    if (found.length) return found;
  }
  return [];
}

/** Raretés d'un paquet de test de l'admin : une carte de chacune, de rare à SSR (la SSR en dernier). */
export const TEST_PACK_RARITIES: readonly CardRarityId[] = [
  "rare",
  "epic",
  "legendary",
  "sr",
  "ssr",
];

/**
 * Paquet de test de l'admin : une carte de chaque rareté haute (rare, épique, légendaire, SR, SSR),
 * pour essayer les ouvertures, sons et effets de chaque rareté. Une rareté absente du set prend la
 * plus proche (comme un paquet normal). Jamais pour les joueurs.
 */
export function drawTestBooster<T extends PoolCard>(
  pool: T[],
  rnd: () => number = Math.random,
  altArtChance: number = ALT_ART_CHANCE,
): T[] {
  if (pool.length === 0) throw new CardInputError("Ce set n'a aucune carte à tirer.");
  return TEST_PACK_RARITIES.map((rarity) => {
    const choices = candidates(pool, rarity);
    const card = pickCard(choices, rnd, altArtChance);
    if (!card) throw new CardInputError("Ce set n'a aucune carte à tirer.");
    return card;
  });
}

/**
 * Tire les 5 cartes d'un paquet parmi `pool` (doublons possibles, dans un paquet comme d'un paquet
 * à l'autre). `forced` : garantie appliquée à la carte chance (SR ou mieux, ou SSR). Fonction
 * pure, testable avec un `rnd` déterministe. `altArtChance` : pour les tests seulement (par défaut
 * `ALT_ART_CHANCE`, poids des cartes qui n'existent qu'en full art).
 */
export function drawBooster<T extends PoolCard>(
  pool: T[],
  { forced = null, altArtChance = ALT_ART_CHANCE }: { forced?: Forced; altArtChance?: number } = {},
  rnd: () => number = Math.random,
): T[] {
  if (pool.length === 0) throw new CardInputError("Ce set n'a aucune carte à tirer.");
  return BOOSTER_SLOTS.map((weights, i) => {
    const chance = i === BOOSTER_SLOTS.length - 1;
    const rarity = chance ? drawChance(forced, rnd, weights) : pickRarity(weights, rnd);
    const choices = candidates(pool, rarity);
    const card = pickCard(choices, rnd, altArtChance);
    if (!card) throw new CardInputError("Ce set n'a aucune carte à tirer.");
    return card;
  });
}

const setInput = z.object({ setCode: z.string().trim().min(1).max(12) });

async function findSet(tx: DbTx, setCode: string): Promise<CardSet> {
  const set = await tx.tcgSet.findUnique({
    where: { code: setCode },
    select: { id: true, code: true, name: true },
  });
  if (!set) throw new CardInputError(`Set ${setCode} introuvable.`);
  return set;
}

/**
 * Paquets ouverts dans ce set depuis le dernier qui avait une SSR (`hasSsr`), une SR ou mieux
 * (`hasSrPlus`, règles admin) ou une SR (`hasSr`, règles des membres : une SSR ne compte pas).
 */
async function boostersSince(
  tx: DbTx,
  userId: string,
  setId: string,
  mark: "hasSsr" | "hasSrPlus" | "hasSr",
): Promise<number> {
  const last = await tx.tcgBoosterOpening.findFirst({
    where: { userId, setId, isTest: false, [mark]: true },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return tx.tcgBoosterOpening.count({
    // les paquets de test de l'admin ne comptent pas
    where: { userId, setId, isTest: false, ...(last && { createdAt: { gt: last.createdAt } }) },
  });
}

/**
 * Paquets ouverts dans ce set depuis la dernière SR ou mieux (règles admin) ou la dernière SR
 * (`member` : règles des membres, seule une SR remet ce compteur à zéro), et depuis la dernière SSR.
 */
async function pityCounters(tx: DbTx, userId: string, setId: string, member = false) {
  const [sinceSr, sinceSsr] = await Promise.all([
    boostersSince(tx, userId, setId, member ? "hasSr" : "hasSrPlus"),
    boostersSince(tx, userId, setId, "hasSsr"),
  ]);
  return { sinceSr, sinceSsr };
}

/** Garantie du prochain paquet normal du joueur dans ce set. */
async function nextForced(tx: DbTx, userId: string, setId: string): Promise<Forced> {
  const { sinceSr, sinceSsr } = await pityCounters(tx, userId, setId);
  return forcedChance(sinceSr, sinceSsr);
}

/**
 * Où en sont les garanties du joueur dans un set : nombre de paquets au plus (le prochain compris)
 * avant la SR ou mieux garantie, et avant la SSR garantie (null : pas de garantie SSR).
 */
export async function boosterPity(
  player: Player,
  input: z.input<typeof setInput>,
): Promise<{ untilSr: number; untilSsr: number | null }> {
  assertAdmin(player);
  const { setCode } = setInput.parse(input);
  const set = await findSet(db, setCode);
  const { sinceSr, sinceSsr } = await pityCounters(db, player.id, set.id);
  return {
    untilSr: Math.max(1, SR_PITY - sinceSr),
    untilSsr: SSR_PITY === null ? null : Math.max(1, SSR_PITY - sinceSsr),
  };
}

/**
 * Où en sont les garanties d'un MEMBRE dans un set publié (règles des membres) : nombre de paquets
 * au plus (le prochain compris) avant la SR garantie, et avant la SSR garantie.
 */
export async function memberBoosterPity(
  player: Player,
  input: z.input<typeof setInput>,
): Promise<{ untilSr: number; untilSsr: number }> {
  const { setCode } = setInput.parse(input);
  const set = await findSet(db, setCode);
  await assertVisibleSet(player, set);
  const { sinceSr, sinceSsr } = await pityCounters(db, player.id, set.id, true);
  return {
    untilSr: Math.max(1, MEMBER_PITY.sr - sinceSr),
    untilSsr: Math.max(1, MEMBER_PITY.ssr - sinceSsr),
  };
}

/** Carte tirable du set, avec ses versions (pour tirer la version obtenue). */
type PoolEntry = PoolCard & { hasNormal: boolean; hasFullArt: boolean };

/** Cartes d'un paquet tiré : id, rareté au tirage et version obtenue, dans l'ordre du paquet. */
const drawnSchema = z
  .array(
    z.object({
      id: z.string(),
      rarity: z.enum(CARD_RARITIES),
      version: z.enum(CARD_LAYOUTS),
    }),
  )
  .min(1);
type Drawn = z.infer<typeof drawnSchema>;

/**
 * Cartes tirables. Paquet des joueurs : celles du set. Paquet de test de l'admin (`test`) : TOUTES
 * les cartes du jeu, réserve (« S? ») et autres sets compris, avec ou sans image, doublons compris ;
 * seule la corbeille est écartée. Le test marche donc même quand le set est vide (2026-11-24).
 */
async function loadPool(tx: DbTx, setId: string, test = false): Promise<PoolEntry[]> {
  const pool = await tx.tcgCard.findMany({
    where: test ? { deletedAt: null } : { setId, deletedAt: null },
    select: { id: true, rarity: true, hasNormal: true, hasFullArt: true },
    // ordre fixe : un même tirage aléatoire (`rnd`) donne le même paquet
    orderBy: { id: "asc" },
  });
  return pool as PoolEntry[];
}

/**
 * Empreinte d'un tirage : les cartes tirables du set (id, rareté, versions) et la garantie
 * appliquée (ou « test »). Un paquet tiré d'avance dont l'empreinte ne correspond plus (carte
 * supprimée, déplacée, rareté ou versions changées, carte ajoutée, garanties changées) est tiré à
 * nouveau : il suit toujours les chances et les garanties du moment.
 */
export function poolKey(pool: readonly PoolEntry[], forced: Forced | "test"): string {
  const hash = createHash("sha256");
  // la chance Alt Art règle aussi le poids des cartes full art seule : la changer retire les paquets
  hash.update(`aa${ALT_ART_CHANCE}|`);
  for (const c of pool) hash.update(`${c.id}:${c.rarity}:${+c.hasNormal}${+c.hasFullArt}|`);
  return `${forced ?? "-"}:${hash.digest("base64url")}`;
}

/** Tire un paquet (raretés, puis versions) : paquet normal, garanties comprises, ou de test. */
function drawPack(
  pool: PoolEntry[],
  forced: Forced | "test",
  rnd: (() => number) | undefined,
): Drawn {
  const picked =
    forced === "test" ? drawTestBooster(pool, rnd) : drawBooster(pool, { forced }, rnd);
  // La version se tire après les raretés de tout le paquet : taux et garanties inchangés.
  const byPool = new Map(pool.map((c) => [c.id, c]));
  return picked.map((c) => ({
    id: c.id,
    rarity: c.rarity,
    version: drawVersion(byPool.get(c.id) ?? { hasNormal: true, hasFullArt: false }, rnd),
  }));
}

/*
 * Paquets des MEMBRES, réglages retenus le 13/12/2026 (fichier de réglages de l'économie des
 * boosters), cartes 4 et 5 et anti-répétition revues le 19/12 (proposition « Les deux ») : cartes
 * 1 à 3 de toute rareté, cartes 4 et 5 rare ou mieux ; jamais deux fois la même carte dans un
 * paquet, une carte déjà possédée pèse ×0,5, une carte sortie dans les 2 derniers paquets ×0,25 ; SR
 * garantie au 20e paquet d'un set sans SR (seule une SR remet ce compteur à zéro), SSR au 40e sans
 * SSR (une SR/SSR des cartes 1 à 4 compte aussi) ; full art 2 % (cartes 1 à 4) et 8 % (carte 5),
 * 50 % pour une SR/SSR dont la normale est déjà possédée ; une SR/SSR jamais eue pèse ×2 au tirage.
 * Une carte qui n'existe qu'en full art tombe comme les autres de sa rareté (même poids, pas le
 * poids réduit des paquets admin), sans jet de full art, et se reçoit en full art.
 */

/** Poids des raretés (en %) des 5 cartes d'un paquet de membre. */
export const MEMBER_SLOTS: readonly SlotWeights[] = [
  ...Array.from({ length: 3 }, () => ({
    common: 46.7,
    uncommon: 35,
    rare: 13,
    epic: 4,
    legendary: 1,
    sr: 0.2,
    ssr: 0.1,
  })),
  // 19/12 : carte 4 avec moins d'épiques et de légendaires, carte 5 à partir de rare
  { rare: 75, epic: 18, legendary: 5.5, sr: 1.2, ssr: 0.3 },
  { rare: 40, epic: 40, legendary: 15, sr: 4, ssr: 1 },
];

/** Garanties des membres : SR au plus tard au 20e paquet d'un set sans SR, SSR au 40e sans SSR. */
export const MEMBER_PITY = { sr: 20, ssr: 40 } as const;

/**
 * Chance (sur 1) de full art d'une carte tirée qui a ses deux versions, par carte du paquet ;
 * `ownedHigh` : pour une SR/SSR dont le membre a déjà la normale. 19/12, choix de l'utilisateur :
 * 5 % par carte et 10 % sur la 5e (avant : 2 % et 8 %), soit ≈ 1 paquet sur 4 avec une full art.
 */
export const MEMBER_FULL_ART = { slots: [0.05, 0.05, 0.05, 0.05, 0.1], ownedHigh: 0.5 } as const;

/** Poids au tirage d'une SR/SSR que le membre n'a jamais eue (aucune version), les autres : 1. */
export const NEVER_OWNED_HIGH_WEIGHT = 2;

/**
 * Anti-répétition des membres (19/12, proposition « Les deux » du simulateur de réglages). Poids
 * d'une carte dans sa rareté : `owned` (×0,5) si le membre en a une version, sinon 1 (ou
 * `NEVER_OWNED_HIGH_WEIGHT` pour une SR/SSR jamais eue) ; puis × `recent` (0,25) si elle est sortie
 * dans ses `recentPacks` derniers paquets de ce set ; 0 si elle est déjà dans ce paquet.
 */
export const MEMBER_ANTI_REPEAT = { owned: 0.5, recent: 0.25, recentPacks: 2 } as const;

/** Poids au tirage d'une carte d'un paquet de membre (voir `MEMBER_ANTI_REPEAT`). */
export function memberCardWeight(
  card: { id: string; rarity: CardRarityId },
  owned: ReadonlyMap<string, unknown>,
  recent: ReadonlySet<string>,
): number {
  const base = owned.has(card.id)
    ? MEMBER_ANTI_REPEAT.owned
    : isHigh(card)
      ? NEVER_OWNED_HIGH_WEIGHT
      : 1;
  return recent.has(card.id) ? base * MEMBER_ANTI_REPEAT.recent : base;
}

/** Garantie du prochain paquet d'un membre : la SSR passe avant. */
export function memberForced(sinceSr: number, sinceSsr: number): Forced {
  if (sinceSsr >= MEMBER_PITY.ssr - 1) return "ssr";
  if (sinceSr >= MEMBER_PITY.sr - 1) return "sr";
  return null;
}

const isHigh = (c: { rarity: CardRarityId }) => c.rarity === "sr" || c.rarity === "ssr";

/**
 * Cartes où tirer une carte de membre de cette rareté, sans celles déjà dans le paquet (`used`).
 * Rareté absente du set : règle habituelle (`candidates`). Rareté épuisée par le paquet : la plus
 * proche au-dessus, sinon en dessous. Set entier déjà dans le paquet : doublon permis.
 */
function memberCandidates<T extends PoolEntry>(
  pool: readonly T[],
  used: ReadonlySet<string>,
  rarity: CardRarityId,
): T[] {
  const fresh = pool.filter((c) => !used.has(c.id));
  if (fresh.length === 0) return candidates([...pool], rarity);
  if (!pool.some((c) => c.rarity === rarity)) return candidates(fresh, rarity);
  const rank = CARD_RARITIES.indexOf(rarity);
  const order = [...CARD_RARITIES.slice(rank), ...CARD_RARITIES.slice(0, rank).reverse()];
  for (const r of order) {
    const found = fresh.filter((c) => c.rarity === r);
    if (found.length) return found;
  }
  return [];
}

/**
 * Tire un paquet de membre (raretés, cartes puis versions), fonction pure. `forced` : la carte 5
 * est exactement une SR ou une SSR. `owned` : versions déjà possédées par le membre, par carte.
 * `recent` : cartes de ses `MEMBER_ANTI_REPEAT.recentPacks` derniers paquets de ce set. Une carte
 * déjà tirée dans ce paquet est écartée ; si toutes les cartes de la rareté tirée y sont déjà, la
 * carte vient de la rareté au-dessus (sinon en dessous : une carte 4 ou 5 reste rare ou mieux), et
 * seulement si le set entier y est déjà (moins de 5 cartes), un doublon est permis.
 */
export function drawMemberPack(
  pool: readonly PoolEntry[],
  forced: Forced,
  owned: ReadonlyMap<string, ReadonlySet<CardLayout>>,
  rnd: () => number = Math.random,
  recent: ReadonlySet<string> = new Set(),
): Drawn {
  if (pool.length === 0) throw new CardInputError("Ce set n'a aucune carte à tirer.");
  const used = new Set<string>();
  return MEMBER_SLOTS.map((weights, i) => {
    const last = i === MEMBER_SLOTS.length - 1;
    const rarity = last && forced ? forced : pickRarity(weights, rnd);
    const choices = memberCandidates(pool, used, rarity);
    const w = choices.map((c) => memberCardWeight(c, owned, recent));
    let left = rnd() * w.reduce((a, b) => a + b, 0);
    let card = choices.at(-1);
    for (const [j, c] of choices.entries()) {
      left -= w[j] ?? 1;
      if (left < 0) {
        card = c;
        break;
      }
    }
    if (!card) throw new CardInputError("Ce set n'a aucune carte à tirer.");
    used.add(card.id);
    const chance =
      isHigh(card) && owned.get(card.id)?.has("normal")
        ? MEMBER_FULL_ART.ownedHigh
        : (MEMBER_FULL_ART.slots[i] ?? MEMBER_FULL_ART.slots[0]);
    // une carte en full art seule ne fait pas de jet : `drawVersion` la donne en full art
    return { id: card.id, rarity: card.rarity, version: drawVersion(card, rnd, chance) };
  });
}

/** Un set que ce joueur peut ouvrir ou voir : tous pour un admin, les publiés sinon. */
export async function assertVisibleSet(player: Admin, set: CardSet, tx: DbTx = db): Promise<void> {
  if (!isAdmin(player.discordId) && !(await isSetPublished(set.id, { tx }))) {
    throw new CardInputError(`Set ${set.code} introuvable.`);
  }
}

/** Le set tel que ce joueur le voit : sous son nom public pour un membre. */
export function shownSet(player: Admin, set: CardSet): CardSet {
  return isAdmin(player.discordId) ? set : { ...set, name: publicSetName(set) };
}

/**
 * Le prochain tirage d'un joueur : son empreinte, et de quoi le tirer (sans rien tirer d'avance).
 * L'empreinte d'un paquet de membre ne dépend pas de sa collection : acheter une carte ne fait pas
 * retirer le paquet qui attend (il garde les poids du moment où il a été tiré).
 */
async function drawPlan(
  tx: DbTx,
  userId: string,
  setId: string,
  pool: PoolEntry[],
  test: boolean,
  member: boolean,
  rnd: (() => number) | undefined,
): Promise<{ key: string; draw: () => Drawn }> {
  if (member) {
    const { sinceSr, sinceSsr } = await pityCounters(tx, userId, setId, true);
    const forced = memberForced(sinceSr, sinceSsr);
    const rows = await tx.tcgOwnedCard.findMany({
      where: { userId, card: { setId } },
      select: { cardId: true, version: true },
    });
    const owned = new Map<string, Set<CardLayout>>();
    for (const r of rows) owned.set(r.cardId, (owned.get(r.cardId) ?? new Set()).add(r.version));
    // derniers paquets du membre dans ce set (le paquet qui vient d'être ouvert compris)
    const lastPacks = await tx.tcgBoosterOpening.findMany({
      where: { userId, setId, isTest: false },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MEMBER_ANTI_REPEAT.recentPacks,
      select: { cardIds: true },
    });
    const recent = new Set(lastPacks.flatMap((p) => p.cardIds));
    return {
      // membre3 (19/12) : les paquets tirés d'avance avec les anciens réglages (dont le taux de
      // full art d'avant) sont retirés
      key: `membre3:${poolKey(pool, forced)}`,
      draw: () => drawMemberPack(pool, forced, owned, rnd, recent),
    };
  }
  const forced = test ? "test" : await nextForced(tx, userId, setId);
  return { key: poolKey(pool, forced), draw: () => drawPack(pool, forced, rnd) };
}

/** Clé du paquet tiré d'avance d'un joueur, pour un set et un type de paquet. */
const pendingWhere = (userId: string, setId: string, isTest: boolean) => ({
  userId_setId_isTest: { userId, setId, isTest },
});

async function savePending(
  tx: DbTx,
  userId: string,
  setId: string,
  isTest: boolean,
  cards: Drawn,
  key: string,
) {
  await tx.tcgPendingBooster.upsert({
    where: pendingWhere(userId, setId, isTest),
    create: { userId, setId, isTest, cards, poolKey: key },
    update: { cards, poolKey: key, createdAt: new Date() },
  });
}

/**
 * Prochain paquet du joueur, tiré d'avance : celui qui attend s'il suit encore le set et les
 * garanties du moment (`poolKey`), sinon un nouveau tirage, enregistré. À appeler sous le verrou
 * du joueur (`lockPlayer`).
 */
async function pendingPack(
  tx: DbTx,
  userId: string,
  setId: string,
  test: boolean,
  rnd: (() => number) | undefined,
  member = false,
): Promise<{ pool: PoolEntry[]; drawn: Drawn }> {
  const pool = await loadPool(tx, setId, test);
  const { key, draw } = await drawPlan(tx, userId, setId, pool, test, member, rnd);
  const row = await tx.tcgPendingBooster.findUnique({ where: pendingWhere(userId, setId, test) });
  const kept = row?.poolKey === key ? drawnSchema.safeParse(row.cards) : null;
  if (kept?.success) return { pool, drawn: kept.data };
  const drawn = draw();
  await savePending(tx, userId, setId, test, drawn, key);
  return { pool, drawn };
}

/** Les cartes d'un paquet tiré, chacune dans sa version (`layout`), dans l'ordre du paquet. */
async function cardsOf(tx: DbTx, drawn: Drawn): Promise<Card[]> {
  const rows = await tx.tcgCard.findMany({
    where: { id: { in: [...new Set(drawn.map((c) => c.id))] } },
    include: withSet,
  });
  const byId = new Map(rows.map((r) => [r.id, toCard(r)]));
  return drawn.flatMap((c) => {
    const card = byId.get(c.id);
    return card ? [{ ...card, layout: c.version }] : [];
  });
}

/**
 * Un paquet à la fois par joueur : les garanties comptent les paquets précédents. Sert aussi aux
 * achats de boosters et de cartes et au désenchantement (une opération à la fois par membre).
 */
export async function lockPlayer(tx: DbTx, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tcg-booster-${userId}`}))`;
}

/**
 * Prochain paquet du joueur dans ce set, déjà tiré (le tire s'il n'y en a pas) : les cartes qu'il
 * aura en l'ouvrant, pour précharger leurs illustrations. Il reste le même jusqu'à son ouverture
 * (recharger la page ne le change pas), sauf si le set ou les garanties changent entre-temps.
 */
export async function peekBooster(
  player: Player,
  input: z.input<typeof setInput>,
  opts?: { tx?: DbTx; rnd?: () => number; test?: boolean },
): Promise<{ set: CardSet; cards: Card[] }> {
  assertAdmin(player);
  const { setCode } = setInput.parse(input);
  return withTx(async (tx) => {
    await lockPlayer(tx, player.id);
    const set = await findSet(tx, setCode);
    const { drawn } = await pendingPack(tx, player.id, set.id, opts?.test ?? false, opts?.rnd);
    return { set, cards: await cardsOf(tx, drawn) };
  }, opts);
}

/**
 * Ouvre un paquet du set : consomme le paquet tiré d'avance (`peekBooster` ; tiré sur le moment
 * s'il n'y en a pas), ajoute ses cartes à la collection du joueur, note le paquet, puis tire le
 * suivant. Renvoie les cartes dans l'ordre du paquet (la carte chance en dernier) et celles du
 * paquet suivant (`next`), à précharger.
 */
export async function openBooster(
  player: Player,
  input: z.input<typeof setInput>,
  opts?: { tx?: DbTx; rnd?: () => number; test?: boolean },
): Promise<{ set: CardSet; cards: Card[]; next: Card[] }> {
  assertAdmin(player);
  const { setCode } = setInput.parse(input);
  const test = opts?.test ?? false;
  return withTx(async (tx) => {
    await lockPlayer(tx, player.id);
    const set = await findSet(tx, setCode);
    const { cards, next } = await openPack(tx, player.id, set.id, {
      test,
      member: false,
      rnd: opts?.rnd,
    });
    return { set, cards, next };
  }, opts);
}

/**
 * Prochain paquet d'un MEMBRE dans ce set (règles des membres, set publié), déjà tiré : comme
 * `peekBooster`, sans rien consommer. Tout membre connecté.
 */
export async function peekMemberBooster(
  player: Player,
  input: z.input<typeof setInput>,
  opts?: { tx?: DbTx; rnd?: () => number },
): Promise<{ set: CardSet; cards: Card[] }> {
  const { setCode } = setInput.parse(input);
  return withTx(async (tx) => {
    await lockPlayer(tx, player.id);
    const set = await findSet(tx, setCode);
    await assertVisibleSet(player, set, tx);
    const { drawn } = await pendingPack(tx, player.id, set.id, false, opts?.rnd, true);
    return { set: shownSet(player, set), cards: await cardsOf(tx, drawn) };
  }, opts);
}

/**
 * Set ouvrable par ce membre (publié, ou tout set pour un admin), lu dans la transaction de
 * l'appelant. Pour member-boosters.ts.
 */
export async function findMemberSet(
  tx: DbTx,
  player: Admin,
  input: z.input<typeof setInput>,
): Promise<CardSet> {
  const { setCode } = setInput.parse(input);
  const set = await findSet(tx, setCode);
  await assertVisibleSet(player, set, tx);
  return set;
}

/** Raretés qui apparaissent dans l'activité récente quand un membre les tire (avec toute full art). */
const RARE_ACTIVITY: readonly CardRarityId[] = ["sr", "ssr"];

/**
 * Activité récente : une ligne `tcg/rare_card` par SR, SSR ou full art (AA) tirée dans un vrai
 * booster de membre (jamais les paquets d'essai de l'admin). Payload : rareté, version (full art),
 * set (lien vers le Potodex) et id de l'ouverture ; jamais le nom ni l'image de la carte (règle de
 * l'utilisateur, 19/12).
 */
/**
 * Délai maximal avant qu'une sortie rare entre dans l'activité récente : la ligne attend que le
 * joueur quitte l'écran d'ouverture (`revealRareCards`, ouverture suivante), sinon ce délai
 * (onglet fermé net). Pas de spoil pendant l'ouverture (règle de l'utilisateur, 20/12).
 */
export const RARE_REVEAL_DELAY_MS = 10 * 60 * 1000;

async function publishRareCards(
  tx: DbTx,
  userId: string,
  setId: string,
  drawn: Drawn,
  openingId: string,
): Promise<void> {
  const rare = drawn.filter((c) => c.version === "fullart" || RARE_ACTIVITY.includes(c.rarity));
  if (rare.length === 0) return;
  // L'événement pointe vers core.users (clé étrangère) : sans compte (joueur de test, compte
  // supprimé), pas de ligne d'activité, plutôt qu'une ouverture de booster annulée.
  if (!(await getUser(userId))) return;
  const set = await tx.tcgSet.findUnique({ where: { id: setId }, select: { code: true } });
  const visibleAt = new Date(Date.now() + RARE_REVEAL_DELAY_MS);
  for (const c of rare) {
    await publishEvent(
      {
        userId,
        app: "tcg",
        type: "rare_card",
        payload: {
          rarity: c.rarity,
          fullArt: c.version === "fullart",
          set: set?.code ?? "",
          // ouverture d'origine : le rattrapage des ouvertures d'avant #196 s'en sert contre les doublons
          openingId,
        },
        visibleAt,
      },
      { tx },
    );
  }
}

/**
 * Ouvre le paquet tiré d'avance (règles des membres si `member`), dans la transaction de
 * l'appelant, sous le verrou du joueur (`lockPlayer`) : cartes ajoutées à la collection et à
 * l'historique, paquet noté au journal, paquet suivant tiré. Renvoie l'id du paquet noté.
 */
export async function openPack(
  tx: DbTx,
  userId: string,
  setId: string,
  { test, member, rnd }: { test: boolean; member: boolean; rnd: (() => number) | undefined },
): Promise<{ openingId: string; cards: Card[]; next: Card[] }> {
  const { pool, drawn } = await pendingPack(tx, userId, setId, test, rnd, member);

  const counts = new Map<string, { cardId: string; version: CardLayout; n: number }>();
  for (const c of drawn) {
    const key = `${c.id}:${c.version}`;
    const seen = counts.get(key);
    if (seen) seen.n += 1;
    else counts.set(key, { cardId: c.id, version: c.version, n: 1 });
  }
  for (const { cardId, version, n } of counts.values()) {
    await tx.tcgOwnedCard.upsert({
      where: { userId_cardId_version: { userId, cardId, version } },
      create: { userId, cardId, version, count: n },
      update: { count: { increment: n } },
    });
  }
  // historique « obtenue un jour » des hauts-faits, dans la même transaction ; pas pour un paquet
  // de test de l'admin (cartes d'essai, hors hauts-faits)
  if (!test) await recordCardGains({ userId, gains: [...counts.values()] }, { tx });
  const opening = await tx.tcgBoosterOpening.create({
    data: {
      userId,
      setId,
      cardIds: drawn.map((c) => c.id),
      hasSsr: drawn.some((c) => c.rarity === "ssr"),
      hasSrPlus: drawn.some((c) => c.rarity === "sr" || c.rarity === "ssr"),
      hasSr: drawn.some((c) => c.rarity === "sr"),
      isTest: test,
    },
    select: { id: true },
  });

  // Paquet consommé : le suivant le remplace aussitôt, garanties à jour (ce paquet compte déjà).
  const plan = await drawPlan(tx, userId, setId, pool, test, member, rnd);
  const next = plan.draw();
  await savePending(tx, userId, setId, test, next, plan.key);

  const [cards, nextCards] = await Promise.all([cardsOf(tx, drawn), cardsOf(tx, next)]);
  if (member && !test) await publishRareCards(tx, userId, setId, drawn, opening.id);
  return { openingId: opening.id, cards, next: nextCards };
}

/**
 * Case du Potodex : une version d'une carte (normale ou Alt Art). La carte (dans cette version,
 * `layout`) si elle a été trouvée, sinon seulement son numéro et sa version (en noir).
 */
export type PotodexEntry =
  | { number: number; version: CardLayout; altArt: boolean; found: true; count: number; card: Card }
  | { number: number; version: CardLayout; altArt: boolean; found: false };

/**
 * Potodex d'un joueur pour un set : chaque version active de chaque carte du set, dans l'ordre des
 * numéros (la normale puis l'Alt Art). Une version pas encore trouvée ne révèle que son numéro et
 * sa version (ni nom, ni rareté, ni illustration). `found` et `total` comptent les versions.
 */
export async function getPotodex(
  player: Player,
  input: z.input<typeof setInput>,
): Promise<Potodex> {
  return readPotodex(player, input, false);
}

/**
 * Aperçu admin « tout débloqué » : le Potodex d'un set tel que le verrait un joueur qui possède
 * chaque version de chaque carte (un exemplaire chacune). Lecture seule : la vraie collection (cartes
 * trouvées, paquets ouverts) n'est ni lue ni modifiée.
 */
export async function getCompletePotodex(
  player: Player,
  input: z.input<typeof setInput>,
): Promise<Potodex> {
  return readPotodex(player, input, true);
}

/** Code de l'aperçu « Toutes les cartes » (minuscules : ne peut pas être celui d'un vrai set). */
export const ALL_CARDS_CODE = "toutes";

/**
 * Aperçu admin « tout débloqué », toutes cartes confondues : chaque carte du jeu, tous sets et
 * réserve compris, numérotée ou non, avec ou sans image, hors corbeille et hors doublons (note
 * « Doublon »), chaque version trouvée en un exemplaire. Cases numérotées de 1 à n dans l'ordre :
 * set (le plus ancien d'abord, la réserve à la fin), numéro, date de création. Lecture seule : la
 * vraie collection n'est ni lue ni modifiée.
 */
export async function getAllCardsPotodex(player: Player): Promise<Potodex> {
  assertAdmin(player);
  const rows = (
    await db.tcgCard.findMany({
      where: { deletedAt: null },
      orderBy: [{ set: { createdAt: "asc" } }, { number: "asc" }, { createdAt: "asc" }],
      include: withSet,
    })
  ).filter((row) => !isDuplicateNote(row.adminNote));
  const entries = rows.flatMap((row, i) =>
    cardVersions(row).map((version): PotodexEntry => ({
      number: i + 1,
      version,
      altArt: isAltArt(row, version),
      found: true,
      count: 1,
      card: { ...toCard(row), layout: version },
    })),
  );
  return {
    set: { id: "", code: ALL_CARDS_CODE, name: "Toutes les cartes" },
    entries,
    found: entries.length,
    total: entries.length,
    size: rows.length,
    boosters: 0,
  };
}

/** Potodex d'un set : ses cases, et les compteurs (versions trouvées, paquets ouverts). */
export type Potodex = {
  set: CardSet;
  entries: PotodexEntry[];
  /** Versions trouvées, et versions du set (chaque carte en compte une ou deux). */
  found: number;
  total: number;
  /** Cartes numérotées du set (pour « 07/44 »). */
  size: number;
  boosters: number;
};

async function readPotodex(
  player: Player,
  input: z.input<typeof setInput>,
  complete: boolean,
): Promise<Potodex> {
  // aperçu « tout débloqué » : admins ; vrai Potodex : tout membre, sets publiés seulement
  if (complete) assertAdmin(player);
  const { setCode } = setInput.parse(input);
  const found = await findSet(db, setCode);
  await assertVisibleSet(player, found);
  const set = shownSet(player, found);
  const [rows, owned, boosters] = await Promise.all([
    db.tcgCard.findMany({
      where: { setId: set.id, deletedAt: null, number: { not: null } },
      orderBy: { number: "asc" },
      include: withSet,
    }),
    complete
      ? []
      : db.tcgOwnedCard.findMany({
          where: { userId: player.id, card: { setId: set.id } },
          select: { cardId: true, version: true, count: true },
        }),
    complete ? 0 : db.tcgBoosterOpening.count({ where: { userId: player.id, setId: set.id } }),
  ]);
  const counts = new Map(owned.map((o) => [`${o.cardId}:${o.version}`, o.count]));
  const entries: PotodexEntry[] = rows.flatMap((row) =>
    cardVersions(row).map((version): PotodexEntry => {
      const number = row.number ?? 0;
      const count = complete ? 1 : counts.get(`${row.id}:${version}`);
      // case « AA » : seulement pour la variante d'une carte qui a aussi sa normale
      const altArt = isAltArt(row, version);
      return count
        ? { number, version, altArt, found: true, count, card: { ...toCard(row), layout: version } }
        : { number, version, altArt, found: false };
    }),
  );
  return {
    set,
    entries,
    found: entries.filter((e) => e.found).length,
    total: entries.length,
    size: rows.length,
    boosters,
  };
}

/**
 * Vide la collection de test du joueur : cartes trouvées, paquets ouverts (garantie comprise) et
 * paquets tirés d'avance.
 */
export async function resetCollection(player: Player, opts?: { tx?: DbTx }): Promise<void> {
  assertAdmin(player);
  await withTx(async (tx) => {
    await tx.tcgOwnedCard.deleteMany({ where: { userId: player.id } });
    await tx.tcgBoosterOpening.deleteMany({ where: { userId: player.id } });
    // les paquets tirés d'avance suivaient les anciennes garanties
    await tx.tcgPendingBooster.deleteMany({ where: { userId: player.id } });
    // sons de victoire découverts : le prochain paquet les fait redécouvrir
    await resetHeardVictorySounds(player, tx);
  }, opts);
}
