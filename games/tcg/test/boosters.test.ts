import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import {
  boosterPity,
  CHANCE_RATES,
  type CardRarityId,
  createCard,
  drawBooster,
  ensureSet,
  forcedChance,
  ALL_CARDS_CODE,
  getAllCardsPotodex,
  getCompletePotodex,
  getPotodex,
  openBooster,
  peekBooster,
  resetCollection,
  simulateChance,
  SR_PITY,
  SSR_PITY,
  TEST_PACK_RARITIES,
} from "../src/index";

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };

const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;

/** Suite de tirages fixée à l'avance (puis 0), pour des paquets prévisibles. */
const sequence =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;

let setId = "";

async function addCards(rarity: CardRarityId, count: number) {
  for (let i = 0; i < count; i++) {
    await createCard(ADMIN, { ...BASE, name: `${rarity} ${i + 1}`, rarity, setId });
  }
}

beforeEach(async () => {
  await truncateTestDb();
  setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
});

describe("drawBooster", () => {
  const pool = [
    { id: "c", rarity: "common" },
    { id: "u", rarity: "uncommon" },
    { id: "r", rarity: "rare" },
    { id: "s", rarity: "ssr" },
  ] as const;

  it("donne 5 cartes : 3 de base, 1 peu commune ou mieux, 1 rare ou mieux", () => {
    // 0 : la première rareté de chaque emplacement (commune, peu commune, rare).
    const cards = drawBooster([...pool], {}, sequence());
    expect(cards.map((c) => c.id)).toEqual(["c", "c", "c", "u", "r"]);
  });

  it("garantie SSR : la carte chance devient une SSR", () => {
    const cards = drawBooster([...pool], { forced: "ssr" }, sequence());
    expect(cards[4]?.id).toBe("s");
  });

  it("garantie SR ou mieux : la carte chance est une SR ou une SSR, selon leurs poids", () => {
    const withSr = [...pool, { id: "sr", rarity: "sr" } as const];
    // 0 : la première des deux (SR) ; 0.9999 : la seconde (SSR)
    expect(drawBooster(withSr, { forced: "sr" }, sequence())[4]?.id).toBe("sr");
    const rolls = [0, 0, 0, 0, 0, 0, 0, 0, 0.9999, 0];
    expect(drawBooster(withSr, { forced: "sr" }, sequence(...rolls))[4]?.id).toBe("s");
  });

  it("rareté absente du set : celle juste en dessous", () => {
    // 0.99 sur la carte chance : SSR... qui existe ; sans SSR ni SR ni légendaire, on descend.
    const noTop = pool.filter((c) => c.rarity !== "ssr");
    const rolls = [0, 0, 0, 0, 0, 0, 0, 0, 0.999, 0];
    expect(drawBooster([...noTop], {}, sequence(...rolls))[4]?.id).toBe("r");
  });

  it("refuse un set vide", () => {
    expect(() => drawBooster([])).toThrow("Ce set n'a aucune carte à tirer.");
  });
});

describe("garanties", () => {
  it(`SR ou mieux au ${SR_PITY}e paquet sans SR ni SSR, SSR au ${SSR_PITY}e sans SSR, la SSR d'abord`, () => {
    expect(forcedChance(SR_PITY - 2, SR_PITY - 2)).toBeNull();
    expect(forcedChance(SR_PITY - 1, SR_PITY - 1)).toBe("sr");
    if (SSR_PITY !== null) {
      expect(forcedChance(0, SSR_PITY - 2)).toBeNull();
      expect(forcedChance(0, SSR_PITY - 1)).toBe("ssr");
      expect(forcedChance(SR_PITY - 1, SSR_PITY - 1)).toBe("ssr");
    }
  });

  it("n'avantagent pas : taux moyens réels = taux annoncés (1 million de paquets, ±0,1 point)", () => {
    const rates = simulateChance(1_000_000, undefined, 2026);
    for (const [rarity, announced] of Object.entries(CHANCE_RATES)) {
      expect(Math.abs(rates[rarity as keyof typeof rates] - announced), rarity).toBeLessThan(0.1);
    }
  });
});

describe("openBooster", () => {
  it("réservé aux admins", async () => {
    await addCards("common", 1);
    await expect(openBooster(MEMBER, { setCode: "S1" })).rejects.toThrow("Réservé aux admins.");
  });

  it("ajoute les cartes à la collection et note le paquet", async () => {
    await addCards("common", 1);
    await addCards("rare", 1);
    const { cards } = await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    // Pas de peu commune dans le set : la 4e carte descend à commune.
    expect(cards.map((c) => c.rarity)).toEqual(["common", "common", "common", "common", "rare"]);
    const owned = await db.tcgOwnedCard.findMany({ orderBy: { count: "desc" } });
    expect(owned.map((o) => o.count)).toEqual([4, 1]);
    expect(await db.tcgBoosterOpening.count()).toBe(1);
  });

  /**
   * Date du prochain paquet créé par `opened` : une heure dans le passé, puis une seconde de plus
   * à chaque paquet. Les garanties comptent les paquets « après » la dernière SR (`createdAt`
   * strictement plus grand) ; laissée à `now()`, deux insertions à la suite peuvent tomber dans la
   * même milliseconde et le paquet suivant la SR ne serait pas compté (test instable).
   */
  let clock = 0;
  beforeEach(() => {
    clock = Date.now() - 3_600_000;
  });

  /** Paquets déjà ouverts dans le set S1, avec ou sans SR / SSR, chacun à une date distincte. */
  async function opened(count: number, marks: { hasSsr?: boolean; hasSrPlus?: boolean } = {}) {
    const set = await db.tcgSet.findUniqueOrThrow({ where: { code: "S1" } });
    for (let i = 0; i < count; i++) {
      clock += 1_000;
      await db.tcgBoosterOpening.create({
        data: {
          userId: ADMIN.id,
          setId: set.id,
          cardIds: [],
          hasSsr: marks.hasSsr ?? false,
          hasSrPlus: marks.hasSrPlus ?? false,
          createdAt: new Date(clock),
        },
      });
    }
  }

  it(`garantit une SR ou mieux au plus tard au ${SR_PITY}e paquet, et note le paquet`, async () => {
    await addCards("rare", 1);
    await addCards("sr", 1);
    await opened(SR_PITY - 1);
    expect(await boosterPity(ADMIN, { setCode: "S1" })).toMatchObject({ untilSr: 1 });
    const { cards } = await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    expect(cards[4]?.rarity).toBe("sr");
    const last = await db.tcgBoosterOpening.findFirst({ orderBy: { createdAt: "desc" } });
    expect(last).toMatchObject({ hasSrPlus: true, hasSsr: false });
    // compteur remis à zéro : le paquet suivant n'est plus garanti
    expect(await boosterPity(ADMIN, { setCode: "S1" })).toMatchObject({ untilSr: SR_PITY });
    const next = await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    expect(next.cards[4]?.rarity).toBe("rare");
  });

  it("une SR remet la garantie SR à zéro, pas celle de la SSR", async () => {
    await addCards("rare", 1);
    await opened(5);
    await opened(1, { hasSrPlus: true });
    await opened(3);
    const pity = await boosterPity(ADMIN, { setCode: "S1" });
    expect(pity.untilSr).toBe(SR_PITY - 3);
    if (SSR_PITY !== null) expect(pity.untilSsr).toBe(SSR_PITY - 9);
  });

  it(
    "garantit une SSR au plus tard au paquet prévu, même quand la SR est garantie aussi",
    { timeout: 30_000 },
    async () => {
      if (SSR_PITY === null) return;
      await addCards("rare", 1);
      await addCards("sr", 1);
      await addCards("ssr", 1);
      // assez de paquets sans SSR ; les SR+ à part, la garantie SR tombe en même temps
      await opened(SSR_PITY - SR_PITY, { hasSrPlus: true });
      await opened(SR_PITY - 1);
      expect(await boosterPity(ADMIN, { setCode: "S1" })).toEqual({ untilSr: 1, untilSsr: 1 });
      const { cards } = await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
      expect(cards[4]?.rarity).toBe("ssr");
      expect(await boosterPity(ADMIN, { setCode: "S1" })).toEqual({
        untilSr: SR_PITY,
        untilSsr: SSR_PITY,
      });
    },
  );
});

describe("paquet tiré d'avance", () => {
  /** Ids des cartes d'un paquet, dans l'ordre, avec leur version. */
  const ids = (cards: { id: string; layout: string }[]) => cards.map((c) => `${c.id}:${c.layout}`);

  it("même tirage qu'à l'ouverture directe : même fonction, mêmes chances", async () => {
    await addCards("common", 3);
    await addCards("uncommon", 2);
    await addCards("rare", 2);
    const values = [0.9, 0.1, 0.5, 0.3, 0.7, 0.2, 0.95, 0.4, 0.6, 0.05, 0.8, 0.35, 0.15];
    const { cards } = await peekBooster(ADMIN, { setCode: "S1" }, { rnd: sequence(...values) });
    const pool = await db.tcgCard.findMany({
      where: { setId, deletedAt: null },
      select: { id: true, rarity: true },
      orderBy: { id: "asc" },
    });
    const direct = drawBooster(pool as never, {}, sequence(...values));
    expect(cards.map((c) => c.id)).toEqual(direct.map((c) => c.id));
  });

  it("stable : recharger la page ne change pas le prochain paquet, l'ouverture donne celui-là", async () => {
    await addCards("common", 5);
    await addCards("uncommon", 5);
    await addCards("rare", 5);
    const first = await peekBooster(ADMIN, { setCode: "S1" });
    for (let i = 0; i < 3; i++) {
      expect(ids((await peekBooster(ADMIN, { setCode: "S1" })).cards)).toEqual(ids(first.cards));
    }
    const opened = await openBooster(ADMIN, { setCode: "S1" });
    expect(ids(opened.cards)).toEqual(ids(first.cards));
    // le suivant est déjà tiré, et c'est lui que la page montre ensuite
    expect(ids((await peekBooster(ADMIN, { setCode: "S1" })).cards)).toEqual(ids(opened.next));
    expect(await db.tcgPendingBooster.count()).toBe(1);
  });

  it("consommé une seule fois : deux ouvertures donnent deux paquets, le 2e est le suivant annoncé", async () => {
    await addCards("common", 5);
    await addCards("rare", 5);
    const peeked = await peekBooster(ADMIN, { setCode: "S1" });
    const [a, b] = await Promise.all([
      openBooster(ADMIN, { setCode: "S1" }),
      openBooster(ADMIN, { setCode: "S1" }),
    ]);
    if (!a || !b) throw new Error("ouvertures manquantes");
    // une seule des deux reçoit le paquet annoncé ; l'autre reçoit le suivant, tiré par la 1re
    const [firstOpen, secondOpen] =
      ids(a.cards).join() === ids(peeked.cards).join() ? [a, b] : [b, a];
    expect(ids(firstOpen.cards)).toEqual(ids(peeked.cards));
    expect(ids(secondOpen.cards)).toEqual(ids(firstOpen.next));
    expect(await db.tcgBoosterOpening.count()).toBe(2);
    const owned = await db.tcgOwnedCard.aggregate({ _sum: { count: true } });
    expect(owned._sum.count).toBe(10);
  });

  it.each([
    ["paquet normal", false],
    ["paquet de test de l'admin", true],
  ])(
    "%s : l'ouverture remplace le paquet prévu par un nouveau tirage, jamais servi deux fois",
    async (_, test) => {
      for (const rarity of TEST_PACK_RARITIES) await addCards(rarity, 2);
      // tirage prévu : la 1re carte de chaque rareté ; le suivant : la 2e (aucune carte en commun)
      const peeked = await peekBooster(ADMIN, { setCode: "S1" }, { test, rnd: () => 0 });
      const before = await db.tcgPendingBooster.findFirstOrThrow({ where: { isTest: test } });
      const opened = await openBooster(ADMIN, { setCode: "S1" }, { test, rnd: () => 0.99 });
      expect(ids(opened.cards)).toEqual(ids(peeked.cards));
      const nextIds = opened.next.map((c) => c.id);
      for (const c of opened.cards) expect(nextIds).not.toContain(c.id);
      // la ligne du paquet prévu porte le nouveau tirage, plus l'ancien
      const after = await db.tcgPendingBooster.findFirstOrThrow({ where: { isTest: test } });
      expect((after.cards as { id: string }[]).map((c) => c.id)).toEqual(nextIds);
      expect(after.createdAt.getTime()).toBeGreaterThanOrEqual(before.createdAt.getTime());
      expect(await db.tcgPendingBooster.count()).toBe(1);
      // l'ouverture suivante sert ce nouveau tirage
      const second = await openBooster(ADMIN, { setCode: "S1" }, { test });
      expect(ids(second.cards)).toEqual(ids(opened.next));
    },
  );

  it("tiré à nouveau si une de ses cartes est supprimée ou si le set change", async () => {
    await addCards("common", 1);
    await addCards("rare", 1);
    const before = await peekBooster(ADMIN, { setCode: "S1" });
    const gone = before.cards[0]?.id ?? "";
    await db.tcgCard.update({ where: { id: gone }, data: { deletedAt: new Date() } });
    await addCards("common", 1);
    const after = await peekBooster(ADMIN, { setCode: "S1" });
    expect(after.cards.map((c) => c.id)).not.toContain(gone);
    const opened = await openBooster(ADMIN, { setCode: "S1" });
    expect(ids(opened.cards)).toEqual(ids(after.cards));
  });

  it("suit les garanties : tiré à nouveau quand elles changent, garanti au bon paquet", async () => {
    await addCards("rare", 1);
    await addCards("sr", 1);
    const set = await db.tcgSet.findUniqueOrThrow({ where: { code: "S1" } });
    await peekBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    // paquets ouverts sans SR depuis (hors de ce tirage) : la garantie tombe au prochain
    await db.tcgBoosterOpening.createMany({
      data: Array.from({ length: SR_PITY - 1 }, () => ({
        userId: ADMIN.id,
        setId: set.id,
        cardIds: [],
        hasSsr: false,
        hasSrPlus: false,
      })),
    });
    const { cards } = await peekBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    expect(cards[4]?.rarity).toBe("sr");
  });

  it("paquets de test et paquets normaux tirés à part ; la remise à zéro les efface", async () => {
    for (const rarity of TEST_PACK_RARITIES) await addCards(rarity, 1);
    await addCards("common", 1);
    const test = await peekBooster(ADMIN, { setCode: "S1" }, { test: true });
    expect(test.cards.map((c) => c.rarity)).toEqual([...TEST_PACK_RARITIES]);
    await peekBooster(ADMIN, { setCode: "S1" });
    expect(await db.tcgPendingBooster.count()).toBe(2);
    await resetCollection(ADMIN);
    expect(await db.tcgPendingBooster.count()).toBe(0);
  });

  it("réservé aux admins", async () => {
    await addCards("common", 1);
    await expect(peekBooster(MEMBER, { setCode: "S1" })).rejects.toThrow("Réservé aux admins.");
  });
});

describe("paquets de test de l'admin", () => {
  it("une carte de chaque rareté haute, notés comme tests, sans toucher aux garanties", async () => {
    for (const rarity of TEST_PACK_RARITIES) await addCards(rarity, 1);
    await addCards("common", 1);
    const set = await db.tcgSet.findUniqueOrThrow({ where: { code: "S1" } });
    // 3 paquets normaux sans SR ni SSR déjà ouverts
    await db.tcgBoosterOpening.createMany({
      data: Array.from({ length: 3 }, () => ({
        userId: ADMIN.id,
        setId: set.id,
        cardIds: [],
        hasSsr: false,
        hasSrPlus: false,
      })),
    });
    const before = await boosterPity(ADMIN, { setCode: "S1" });
    for (let i = 0; i < 3; i++) {
      const { cards } = await openBooster(ADMIN, { setCode: "S1" }, { test: true });
      expect(cards.map((c) => c.rarity)).toEqual([...TEST_PACK_RARITIES]);
    }
    const tests = await db.tcgBoosterOpening.findMany({ where: { isTest: true } });
    expect(tests).toHaveLength(3);
    expect(tests.every((t) => t.hasSsr && t.hasSrPlus)).toBe(true);
    // les SR et SSR des paquets de test ne remettent pas les garanties à zéro
    expect(await boosterPity(ADMIN, { setCode: "S1" })).toEqual(before);
    expect(before.untilSr).toBe(SR_PITY - 3);
  });
});

describe("paquet de test : toutes les cartes", () => {
  it("pioche dans tout le jeu (réserve, autres sets, sans image, doublons), jamais la corbeille ; le paquet des joueurs reste au set", async () => {
    await addCards("common", 3);
    const other = (await ensureSet(ADMIN, { code: "S2", name: "Autre set" })).id;
    const card = async (name: string, data: { setId?: string } = {}) =>
      (await createCard(ADMIN, { ...BASE, name, rarity: "ssr", ...data })).id;
    const reserve = await card("Réserve sans image");
    const elsewhere = await card("Autre set", { setId: other });
    const duplicate = await card("Doublon");
    await db.tcgCard.update({
      where: { id: duplicate },
      data: { adminNote: "Doublon — gardée : Réserve" },
    });
    const trashed = await card("Corbeille");
    await db.tcgCard.update({ where: { id: trashed }, data: { deletedAt: new Date() } });
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const { cards } = await openBooster(ADMIN, { setCode: "S1" }, { test: true });
      const ids = cards.map((c) => c.id);
      expect(ids).not.toContain(trashed);
      ids.forEach((id) => seen.add(id));
    }
    expect([...seen]).toEqual(expect.arrayContaining([reserve, elsewhere, duplicate]));
    for (let i = 0; i < 20; i++) {
      const { cards } = await openBooster(ADMIN, { setCode: "S1" });
      expect(cards.every((c) => ![reserve, elsewhere, duplicate].includes(c.id))).toBe(true);
    }
    // 80 ouvertures en base : près de 5 s sur un poste chargé, d'où un délai plus large
  }, 20_000);

  it("marche avec un set vide : le paquet de test pioche hors du set", async () => {
    const reserve = (await createCard(ADMIN, { ...BASE, name: "Réserve", rarity: "rare" })).id;
    const { cards } = await openBooster(ADMIN, { setCode: "S1" }, { test: true });
    expect(cards.map((c) => c.id)).toEqual(Array(5).fill(reserve));
    await expect(openBooster(ADMIN, { setCode: "S1" })).rejects.toThrow();
  });
});

describe("Potodex", () => {
  it("ne montre que le numéro des cartes pas encore trouvées", async () => {
    await addCards("common", 1);
    await addCards("legendary", 1);
    await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    const dex = await getPotodex(ADMIN, { setCode: "S1" });
    expect(dex).toMatchObject({ found: 1, total: 2, boosters: 1 });
    expect(dex.entries[0]).toMatchObject({ number: 1, found: true, count: 5 });
    expect(dex.entries[1]).toEqual({ number: 2, version: "normal", altArt: false, found: false });
  });

  it("remise à zéro : collection et paquets vidés", async () => {
    await addCards("common", 1);
    await openBooster(ADMIN, { setCode: "S1" });
    await resetCollection(ADMIN);
    expect(await getPotodex(ADMIN, { setCode: "S1" })).toMatchObject({ found: 0, boosters: 0 });
  });

  it("aperçu admin « tout débloqué » : tout trouvé, sans lire ni écrire la vraie collection", async () => {
    await addCards("common", 1);
    await addCards("legendary", 1);
    await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    const owned = await db.tcgOwnedCard.findMany({ orderBy: { cardId: "asc" } });
    const dex = await getCompletePotodex(ADMIN, { setCode: "S1" });
    expect(dex).toMatchObject({ found: 2, total: 2, size: 2, boosters: 0 });
    expect(dex.entries.every((e) => e.found && e.count === 1)).toBe(true);
    // rien d'écrit : collection et paquets ouverts inchangés
    expect(await db.tcgOwnedCard.findMany({ orderBy: { cardId: "asc" } })).toEqual(owned);
    expect(await db.tcgBoosterOpening.count()).toBe(1);
    expect(await getPotodex(ADMIN, { setCode: "S1" })).toMatchObject({ found: 1, boosters: 1 });
  });

  it("aperçu « toutes les cartes » : tous sets et réserve, sans corbeille ni doublon", async () => {
    await addCards("common", 2);
    await addCards("rare", 1);
    // réserve : sans set ni numéro
    await createCard(ADMIN, { ...BASE, name: "réserve", rarity: "uncommon" });
    const binned = await createCard(ADMIN, { ...BASE, name: "corbeille", rarity: "common", setId });
    const duplicate = await createCard(ADMIN, { ...BASE, name: "doublon", rarity: "common" });
    await db.tcgCard.update({ where: { id: binned.id }, data: { deletedAt: new Date() } });
    await db.tcgCard.update({
      where: { id: duplicate.id },
      data: { adminNote: "Doublon — gardée : x" },
    });
    await openBooster(ADMIN, { setCode: "S1" }, { rnd: sequence() });
    const owned = await db.tcgOwnedCard.findMany({ orderBy: { cardId: "asc" } });

    const dex = await getAllCardsPotodex(ADMIN);
    const names = dex.entries.map((e) => (e.found ? e.card.name : ""));
    expect(dex.set.code).toBe(ALL_CARDS_CODE);
    expect(dex.size).toBe(4);
    expect(names).not.toContain("corbeille");
    expect(names).not.toContain("doublon");
    expect(dex.entries.every((e) => e.found && e.count === 1)).toBe(true);
    expect(dex).toMatchObject({ found: dex.total, boosters: 0 });
    // la réserve (sans set) vient après les cartes du set
    expect(names.at(-1)).toBe("réserve");
    expect(dex.entries.at(-1)?.number).toBe(4);
    // rien d'écrit : collection inchangée
    expect(await db.tcgOwnedCard.findMany({ orderBy: { cardId: "asc" } })).toEqual(owned);
    await expect(getAllCardsPotodex(MEMBER)).rejects.toThrow("Réservé aux admins.");
  });

  it("aperçu « tout débloqué » refusé à un membre non admin", async () => {
    await addCards("common", 1);
    await expect(getCompletePotodex(MEMBER, { setCode: "S1" })).rejects.toThrow(
      "Réservé aux admins.",
    );
  });
});
