import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { credit, getBalance } from "@app/economy";
import { beforeEach, describe, expect, it } from "vitest";
import {
  boosterPity,
  buyBooster,
  buyMissingCard,
  CARD_PRICES,
  CARD_RARITIES,
  type CardLayout,
  type CardRarityId,
  createCard,
  disenchantCard,
  disenchantValue,
  drawMemberPack,
  ensureSet,
  claimFreeBooster,
  getBoosterStatus,
  getMiniPotodex,
  getPotodex,
  listCardOffers,
  listVisibleSets,
  MEMBER_PITY,
  memberBoosterPity,
  memberForced,
  openBooster,
  openMemberBooster,
  parisWeekKey,
  peekMemberBooster,
  setSetPublished,
  TcgShopError,
  toggleFavoriteCard,
} from "../src/index";

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
/** Même collection que MEMBER, droits d'admin (pour lire la garantie admin de ce joueur). */
const MEMBER_AS_ADMIN = { id: MEMBER.id, discordId: ADMIN.discordId };

const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;

/** Suite de tirages fixée à l'avance (puis 0), pour des paquets prévisibles. */
const sequence =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;

/** Générateur à graine (mulberry32) : même graine, mêmes tirages. */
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

const rank = (r: CardRarityId) => CARD_RARITIES.indexOf(r);
const both = { hasNormal: true, hasFullArt: true };
const fullArtOnly = { hasNormal: false, hasFullArt: true };
const NONE = new Map<string, Set<CardLayout>>();

/** Refus attendu : une `TcgShopError` de ce code. */
async function rejectsWith(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(TcgShopError);
  expect((error as TcgShopError).code).toBe(code);
}

describe("tirage des membres (pur)", () => {
  const pool = CARD_RARITIES.map((rarity) => ({ id: `x-${rarity}`, rarity, ...both }));

  it("cartes 4 et 5 rare ou mieux, jamais deux fois la même carte, sur 3 000 paquets", () => {
    const rnd = seeded(7);
    const seen = new Set<CardRarityId>();
    for (let i = 0; i < 3000; i++) {
      const pack = drawMemberPack(pool, null, NONE, rnd);
      expect(pack).toHaveLength(5);
      expect(rank(pack[3]?.rarity ?? "common")).toBeGreaterThanOrEqual(rank("rare"));
      expect(rank(pack[4]?.rarity ?? "common")).toBeGreaterThanOrEqual(rank("rare"));
      expect(new Set(pack.map((c) => c.id)).size).toBe(5);
      for (const c of pack.slice(0, 3)) seen.add(c.rarity);
    }
    // cartes 1 à 3 : toute rareté possible, la commune comprise
    expect(seen.has("common")).toBe(true);
    expect(seen.has("legendary")).toBe(true);
  });

  it("tirages à 0, une carte par rareté : C, C, C, R, R tirées, la rareté au-dessus prend le relais", () => {
    const pack = drawMemberPack(pool, null, NONE, sequence());
    expect(pack.map((c) => c.rarity)).toEqual(["common", "uncommon", "rare", "epic", "legendary"]);
  });

  it("garantie SR : la carte 5 est exactement une SR (jamais une SSR) ; garantie SSR : une SSR", () => {
    expect(drawMemberPack(pool, "sr", NONE, sequence())[4]?.rarity).toBe("sr");
    expect(drawMemberPack(pool, "ssr", NONE, sequence())[4]?.rarity).toBe("ssr");
  });

  it("garanties : SR au 20e paquet sans SR, SSR au 40e sans SSR, la SSR passe avant", () => {
    expect(MEMBER_PITY).toEqual({ sr: 20, ssr: 40 });
    expect(memberForced(18, 0)).toBeNull();
    expect(memberForced(19, 0)).toBe("sr");
    expect(memberForced(0, 38)).toBeNull();
    expect(memberForced(0, 39)).toBe("ssr");
    expect(memberForced(19, 39)).toBe("ssr");
  });

  it("carte en full art seule : poids d'une SR normale, aucun jet de full art, reçue en full art", () => {
    // 4 communes pour les cartes 1 à 4 (jamais deux fois la même carte dans un paquet)
    const commons = ["c1", "c2", "c3", "c4"].map((id) => ({
      id,
      rarity: "common" as const,
      ...both,
    }));
    const srPool = [
      ...commons,
      { id: "a-sr", rarity: "sr" as const, ...both },
      { id: "b-fa", rarity: "sr" as const, ...fullArtOnly },
    ];
    const owned = new Map<string, Set<CardLayout>>([
      ["a-sr", new Set<CardLayout>(["normal"])],
      ["b-fa", new Set<CardLayout>(["fullart"])],
    ]);
    // poids 0,5 et 0,5 (deux cartes eues ; pas le poids réduit des paquets admin) : 0,6 → la 2e
    let calls = 0;
    const values = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6];
    const rnd = () => {
      calls++;
      return values.shift() ?? 0;
    };
    const pack = drawMemberPack(srPool, "sr", owned, rnd);
    expect(pack[4]).toEqual({ id: "b-fa", rarity: "sr", version: "fullart" });
    // 4 cartes × (rareté, carte, version) + carte 5 forcée : le choix de la carte, sans jet de version
    expect(calls).toBe(13);
  });

  it("une SR/SSR jamais eue pèse ×2, une déjà eue ×0,5", () => {
    const commons = ["c1", "c2", "c3", "c4"].map((id) => ({
      id,
      rarity: "common" as const,
      ...both,
    }));
    const srPool = [
      ...commons,
      { id: "a-sr", rarity: "sr" as const, ...both },
      { id: "b-sr", rarity: "sr" as const, ...both },
    ];
    const ownsA = new Map<string, Set<CardLayout>>([["a-sr", new Set<CardLayout>(["normal"])]]);
    const fifth = (owned: Map<string, Set<CardLayout>>) =>
      drawMemberPack(srPool, "sr", owned, sequence(...Array<number>(12).fill(0), 0.4, 0.9))[4];
    // poids 0,5 et 2 : 0,4 × 2,5 = 1 → B ; à poids égaux (les deux eues) : 0,4 × 1 = 0,4 → A
    expect(fifth(ownsA)?.id).toBe("b-sr");
    const ownsBoth = new Map([...ownsA, ["b-sr", new Set<CardLayout>(["fullart"])]]);
    expect(fifth(ownsBoth)?.id).toBe("a-sr");
  });

  it("full art : 10 % en carte 5, 5 % en cartes 1 à 4 (19/12), 50 % pour une SR/SSR dont la normale est eue", () => {
    type Entry = { id: string; rarity: CardRarityId; hasNormal: boolean; hasFullArt: boolean };
    const one: Entry[] = [{ id: "e", rarity: "epic", ...both }];
    const at = (slot: number, roll: number, p = one, owned = NONE) => {
      const rolls = Array<number>(15).fill(0.99);
      rolls[slot * 3 + 2] = roll;
      return drawMemberPack(p, null, owned, sequence(...rolls))[slot]?.version;
    };
    expect(at(4, 0.09)).toBe("fullart");
    expect(at(4, 0.11)).toBe("normal");
    expect(at(0, 0.049)).toBe("fullart");
    expect(at(0, 0.06)).toBe("normal");
    const sr = [{ id: "s", rarity: "sr" as const, ...both }];
    const ownsNormal = new Map([["s", new Set<CardLayout>(["normal"])]]);
    expect(at(0, 0.4, sr, ownsNormal)).toBe("fullart");
    expect(at(0, 0.4, sr)).toBe("normal");
  });
});

describe("parisWeekKey", () => {
  it("semaine ISO de Paris, du lundi au dimanche", () => {
    // jeudi 17/12/2026 et dimanche 20/12 23 h à Paris : semaine 51 ; lundi 21/12 0 h 30 : 52
    expect(parisWeekKey(new Date("2026-12-17T12:00:00Z"))).toBe("2026-W51");
    expect(parisWeekKey(new Date("2026-12-20T22:00:00Z"))).toBe("2026-W51");
    expect(parisWeekKey(new Date("2026-12-20T23:30:00Z"))).toBe("2026-W52");
    // vendredi 1er janvier 2027 : encore la semaine 53 de 2026
    expect(parisWeekKey(new Date("2027-01-01T12:00:00Z"))).toBe("2026-W53");
  });
});

describe("boosters des membres (base)", () => {
  let setId = "";

  async function addCards(rarity: CardRarityId, count: number, versions = both) {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const card = await createCard(ADMIN, {
        ...BASE,
        name: `${rarity} ${i + 1}${versions.hasNormal ? "" : " FA"}`,
        rarity,
        setId,
        ...versions,
        layout: versions.hasNormal ? "normal" : "fullart",
      });
      ids.push(card.id);
    }
    return ids;
  }

  async function fillSet() {
    for (const rarity of CARD_RARITIES) await addCards(rarity, 2);
  }

  async function setBalance(amount: number) {
    await credit({ userId: MEMBER.id, amount, reason: "test", idempotencyKey: `test:${amount}` });
  }

  /** Paquets déjà ouverts par le membre dans le set (journal), du plus ancien au plus récent. */
  async function pastOpenings(marks: { hasSr?: boolean; hasSsr?: boolean }[]) {
    const start = Date.now() - 1_000_000;
    await db.tcgBoosterOpening.createMany({
      data: marks.map((m, i) => ({
        userId: MEMBER.id,
        setId,
        cardIds: [],
        hasSr: m.hasSr ?? false,
        hasSsr: m.hasSsr ?? false,
        hasSrPlus: Boolean(m.hasSr || m.hasSsr),
        createdAt: new Date(start + i * 1000),
      })),
    });
  }

  beforeEach(async () => {
    await truncateTestDb();
    // membre en base : une SR/SSR/full art tirée publie un événement d'activité (clé étrangère)
    await db.user.create({
      data: { id: MEMBER.id, name: "Membre", email: "membre@example.test" },
    });
    setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    await setSetPublished(ADMIN, { setCode: "S1", published: true });
  });

  it("sets : un brouillon est invisible et inouvrable pour un membre, nom public du set de base", async () => {
    await ensureSet(ADMIN, { code: "S2", name: "Brouillon" });
    expect((await listVisibleSets(MEMBER)).map((s) => [s.code, s.name])).toEqual([
      ["S1", "Set de base"],
    ]);
    expect((await listVisibleSets(ADMIN)).map((s) => s.code)).toEqual(["S1", "S2"]);
    await expect(peekMemberBooster(MEMBER, { setCode: "S2" })).rejects.toThrow("introuvable");
    await expect(getPotodex(MEMBER, { setCode: "S2" })).rejects.toThrow("introuvable");
    expect((await getPotodex(MEMBER, { setCode: "S1" })).set.name).toBe("Set de base");
  });

  it("booster du jour donné une fois, consommé à l'ouverture ; ensuite refus NO_BOOSTER", async () => {
    await fillSet();
    // avant le clic : rien dans le stock, rien n'est donné tout seul
    expect(await getBoosterStatus(MEMBER)).toMatchObject({
      toOpen: 0,
      opened: 0,
      purchasesThisWeek: 0,
      purchaseLimit: 2,
      price: 10_000,
      dailyTaken: false,
      bonusUnlocked: false,
      bonusTaken: false,
    });
    await rejectsWith(openMemberBooster(MEMBER, { setCode: "S1" }), "NO_BOOSTER");
    // clic sur « Du jour » : +1 dans le stock, tuile prise ; rejouable : un seul booster du jour
    expect(await claimFreeBooster(MEMBER, "DAILY")).toMatchObject({ toOpen: 1, dailyTaken: true });
    expect((await claimFreeBooster(MEMBER, "DAILY")).toOpen).toBe(1);
    const opened = await openMemberBooster(MEMBER, { setCode: "S1" });
    // compteur de la page Boosters : un ouvert au total, plus rien à ouvrir
    expect(await getBoosterStatus(MEMBER)).toMatchObject({ toOpen: 0, opened: 1 });
    expect(opened.cards).toHaveLength(5);
    expect(opened.toOpen).toBe(0);
    expect((await getBoosterStatus(MEMBER)).dailyTaken).toBe(true);
    await rejectsWith(openMemberBooster(MEMBER, { setCode: "S1" }), "NO_BOOSTER");
    // le booster consommé pointe vers le paquet noté au journal
    const credits = await db.tcgBoosterCredit.findMany({ where: { userId: MEMBER.id } });
    expect(credits).toHaveLength(1);
    expect(credits[0]?.openedAt).not.toBeNull();
    const opening = await db.tcgBoosterOpening.findFirst({ where: { userId: MEMBER.id } });
    expect(credits[0]?.openingId).toBe(opening?.id);
    // collection et historique écrits dans la même transaction
    expect(await db.tcgCardHistory.count({ where: { userId: MEMBER.id } })).toBeGreaterThan(0);
  });

  describe("booster bonus : seulement après un jeu du jour fini (DOUZE, TROIS ou Pose JoJo)", () => {
    // fin de partie du jour publiée par le jeu (événement d'activité `day_completed`)
    const finish = (app: string, createdAt?: Date) =>
      db.activityEvent.create({
        data: { userId: MEMBER.id, app, type: "day_completed", createdAt },
      });

    it("rien joué aujourd'hui : bonus verrouillé (ni partie d'hier, ni autre événement)", async () => {
      await finish("trois", new Date(Date.now() - 2 * 86_400_000));
      await db.activityEvent.create({
        data: { userId: MEMBER.id, app: "trois", type: "word_found" },
      });
      await finish("agents");
      expect(await getBoosterStatus(MEMBER)).toMatchObject({ toOpen: 0, bonusUnlocked: false });
      await rejectsWith(claimFreeBooster(MEMBER, "BONUS"), "BONUS_LOCKED");
      expect((await getBoosterStatus(MEMBER)).toOpen).toBe(0);
    });

    it("partie de la veille finie après minuit : ne compte pas pour le nouveau jour", async () => {
      const yesterday = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(
        new Date(Date.now() - 86_400_000),
      );
      await db.activityEvent.create({
        data: {
          userId: MEMBER.id,
          app: "trois",
          type: "day_completed",
          payload: { date: yesterday },
        },
      });
      expect((await getBoosterStatus(MEMBER)).bonusUnlocked).toBe(false);
      await rejectsWith(claimFreeBooster(MEMBER, "BONUS"), "BONUS_LOCKED");
    });

    it("partie du jour finie (date du jour) : 1 bonus", async () => {
      const today = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(
        new Date(),
      );
      await db.activityEvent.create({
        data: { userId: MEMBER.id, app: "trois", type: "day_completed", payload: { date: today } },
      });
      expect((await getBoosterStatus(MEMBER)).bonusUnlocked).toBe(true);
      expect((await claimFreeBooster(MEMBER, "BONUS")).toOpen).toBe(1);
    });

    it("DOUZE fini : bonus débloqué mais pas donné tout seul ; le clic l'ajoute au stock", async () => {
      await finish("douze");
      expect(await getBoosterStatus(MEMBER)).toMatchObject({
        toOpen: 0,
        bonusUnlocked: true,
        bonusTaken: false,
      });
      expect(await claimFreeBooster(MEMBER, "BONUS")).toMatchObject({
        toOpen: 1,
        bonusTaken: true,
      });
    });

    it("Pose JoJo fini seul : 1 bonus", async () => {
      await finish("pose");
      expect((await claimFreeBooster(MEMBER, "BONUS")).toOpen).toBe(1);
    });

    it("les trois jeux finis : toujours 1 seul bonus ; le lendemain, tuiles à nouveau libres", async () => {
      await finish("trois");
      await finish("douze");
      await finish("pose");
      await claimFreeBooster(MEMBER, "DAILY");
      expect((await claimFreeBooster(MEMBER, "BONUS")).toOpen).toBe(2);
      expect((await claimFreeBooster(MEMBER, "BONUS")).toOpen).toBe(2);
      // le lendemain : « Du jour » à prendre, bonus verrouillé tant qu'aucun jeu n'est fini
      const now = new Date(Date.now() + 86_400_000);
      expect(await getBoosterStatus(MEMBER, { now })).toMatchObject({
        toOpen: 2,
        dailyTaken: false,
        bonusUnlocked: false,
        bonusTaken: false,
      });
      expect((await claimFreeBooster(MEMBER, "DAILY", { now })).toOpen).toBe(3);
    });
  });

  it("une ouverture consomme un seul booster, même avec deux ouvertures simultanées", async () => {
    await fillSet();
    await claimFreeBooster(MEMBER, "DAILY");
    const results = await Promise.allSettled([
      openMemberBooster(MEMBER, { setCode: "S1" }),
      openMemberBooster(MEMBER, { setCode: "S1" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected");
    expect((failed as PromiseRejectedResult).reason).toBeInstanceOf(TcgShopError);
    expect(await db.tcgBoosterOpening.count({ where: { userId: MEMBER.id } })).toBe(1);
  });

  it("ouvertures rapides (à la suite sans recharger, puis doubles clics) : chaque paquet est celui tiré d'avance, la carte 1 ne se répète pas plus que le hasard", async () => {
    // set au format S1 des réglages du 13/12 (ajout 6 du 19/12 : carte 1 répétée 3 fois sur 8 en prod)
    const s1: [CardRarityId, number][] = [
      ["common", 23],
      ["uncommon", 10],
      ["rare", 10],
      ["epic", 7],
      ["legendary", 5],
      ["sr", 3],
      ["ssr", 2],
    ];
    for (const [rarity, n] of s1) await addCards(rarity, n);
    const N = 120;
    await db.tcgBoosterCredit.createMany({
      data: Array.from({ length: N }, (_, i) => ({
        userId: MEMBER.id,
        kind: "PURCHASE" as const,
        period: `test-${i}`,
      })),
    });
    const ids = (cards: { id: string }[]) => cards.map((c) => c.id);
    // la page /boosters a tiré le prochain paquet (peek) ; le membre enchaîne les ouvertures
    let announced = ids((await peekMemberBooster(MEMBER, { setCode: "S1" })).cards);
    for (let i = 0; i < N / 2; i++) {
      const opened = await openMemberBooster(MEMBER, { setCode: "S1" });
      expect(ids(opened.cards)).toEqual(announced);
      announced = ids(opened.next);
    }
    // double clic : deux ouvertures en même temps, chacune son booster et son paquet
    for (let i = 0; i < N / 4; i++) {
      const [a, b] = await Promise.all([
        openMemberBooster(MEMBER, { setCode: "S1" }),
        openMemberBooster(MEMBER, { setCode: "S1" }),
      ]);
      expect(ids(b.cards)).not.toEqual(ids(a.cards));
    }
    const journal = await db.tcgBoosterOpening.findMany({
      where: { userId: MEMBER.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { cardIds: true },
    });
    expect(journal).toHaveLength(N);
    const repeats = [0, 0, 0, 0, 0];
    journal.forEach((o, k) => {
      const before = journal[k - 1]?.cardIds;
      if (!before) return;
      expect(o.cardIds).not.toEqual(before);
      o.cardIds.forEach((id, i) => {
        if (before[i] === id) repeats[i] = (repeats[i] ?? 0) + 1;
      });
    });
    // hasard : ≈ 2,4 % pour les cartes 1 à 3, ≈ 3 répétitions sur 119 paires ; le taux vu en prod
    // (3 sur 8) en donnerait ≈ 45
    for (const r of repeats.slice(0, 3)) expect(r).toBeLessThan(15);
  }, 120_000);

  it("achat : 10 000 débités, 2 par semaine au plus, le 3e refusé ; la semaine suivante, de nouveau", async () => {
    await setBalance(25_000);
    const now = new Date("2026-12-17T12:00:00Z");
    const a = await buyBooster(MEMBER, { now });
    expect(a.balance).toBe(15_000);
    const b = await buyBooster(MEMBER, { now });
    expect(b.balance).toBe(5_000);
    expect(b.status).toMatchObject({ purchasesThisWeek: 2, toOpen: 2 });
    await rejectsWith(buyBooster(MEMBER, { now }), "WEEKLY_LIMIT");
    expect(await getBalance(MEMBER.id)).toBe(5_000);
    // semaine suivante : la limite repart, mais le solde ne suffit plus
    const nextWeek = new Date("2026-12-22T12:00:00Z");
    await rejectsWith(buyBooster(MEMBER, { now: nextWeek }), "INSUFFICIENT_FUNDS");
    await setBalance(10_000);
    expect((await buyBooster(MEMBER, { now: nextWeek })).status.purchasesThisWeek).toBe(1);
    const tx = await db.transaction.findMany({ where: { userId: MEMBER.id, amount: -10_000 } });
    expect(tx).toHaveLength(3);
  });

  it("achat : 3 achats simultanés, 2 passent, 2 débits seulement", async () => {
    await setBalance(50_000);
    const results = await Promise.allSettled([
      buyBooster(MEMBER),
      buyBooster(MEMBER),
      buyBooster(MEMBER),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((failed.reason as TcgShopError).code).toBe("WEEKLY_LIMIT");
    expect(await getBalance(MEMBER.id)).toBe(30_000);
    expect(await db.tcgBoosterCredit.count({ where: { kind: "PURCHASE" } })).toBe(2);
  });

  it("achat : solde insuffisant, rien débité ni ajouté", async () => {
    await setBalance(9_999);
    await rejectsWith(buyBooster(MEMBER), "INSUFFICIENT_FUNDS");
    expect(await getBalance(MEMBER.id)).toBe(9_999);
    expect(await db.tcgBoosterCredit.count({ where: { kind: "PURCHASE" } })).toBe(0);
  });

  it("garantie SR : une SSR ne la remet pas à zéro, une SR oui", async () => {
    await fillSet();
    // 19 paquets sans SR, dont un avec une SSR
    await pastOpenings(Array.from({ length: 19 }, (_, i) => ({ hasSsr: i === 10 })));
    expect((await memberBoosterPity(MEMBER, { setCode: "S1" })).untilSr).toBe(1);
    // règle admin (SR ou mieux) : la SSR (11e paquet) l'avait remise à zéro, 8 paquets depuis
    expect((await boosterPity(MEMBER_AS_ADMIN, { setCode: "S1" })).untilSr).toBe(12);
    const peek = await peekMemberBooster(MEMBER, { setCode: "S1" }, { rnd: () => 0 });
    expect(peek.cards[4]?.rarity).toBe("sr");
    await claimFreeBooster(MEMBER, "DAILY");
    const opened = await openMemberBooster(MEMBER, { setCode: "S1" });
    expect(opened.cards[4]?.rarity).toBe("sr");
    const last = await db.tcgBoosterOpening.findFirst({
      where: { userId: MEMBER.id },
      orderBy: { createdAt: "desc" },
    });
    expect(last).toMatchObject({ hasSr: true, hasSsr: false, hasSrPlus: true });
    expect((await memberBoosterPity(MEMBER, { setCode: "S1" })).untilSr).toBe(20);
  });

  it("garantie SSR au 40e paquet sans SSR", async () => {
    await fillSet();
    await pastOpenings(Array.from({ length: 39 }, (_, i) => ({ hasSr: i === 38 })));
    expect(await memberBoosterPity(MEMBER, { setCode: "S1" })).toEqual({
      untilSr: 20,
      untilSsr: 1,
    });
    const peek = await peekMemberBooster(MEMBER, { setCode: "S1" }, { rnd: () => 0 });
    expect(peek.cards[4]?.rarity).toBe("ssr");
  });

  it("carte en full art seule tirée par un membre : reçue en full art", async () => {
    await addCards("common", 1);
    const [fullArtCard] = await addCards("sr", 1, fullArtOnly);
    await pastOpenings(Array.from({ length: 19 }, () => ({})));
    await claimFreeBooster(MEMBER, "DAILY");
    const opened = await openMemberBooster(MEMBER, { setCode: "S1" }, { rnd: () => 0 });
    expect(opened.cards[4]).toMatchObject({ id: fullArtCard, layout: "fullart" });
    const owned = await db.tcgOwnedCard.findMany({
      where: { userId: MEMBER.id, cardId: fullArtCard },
    });
    expect(owned.map((o) => o.version)).toEqual(["fullart"]);
  });

  it("l'ouverture admin garde ses règles et reste réservée aux admins", async () => {
    await fillSet();
    await expect(openBooster(MEMBER, { setCode: "S1" })).rejects.toThrow("Réservé aux admins.");
    const opened = await openBooster(ADMIN, { setCode: "S1" });
    expect(opened.cards).toHaveLength(5);
    // aucun booster de l'inventaire consommé ni créé
    expect(await db.tcgBoosterCredit.count()).toBe(0);
  });

  it("achat d'une carte manquante : prix de sa rareté, refus si déjà eue ou full art seule", async () => {
    const [rare] = await addCards("rare", 1);
    const [fa] = await addCards("sr", 1, fullArtOnly);
    await setBalance(CARD_PRICES.rare + 500);
    const bought = await buyMissingCard(MEMBER, { cardId: rare ?? "" });
    expect(bought).toMatchObject({ price: CARD_PRICES.rare, balance: 500, version: "normal" });
    const owned = await db.tcgOwnedCard.findMany({ where: { userId: MEMBER.id } });
    expect(owned).toMatchObject([{ cardId: rare, version: "normal", count: 1 }]);
    expect(await db.tcgCardHistory.count({ where: { userId: MEMBER.id, cardId: rare } })).toBe(1);
    await rejectsWith(buyMissingCard(MEMBER, { cardId: rare ?? "" }), "ALREADY_OWNED");
    await rejectsWith(buyMissingCard(MEMBER, { cardId: fa ?? "" }), "NOT_FOR_SALE");
    expect(await getBalance(MEMBER.id)).toBe(500);
  });

  it("achat d'une carte manquante : solde insuffisant, ou set non publié", async () => {
    const [epic] = await addCards("epic", 1);
    await setBalance(1_000);
    await rejectsWith(buyMissingCard(MEMBER, { cardId: epic ?? "" }), "INSUFFICIENT_FUNDS");
    expect(await db.tcgOwnedCard.count()).toBe(0);
    await setSetPublished(ADMIN, { setCode: "S1", published: false });
    await rejectsWith(buyMissingCard(MEMBER, { cardId: epic ?? "" }), "NOT_FOR_SALE");
  });

  it("offres du Potodex : cartes sans leur normale, au prix de leur rareté, sets visibles", async () => {
    const [rare = "", epic = ""] = [...(await addCards("rare", 1)), ...(await addCards("epic", 1))];
    await addCards("sr", 1, fullArtOnly);
    await setBalance(CARD_PRICES.rare);
    expect(
      (await listCardOffers(MEMBER, { setCode: "S1" })).map((o) => [o.cardId, o.price]),
    ).toEqual([
      [rare, CARD_PRICES.rare],
      [epic, CARD_PRICES.epic],
    ]);
    await buyMissingCard(MEMBER, { cardId: rare });
    expect((await listCardOffers(MEMBER, { setCode: "S1" })).map((o) => o.cardId)).toEqual([epic]);
    expect(await listCardOffers(MEMBER, { setCode: "S9" })).toEqual([]);
    await setSetPublished(ADMIN, { setCode: "S1", published: false });
    expect(await listCardOffers(MEMBER, { setCode: "S1" })).toEqual([]);
    expect(await listCardOffers(ADMIN, { setCode: "S1" })).toHaveLength(2);
  });

  it("favorites : carte possédée seulement, 3 au plus, en tête du petit Potodex", async () => {
    const ids = await addCards("common", 5);
    const [a = "", b = "", c = "", d = "", e = ""] = ids;
    await expect(toggleFavoriteCard(MEMBER, { cardId: a })).rejects.toThrow("possèdes");
    await db.tcgOwnedCard.createMany({
      data: ids.map((cardId) => ({
        userId: MEMBER.id,
        cardId,
        version: "normal" as const,
        count: 1,
      })),
    });
    for (const id of [a, b, c]) {
      expect(await toggleFavoriteCard(MEMBER, { cardId: id })).toEqual({ favorite: true });
    }
    await expect(toggleFavoriteCard(MEMBER, { cardId: d })).rejects.toThrow("3 favorites au plus");
    expect(await toggleFavoriteCard(MEMBER, { cardId: b })).toEqual({ favorite: false });
    expect(await toggleFavoriteCard(MEMBER, { cardId: e })).toEqual({ favorite: true });
    const mini = await getMiniPotodex(MEMBER, 4);
    expect(mini).toHaveLength(4);
    expect(mini.slice(0, 3).map((m) => [m.id, m.favorite])).toEqual([
      [a, true],
      [c, true],
      [e, true],
    ]);
    expect(mini[3]?.favorite).toBe(false);
  });

  it("désenchantement : doublons seulement, jamais sous 1 exemplaire, full art ×4", async () => {
    const [legendary] = await addCards("legendary", 1);
    const cardId = legendary ?? "";
    await db.tcgOwnedCard.createMany({
      data: [
        { userId: MEMBER.id, cardId, version: "normal", count: 2 },
        { userId: MEMBER.id, cardId, version: "fullart", count: 1 },
      ],
    });
    await rejectsWith(disenchantCard(MEMBER, { cardId, version: "fullart" }), "NO_DUPLICATE");
    const done = await disenchantCard(MEMBER, { cardId, version: "normal" });
    expect(done).toMatchObject({ count: 1, gained: 560, balance: 560 });
    await rejectsWith(disenchantCard(MEMBER, { cardId, version: "normal" }), "NO_DUPLICATE");
    expect(disenchantValue("legendary", "fullart")).toBe(2240);
    expect(disenchantValue("ssr", "normal")).toBe(3750);
    await db.tcgOwnedCard.update({
      where: { userId_cardId_version: { userId: MEMBER.id, cardId, version: "fullart" } },
      data: { count: 3 },
    });
    // deux désenchantements de suite : deux opérations distinctes
    await disenchantCard(MEMBER, { cardId, version: "fullart" });
    const last = await disenchantCard(MEMBER, { cardId, version: "fullart" });
    expect(last).toMatchObject({ count: 1, gained: 2240, balance: 560 + 4480 });
  });
});
