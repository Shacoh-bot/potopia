import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { createCard, ensureSet } from "@app/tcg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluate, type UnlockView } from "../src/index";
import { setAchievementCatchup } from "../src/catchup";

/*
 * Correctifs du 19/12 : (1) les parties du jour comptent au jour de la partie (heure de Paris),
 * même jouées un peu avant l'heure exacte du lancement ; (2) les hauts-faits Cartes / Potodex
 * comptent la vraie collection (paquets de membre), pas seulement l'historique vidé au lancement.
 * Joueurs et horaires fictifs, calqués sur le cas réel (lancement à 00:32, heure de Paris).
 */

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
/** Lancement des hauts-faits : 19/12 00:32:14 à Paris. */
const LAUNCH = new Date("2026-12-18T23:32:14Z");
const NOW = new Date("2026-12-19T12:00:00Z");

const tiersOf = (views: readonly UnlockView[], id: string) =>
  views
    .filter((v) => v.achievementId === id)
    .map((v) => v.tier)
    .sort((a, b) => a - b);

async function evaluateTwice(userId: string) {
  const views = await evaluate(userId, "all", { now: NOW });
  expect(await evaluate(userId, "all", { now: NOW })).toEqual([]);
  return views;
}

beforeEach(async () => {
  await truncateTestDb();
  for (const u of [ADMIN, MEMBER]) {
    await db.user.create({
      data: {
        id: u.id,
        discordId: u.discordId,
        name: `Joueur ${u.discordId.slice(-3)}`,
        email: `${u.discordId}@example.test`,
        createdAt: new Date("2020-01-01T00:00:00Z"),
      },
    });
  }
  await db.achievementMeta.create({ data: { key: "tracking_start", value: LAUNCH } });
  // rattrapage du 19/12 : désactivé en production, activé ici pour en vérifier le calcul
  setAchievementCatchup(true);
});

afterEach(() => setAchievementCatchup(false));

/** Les trois parties du jour d'un membre pour `date`, aux heures données (UTC). */
async function playDay(date: string, at: { trois: Date; douze: Date; pose: Date }) {
  for (let slot = 0; slot < 3; slot++) {
    await db.troisGame.create({
      data: {
        userId: MEMBER.id,
        date,
        slot,
        status: "WON",
        guesses: { create: { attempt: 1, word: "MOTUS", marks: "CCCCC", createdAt: at.trois } },
      },
    });
    await db.poseRound.create({
      data: { userId: MEMBER.id, date, slot, poseId: "pose-test", percent: 50, createdAt: at.pose },
    });
  }
  for (let slot = 0; slot < 12; slot++) {
    await db.douzeRound.create({
      data: { userId: MEMBER.id, date, slot, kind: "chrono", points: 6, createdAt: at.douze },
    });
  }
}

describe("rattrapage désactivé par défaut : aucune pièce en masse au déploiement", () => {
  it("TROIS joué 5 min avant le lancement : rien tant que le rattrapage est coupé", async () => {
    setAchievementCatchup(false);
    await playDay("2026-12-19", {
      trois: new Date("2026-12-18T23:27:38Z"),
      douze: new Date("2026-12-18T23:37:47Z"),
      pose: new Date("2026-12-19T00:32:50Z"),
    });
    expect(tiersOf(await evaluateTwice(MEMBER.id), "jeux-triathlon")).toEqual([]);
  });
});

describe("Triathlon quotidien : jour de la partie, heure de Paris", () => {
  it("TROIS joué 5 min avant le lancement, DOUZE et Pose après : Triathlon 1/7", async () => {
    await playDay("2026-12-19", {
      trois: new Date("2026-12-18T23:27:38Z"), // 00:27 à Paris le 19/12
      douze: new Date("2026-12-18T23:37:47Z"), // 00:37 à Paris
      pose: new Date("2026-12-19T00:32:50Z"), // 01:32 à Paris
    });
    const views = await evaluateTwice(MEMBER.id);
    expect(tiersOf(views, "jeux-triathlon")).toEqual([0]);
    expect(tiersOf(views, "trois-premier")).toEqual([0]);
  });

  it("une partie du jour d'avant le jour du lancement ne compte pas", async () => {
    await playDay("2026-12-18", {
      trois: new Date("2026-12-18T20:00:00Z"),
      douze: new Date("2026-12-18T20:00:00Z"),
      pose: new Date("2026-12-18T20:00:00Z"),
    });
    const views = await evaluateTwice(MEMBER.id);
    expect(tiersOf(views, "jeux-triathlon")).toEqual([]);
    expect(tiersOf(views, "douze-premier")).toEqual([]);
  });
});

describe("Cartes : la vraie collection compte, hors paquets de test", () => {
  it("communes distinctes possédées (paquet de membre d'avant le lancement) : palier 5", async () => {
    const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    const commons = [];
    for (let i = 0; i < 6; i++) {
      commons.push(
        await createCard(ADMIN, {
          name: `Commune ${i}`,
          rarity: "common",
          setId,
          type: "Créature",
          family: "Test",
          cost: 1,
          power: 1,
        }),
      );
    }
    const own = (cardId: string) =>
      db.tcgOwnedCard.create({ data: { userId: MEMBER.id, cardId, count: 1 } });
    const opening = (cardIds: string[], isTest: boolean) =>
      db.tcgBoosterOpening.create({
        data: {
          userId: MEMBER.id,
          setId,
          cardIds,
          hasSsr: false,
          isTest,
          createdAt: new Date("2026-12-18T23:00:00Z"),
        },
      });
    const [c0, c1, c2, c3, c4, c5] = commons.map((c) => c.id) as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    // 4 communes d'un paquet de membre (historique vidé au lancement), 1 d'un paquet de test
    for (const id of [c0, c1, c2, c3, c4]) await own(id);
    await opening([c0, c1, c2, c3], false);
    await opening([c4], true);
    expect(tiersOf(await evaluateTwice(MEMBER.id), "tcg-communes")).toEqual([]);

    // une 5e commune distincte, d'un paquet de membre : palier « 5 communes »
    await own(c5);
    await opening([c5], false);
    const views = await evaluateTwice(MEMBER.id);
    expect(tiersOf(views, "tcg-communes")).toEqual([0]);
  });
});
