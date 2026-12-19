import { ForbiddenError } from "@app/core";
import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { adminAdjust, credit, getBalance, InsufficientFundsError } from "@app/economy";
import { beforeEach, describe, expect, it } from "vitest";
import {
  CARD_RARITIES,
  createCard,
  ensureSet,
  getBoosterStatus,
  giftBoosters,
  listBoosterGifts,
  listMemberBoosterCounts,
  MAX_BOOSTER_GIFT,
  openBooster,
  openMemberBooster,
  setSetPublished,
} from "../src/index";

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;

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

beforeEach(async () => {
  await truncateTestDb();
  await db.user.createMany({
    data: [
      { id: ADMIN.id, discordId: ADMIN.discordId, name: "Admin", email: "admin@example.test" },
      { id: MEMBER.id, discordId: MEMBER.discordId, name: "Membre", email: "membre@example.test" },
    ],
  });
});

describe("dons de boosters par un admin", () => {
  it("non-admin refusé : rien donné, rien au journal", async () => {
    await expect(giftBoosters({ actor: MEMBER, userId: MEMBER.id, count: 3 })).rejects.toThrow(
      ForbiddenError,
    );
    expect(await db.tcgBoosterCredit.count()).toBe(0);
    expect(await listBoosterGifts()).toEqual([]);
  });

  it("N boosters ajoutés au stock, hors limite d'achat, notés au journal avec le motif", async () => {
    await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 3, reason: "Bug du 19/12" });
    await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 2 });
    const status = await getBoosterStatus(MEMBER);
    expect(status).toMatchObject({ toOpen: 5, purchasesThisWeek: 0, dailyTaken: false });
    const gifts = await listBoosterGifts();
    expect(gifts.map((g) => [g.actorId, g.userId, g.count, g.reason])).toEqual([
      [ADMIN.id, MEMBER.id, 2, null],
      [ADMIN.id, MEMBER.id, 3, "Bug du 19/12"],
    ]);
    expect(await db.notification.count({ where: { userId: MEMBER.id } })).toBe(2);
  });

  it("nombre hors bornes refusé", async () => {
    await expect(giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 0 })).rejects.toThrow();
    await expect(
      giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: MAX_BOOSTER_GIFT + 1 }),
    ).rejects.toThrow();
    expect(await db.tcgBoosterCredit.count()).toBe(0);
  });
});

describe("reprendre des PotoCoins", () => {
  it("jamais sous zéro : reprendre plus que le solde est refusé, solde inchangé", async () => {
    await credit({ userId: MEMBER.id, amount: 500, reason: "test", idempotencyKey: "test:500" });
    await expect(
      adminAdjust({ actorId: ADMIN.id, userId: MEMBER.id, amount: -501, reason: "Correction" }),
    ).rejects.toThrow(InsufficientFundsError);
    expect(await getBalance(MEMBER.id)).toBe(500);
    await adminAdjust({ actorId: ADMIN.id, userId: MEMBER.id, amount: -500, reason: "Correction" });
    expect(await getBalance(MEMBER.id)).toBe(0);
  });

  it("non-admin refusé", async () => {
    await expect(
      adminAdjust({ actorId: MEMBER.id, userId: MEMBER.id, amount: 100, reason: "Triche" }),
    ).rejects.toThrow(ForbiddenError);
    expect(await getBalance(MEMBER.id)).toBe(0);
  });
});

describe("activité récente : SR, SSR et Full art tirées", () => {
  beforeEach(async () => {
    const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    await setSetPublished(ADMIN, { setCode: "S1", published: true });
    for (const rarity of CARD_RARITIES) {
      for (let i = 0; i < 2; i++) {
        await createCard(ADMIN, {
          ...BASE,
          name: `${rarity} ${i + 1}`,
          rarity,
          setId,
          hasNormal: true,
          hasFullArt: true,
          layout: "normal",
        });
      }
    }
  });

  it("vrai booster de membre : une ligne par SR/SSR/Full art, rien pour les autres", async () => {
    await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 10 });
    const rnd = seeded(42);
    const drawn = [];
    for (let i = 0; i < 10; i++) {
      drawn.push(...(await openMemberBooster(MEMBER, { setCode: "S1" }, { rnd })).cards);
    }
    const events = await db.activityEvent.findMany({ where: { app: "tcg", type: "rare_card" } });
    const rareNormal = drawn.filter((c) => c.rarity === "sr" || c.rarity === "ssr").length;
    expect(events.length).toBeGreaterThanOrEqual(rareNormal);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      const p = e.payload as { rarity: string; fullArt: boolean; set: string };
      expect(e.userId).toBe(MEMBER.id);
      expect(p.set).toBe("S1");
      // jamais le nom ni l'image de la carte (règle du 19/12)
      expect(p).not.toHaveProperty("name");
      expect(p).not.toHaveProperty("cardId");
      expect(p.fullArt || p.rarity === "sr" || p.rarity === "ssr").toBe(true);
    }
  });

  it("paquet de test de l'admin : ni activité, ni historique des hauts-faits", async () => {
    await openBooster(ADMIN, { setCode: "S1" }, { test: true, rnd: seeded(1) });
    expect(await db.activityEvent.count({ where: { app: "tcg" } })).toBe(0);
    expect(await db.tcgCardHistory.count()).toBe(0);
  });
});

describe("boosters par membre (page admin des dons)", () => {
  it("non-admin refusé", async () => {
    await expect(listMemberBoosterCounts(MEMBER)).rejects.toThrow(ForbiddenError);
  });

  it("à ouvrir = stock actuel, ouverts = hors essais, à jour après un don", async () => {
    expect(await listMemberBoosterCounts(ADMIN)).toEqual([]);
    await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 3 });
    const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    await db.tcgBoosterOpening.createMany({
      data: [
        { userId: MEMBER.id, setId, cardIds: [], hasSsr: false },
        { userId: MEMBER.id, setId, cardIds: [], hasSsr: false },
        { userId: ADMIN.id, setId, cardIds: [], hasSsr: false, isTest: true },
      ],
    });
    const first = await db.tcgBoosterCredit.findFirstOrThrow({ where: { userId: MEMBER.id } });
    await db.tcgBoosterCredit.update({ where: { id: first.id }, data: { openedAt: new Date() } });
    expect(await listMemberBoosterCounts(ADMIN)).toEqual([
      { userId: MEMBER.id, toOpen: 2, opened: 2 },
    ]);
    await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 1 });
    expect(await listMemberBoosterCounts(ADMIN)).toEqual([
      { userId: MEMBER.id, toOpen: 3, opened: 2 },
    ]);
  });
});
