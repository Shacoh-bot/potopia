import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { recordCardGains } from "@app/tcg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACHIEVEMENT_CATCHUP_DEFAULT, setAchievementCatchup } from "../src/catchup";
import {
  bumpCounter,
  evaluate,
  evaluateSafely,
  getTrackingStart,
  isTrackingOn,
  listUnseenUnlocks,
  markUnlocksSeen,
  recomputeAll,
  recordSeen,
  startAchievementTracking,
} from "../src/index";

/*
 * Interrupteur des hauts-faits (14/12) : éteint par défaut (pas de `tracking_start`), rien n'est
 * écrit ni montré ; un admin les démarre une fois (`startAchievementTracking`), ce qui vide
 * l'historique des cartes obtenues et pose la date de départ.
 */

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };

/** Des actions qui débloqueraient « Douze-moi ta main » une fois allumé. */
async function douzeDay(userId: string, createdAt = new Date()) {
  await db.douzeRound.createMany({
    data: Array.from({ length: 12 }, (_, slot) => ({
      userId,
      date: "2026-12-14",
      slot,
      kind: "test",
      points: 5,
      createdAt,
    })),
  });
}

/** Lignes de toutes les tables des hauts-faits. */
const counts = async () => ({
  unlocks: await db.achievementUnlock.count(),
  counters: await db.achievementCounter.count(),
  seen: await db.achievementSeen.count(),
  meta: await db.achievementMeta.count(),
});

beforeEach(async () => {
  await truncateTestDb();
  for (const u of [ADMIN, MEMBER]) {
    await db.user.create({
      data: {
        id: u.id,
        name: u.id,
        email: `${u.id}@example.test`,
        discordId: u.discordId,
        createdAt: new Date("2020-01-01T00:00:00Z"),
      },
    });
  }
});

describe("interrupteur éteint (pas de tracking_start)", () => {
  it("rien n'est écrit : évaluation, recalcul, compteurs, choses vues", async () => {
    await douzeDay(MEMBER.id);
    expect(await getTrackingStart()).toBeNull();
    expect(await isTrackingOn()).toBe(false);

    expect(await evaluate(MEMBER.id, "douze")).toEqual([]);
    expect(await evaluate(MEMBER.id, "all")).toEqual([]);
    expect(await evaluateSafely(MEMBER.id, "douze")).toEqual([]);
    expect(await recomputeAll()).toEqual({ members: 0, unlocked: 0, failed: 0 });
    expect(await bumpCounter({ userId: MEMBER.id, key: "avatar-phrase" })).toBe(0);
    expect(await recordSeen({ userId: MEMBER.id, kind: "wallet-empty", item: "visit" })).toBe(
      false,
    );
    expect(await counts()).toEqual({ unlocks: 0, counters: 0, seen: 0, meta: 0 });
  });

  it("aucun toast : rien de lu ni marqué vu, même pour un déblocage resté en base", async () => {
    const row = await db.achievementUnlock.create({
      data: { userId: MEMBER.id, achievementId: "douze-premier", tier: 0 },
    });
    expect(await listUnseenUnlocks(MEMBER.id)).toEqual([]);
    expect(await markUnlocksSeen(MEMBER.id, [row.id])).toBe(0);
    expect((await db.achievementUnlock.findUniqueOrThrow({ where: { id: row.id } })).seenAt).toBe(
      null,
    );
  });
});

describe("startAchievementTracking (bouton « Démarrer les hauts-faits »)", () => {
  // mode strict (heure exacte de la date de départ) : le rattrapage du 19/12 est testé à part
  beforeEach(() => setAchievementCatchup(false));
  afterEach(() => setAchievementCatchup(ACHIEVEMENT_CATCHUP_DEFAULT));
  it("vide l'historique des cartes puis pose la date de départ ; un 2e appel ne change rien", async () => {
    // cartes obtenues avant l'allumage : elles ne compteront jamais
    await recordCardGains({
      userId: MEMBER.id,
      gains: [{ cardId: "carte-avant", version: "normal", n: 3 }],
    });
    expect(await db.tcgCardHistory.count()).toBe(1);

    const first = await startAchievementTracking();
    expect(first.started).toBe(true);
    expect(await db.tcgCardHistory.count()).toBe(0);
    expect(await getTrackingStart()).toEqual(first.start);
    expect(await isTrackingOn({ now: new Date(first.start.getTime() + 60_000) })).toBe(true);

    // une carte obtenue après l'allumage reste dans l'historique au 2e clic
    await recordCardGains({
      userId: MEMBER.id,
      gains: [{ cardId: "carte-apres", version: "normal", n: 1 }],
    });
    const second = await startAchievementTracking();
    expect(second).toEqual({ start: first.start, started: false });
    expect(await getTrackingStart()).toEqual(first.start);
    expect((await db.tcgCardHistory.findMany()).map((h) => h.cardId)).toEqual(["carte-apres"]);
    expect(await db.achievementMeta.count()).toBe(1);
  });

  it("allumé : les compteurs, choses vues et déblocages s'enregistrent", async () => {
    const { start } = await startAchievementTracking();
    // heure de la base (date de départ) et du test peuvent différer un peu : « maintenant » d'après
    const now = new Date(start.getTime() + 60_000);
    expect(await bumpCounter({ userId: MEMBER.id, key: "avatar-phrase" }, { now })).toBe(1);
    expect(
      await recordSeen({ userId: MEMBER.id, kind: "wallet-empty", item: "visit" }, { now }),
    ).toBe(true);
    await douzeDay(MEMBER.id, new Date(start.getTime() + 1000));
    const views = await evaluate(MEMBER.id, "douze", { now });
    expect(views.map((v) => v.achievementId)).toContain("douze-premier");
    const unseen = await listUnseenUnlocks(MEMBER.id);
    expect(unseen.length).toBe(views.length);
    expect(
      await markUnlocksSeen(
        MEMBER.id,
        unseen.map((u) => u.unlockId),
      ),
    ).toBe(unseen.length);
  });
});
