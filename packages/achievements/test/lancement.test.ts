import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { credit } from "@app/economy";
import { createCard, ensureSet, moveCards } from "@app/tcg";
import { beforeEach, describe, expect, it } from "vitest";
import {
  bumpCounter,
  evaluate,
  recordSeen,
  type Trigger,
  type UnlockView,
  VICTORY_SOUND_COUNTER,
} from "../src/index";

/*
 * Hauts-faits activés le 13/12 « à partir du lancement » (ex-`paused`) : pour chacun, une action
 * antérieure à tracking_start ne débloque rien, la même après débloque, et rejouer n'ajoute rien.
 */

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const FAR_FUTURE = new Date("2099-01-01T00:00:00Z");
/** Lancement passé, pour les compteurs et les choses vues (non datés par l'action elle-même). */
const PAST = new Date("2026-01-01T00:00:00Z");

const setTrackingStart = (value: Date) =>
  db.achievementMeta.upsert({
    where: { key: "tracking_start" },
    create: { key: "tracking_start", value },
    update: { value },
  });

/** Heure de la base (les dates par défaut des lignes viennent d'elle, pas de l'horloge du test). */
async function dbNow(): Promise<Date> {
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  if (!row) throw new Error("heure de la base illisible");
  return row.now;
}

/** Le lancement a lieu maintenant : tout ce qui précède est antérieur. */
async function launchNow(): Promise<void> {
  await setTrackingStart(await dbNow());
}

const tiersOf = (views: readonly UnlockView[], id: string) =>
  views
    .filter((v) => v.achievementId === id)
    .map((v) => v.tier)
    .sort((a, b) => a - b);

/** Évalue puis vérifie qu'un second passage n'ajoute rien (idempotence). */
async function evaluateTwice(userId: string, trigger: Trigger | "all", now?: Date) {
  const views = await evaluate(userId, trigger, { now });
  expect(await evaluate(userId, trigger, { now })).toEqual([]);
  return views;
}

let n = 0;
const op = (userId: string, amount: number) =>
  credit({ userId, amount, reason: "test", idempotencyKey: `lancement-${++n}` });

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
});

describe("PotoCoins : Tirelire (gagnés depuis le lancement) et solde miroir", () => {
  it("crédits antérieurs ignorés ; seuls les gains d'après comptent", async () => {
    await op(MEMBER.id, 300);
    await launchNow();
    let views = await evaluateTwice(MEMBER.id, "economy");
    expect(tiersOf(views, "coins-solde")).toEqual([]);
    // solde 300 atteint avant le lancement : pas un palindrome de toute façon
    expect(tiersOf(views, "coins-palindrome")).toEqual([]);

    // 1 000 gagnés après : palier 1 000 seulement, malgré un solde de 1 300 (barème du 19/12)
    await op(MEMBER.id, 1000);
    views = await evaluateTwice(MEMBER.id, "douze");
    expect(tiersOf(views, "coins-solde")).toEqual([0]);
  });

  it("solde palindrome : atteint avant le lancement, rien ; après une opération postérieure, oui", async () => {
    await op(MEMBER.id, 121);
    await launchNow();
    // le solde actuel (121) est un palindrome, mais atteint avant le lancement
    expect(tiersOf(await evaluateTwice(MEMBER.id, "economy"), "coins-palindrome")).toEqual([]);
    await op(MEMBER.id, 10);
    // 131, atteint après une opération postérieure ; évalué à n'importe quel déclencheur
    expect(tiersOf(await evaluateTwice(MEMBER.id, "pose"), "coins-palindrome")).toEqual([0]);
  });
});

describe("compteurs nés au lancement : phrase de profil et sons de victoire", () => {
  it("phrase écrite avant le lancement : rien n'est compté ; après : débloqué", async () => {
    await setTrackingStart(FAR_FUTURE);
    expect(await bumpCounter({ userId: MEMBER.id, key: "avatar-phrase" })).toBe(0);
    expect(await db.achievementCounter.count()).toBe(0);
    await setTrackingStart(PAST);
    expect(tiersOf(await evaluateTwice(MEMBER.id, "avatar"), "avatar-phrase")).toEqual([]);
    expect(await bumpCounter({ userId: MEMBER.id, key: "avatar-phrase" })).toBe(1);
    expect(tiersOf(await evaluateTwice(MEMBER.id, "avatar"), "avatar-phrase")).toEqual([0]);
  });

  it("Disque rayé : 10 écoutes du même son après le lancement", async () => {
    const key = `${VICTORY_SOUND_COUNTER}vic-01` as const;
    await setTrackingStart(FAR_FUTURE);
    await bumpCounter({ userId: MEMBER.id, key, by: 10 });
    await setTrackingStart(PAST);
    expect(tiersOf(await evaluateTwice(MEMBER.id, "tcg"), "sons-disque-raye")).toEqual([]);
    // 9 + 5 réparties sur deux sons : pas 10 du même
    await bumpCounter({ userId: MEMBER.id, key, by: 9 });
    await bumpCounter({ userId: MEMBER.id, key: `${VICTORY_SOUND_COUNTER}vic-02`, by: 5 });
    expect(tiersOf(await evaluateTwice(MEMBER.id, "tcg"), "sons-disque-raye")).toEqual([]);
    await bumpCounter({ userId: MEMBER.id, key });
    expect(tiersOf(await evaluateTwice(MEMBER.id, "tcg"), "sons-disque-raye")).toEqual([0]);
  });

  it("clé de compteur inconnue refusée", async () => {
    await setTrackingStart(PAST);
    await expect(
      bumpCounter({ userId: MEMBER.id, key: "victory-sound:../x" as `victory-sound:${string}` }),
    ).rejects.toThrow();
  });
});

describe("Joyeux Potoversaire : un an à partir du lancement", () => {
  it("ancienneté d'avant le lancement ignorée ; un an après le lancement, à n'importe quel déclencheur", async () => {
    const start = new Date("2026-12-13T10:00:00Z");
    await setTrackingStart(start);
    // membre depuis 2020 : rien
    const now = new Date("2026-12-20T10:00:00Z");
    expect(tiersOf(await evaluateTwice(MEMBER.id, "douze", now), "cal-anniv")).toEqual([]);
    const almost = new Date("2027-12-13T09:59:59Z");
    expect(tiersOf(await evaluateTwice(MEMBER.id, "trois", almost), "cal-anniv")).toEqual([]);
    const oneYear = new Date("2027-12-13T10:00:00Z");
    expect(tiersOf(await evaluateTwice(MEMBER.id, "morpion", oneYear), "cal-anniv")).toEqual([0]);
  });
});

describe("De l'idée à la carte : cartes créées depuis le lancement", () => {
  const card = (name: string, setId: string | null, ideaId: string) =>
    createCard(ADMIN, {
      name,
      rarity: "common",
      setId,
      ideaId,
      type: "Créature",
      family: "Test",
      cost: 1,
      power: 1,
    });

  it("carte antérieure ignorée ; carte d'après, dans un set, débloque l'auteur de l'idée", async () => {
    const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    const idea = await db.idea.create({
      data: { authorId: MEMBER.id, title: "Idée fictive", description: "Test" },
    });
    await card("Avant", setId, idea.id);
    await launchNow();
    expect(tiersOf(await evaluateTwice(MEMBER.id, "tcg"), "idee-carte")).toEqual([]);

    // créée après mais dans la réserve : pas encore une vraie carte
    const reserve = await card("Réserve", null, idea.id);
    expect(tiersOf(await evaluateTwice(MEMBER.id, "tcg"), "idee-carte")).toEqual([]);
    // rangée dans le set : débloquée (pour l'auteur seulement)
    await moveCards(ADMIN, [reserve.id], setId);
    expect(tiersOf(await evaluateTwice(ADMIN.id, "tcg"), "idee-carte")).toEqual([]);
    expect(tiersOf(await evaluateTwice(MEMBER.id, "tcg"), "idee-carte")).toEqual([0]);
  });
});

describe("Courant d'air : « Ma monnaie » ouverte avec un solde à 0", () => {
  it("visite d'avant le lancement non notée ; visite d'après débloque", async () => {
    await setTrackingStart(FAR_FUTURE);
    expect(await recordSeen({ userId: MEMBER.id, kind: "wallet-empty", item: "visit" })).toBe(
      false,
    );
    expect(await db.achievementSeen.count()).toBe(0);
    await setTrackingStart(PAST);
    expect(tiersOf(await evaluateTwice(MEMBER.id, "economy"), "abs-coffre-vide")).toEqual([]);
    expect(await recordSeen({ userId: MEMBER.id, kind: "wallet-empty", item: "visit" })).toBe(true);
    expect(await recordSeen({ userId: MEMBER.id, kind: "wallet-empty", item: "visit" })).toBe(
      false,
    );
    expect(tiersOf(await evaluateTwice(MEMBER.id, "economy"), "abs-coffre-vide")).toEqual([0]);
  });

  it("une ligne datée d'avant le lancement ne compte pas", async () => {
    await setTrackingStart(PAST);
    await db.achievementSeen.create({
      data: {
        userId: MEMBER.id,
        kind: "wallet-empty",
        item: "visit",
        firstAt: new Date("2020-01-01T00:00:00Z"),
      },
    });
    expect(tiersOf(await evaluateTwice(MEMBER.id, "economy"), "abs-coffre-vide")).toEqual([]);
  });
});

describe("toujours en pause : GOTY sans vote pour un jeu ni gagnant de catégorie", () => {
  it("Lobbyiste et Seul contre tous ne sont jamais évalués", async () => {
    await launchNow();
    const views = await evaluate(MEMBER.id, "all");
    expect(tiersOf(views, "goty-proposition")).toEqual([]);
    expect(tiersOf(views, "goty-seul")).toEqual([]);
  });
});
