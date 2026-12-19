import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import {
  type CardRarityId,
  createCard,
  ensureSet,
  openBooster,
  recordCardGains,
  statsFor,
} from "../src/index";

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;
/** Date de départ des tests : tout compte. */
const EPOCH = new Date(0);
const RARITIES: CardRarityId[] = ["common", "uncommon", "rare", "epic", "legendary", "sr", "ssr"];

let setId = "";

beforeEach(async () => {
  await truncateTestDb();
  setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
  for (const rarity of RARITIES) {
    for (let i = 0; i < 2; i++) {
      await createCard(ADMIN, { ...BASE, name: `${rarity} ${i + 1}`, rarity, setId });
    }
  }
});

const history = () =>
  db.tcgCardHistory.findMany({
    orderBy: [{ userId: "asc" }, { cardId: "asc" }, { version: "asc" }],
  });

describe("card_history (cartes obtenues un jour)", () => {
  it("chaque ouverture de booster l'écrit dans la même transaction, comme owned_cards", async () => {
    await openBooster(ADMIN, { setCode: "S1" }, { test: false, rnd: () => 0 });
    await openBooster(ADMIN, { setCode: "S1" }, { test: false, rnd: () => 0 });
    const owned = await db.tcgOwnedCard.findMany({ orderBy: { cardId: "asc" } });
    const rows = await history();
    expect(rows.map((r) => [r.cardId, r.version, r.totalObtained])).toEqual(
      owned.map((o) => [o.cardId, o.version, o.count]),
    );
    expect(rows.reduce((n, r) => n + r.totalObtained, 0)).toBe(10);
  });

  it("une ouverture qui échoue n'écrit rien dans l'historique", async () => {
    await expect(
      openBooster(ADMIN, { setCode: "INCONNU" }, { test: false, rnd: () => 0 }),
    ).rejects.toThrow();
    expect(await history()).toEqual([]);
  });

  it("garde la première date et additionne les gains", async () => {
    const card = await db.tcgCard.findFirstOrThrow({ where: { rarity: "rare" } });
    await recordCardGains({ userId: "u1", gains: [{ cardId: card.id, version: "normal", n: 2 }] });
    const [first] = await history();
    await recordCardGains({ userId: "u1", gains: [{ cardId: card.id, version: "normal", n: 3 }] });
    const [again] = await history();
    expect(again?.totalObtained).toBe(5);
    expect(again?.firstAt).toEqual(first?.firstAt);
  });

  it("obtenir puis désenchanter (owned_cards baisse) : les statistiques ne baissent pas", async () => {
    await openBooster(ADMIN, { setCode: "S1" }, { test: false, rnd: () => 0 });
    const before = await statsFor(ADMIN.id, { since: EPOCH });
    expect(before.totalObtained).toBe(5);
    expect(before.boosters.opened).toBe(1);
    // désenchantement simulé : la collection perd ses exemplaires, l'historique ne bouge pas
    await db.tcgOwnedCard.updateMany({ data: { count: { decrement: 1 } } });
    const after = await statsFor(ADMIN.id, { since: EPOCH });
    expect(after).toEqual(before);
  });

  it("paquets de test : cartes d'essai hors historique et hors compteurs de boosters", async () => {
    await openBooster(ADMIN, { setCode: "S1" }, { test: true, rnd: () => 0 });
    const stats = await statsFor(ADMIN.id, { since: EPOCH });
    expect(stats.totalObtained).toBe(0);
    expect(stats.boosters.opened).toBe(0);
    expect(stats.boosters.doubleSrPlus).toBe(false);
  });

  it("raretés, part du set et Potodex comptent les cartes obtenues un jour", async () => {
    const cards = await db.tcgCard.findMany({ orderBy: { number: "asc" } });
    await recordCardGains({
      userId: "u1",
      gains: cards.slice(0, 7).map((c) => ({ cardId: c.id, version: "normal" as const, n: 1 })),
    });
    const stats = await statsFor("u1", { since: EPOCH });
    expect(stats.totalObtained).toBe(7);
    expect(stats.bestSetPercent).toBe(50);
    expect(stats.potodexPercent).toBe(50);
    expect(Object.values(stats.distinctByRarity).reduce((a, b) => a + b, 0)).toBe(7);
  });
});

describe("rien de rétroactif : statsFor ne compte que depuis `since`", () => {
  it("paquets et sons d'avant la date de départ ne comptent pas ; la collection, si", async () => {
    await openBooster(ADMIN, { setCode: "S1" }, { test: false, rnd: () => 0 });
    await db.tcgVictorySound.create({
      data: { id: "vic-01", title: "Son", soundKey: "sons/vic-01.mp3", bytes: 1 },
    });
    await db.tcgHeardVictorySound.create({ data: { userId: ADMIN.id, soundId: "vic-01" } });
    const later = new Date(Date.now() + 3_600_000);
    const stats = await statsFor(ADMIN.id, { since: later });
    // cartes encore dans la collection, d'un paquet de membre : comptent (rattrapage du 19/12)
    expect(stats.totalObtained).toBe(5);
    expect(stats.boosters.opened).toBe(0);
    expect(stats.victorySounds.distinct).toBe(0);
    // le paquet suivant, ouvert après la date de départ, compte ; le précédent reste un contexte
    await db.tcgBoosterOpening.updateMany({ data: { createdAt: new Date(0) } });
    await db.tcgCardHistory.updateMany({ data: { firstAt: new Date(0) } });
    // une minute de marge : l'horloge de Postgres (Docker) peut différer un peu de celle du test
    const since = new Date(Date.now() - 60_000);
    await openBooster(ADMIN, { setCode: "S1" }, { test: false, rnd: () => 0 });
    const after = await statsFor(ADMIN.id, { since });
    expect(after.boosters.opened).toBe(1);
    // mêmes cartes que le paquet d'avant : « Le paquet maudit », pas « Que du neuf »
    expect(after.boosters.allSeen).toBe(true);
    expect(after.boosters.allNew).toBe(false);
  });
});
