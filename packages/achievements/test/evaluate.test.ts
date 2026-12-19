import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { credit, getBalance } from "@app/economy";
import { createCard, ensureSet, openBooster } from "@app/tcg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACHIEVEMENT_CATCHUP_DEFAULT, setAchievementCatchup } from "../src/catchup";
import {
  achievementsVisible,
  bumpCounter,
  evaluate,
  evaluateSafely,
  getProgress,
  listUnseenUnlocks,
  markUnlocksSeen,
  recentUnlocks,
  getAchievement,
  recomputeAll,
  registerStatsProvider,
  rewardCoins,
  type UnlockView,
} from "../src/index";

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const NOW = new Date("2026-12-13T12:00:00Z");
/** Date de départ des tests : bien avant les données créées (rien n'est rétroactif). */
const START = new Date("2026-01-01T00:00:00Z");

const setTrackingStart = (value: Date) =>
  db.achievementMeta.upsert({
    where: { key: "tracking_start" },
    create: { key: "tracking_start", value },
    update: { value },
  });

/** Paliers débloqués d'un haut-fait dans une liste de déblocages. */
const tiersOf = (views: readonly UnlockView[], id: string) =>
  views
    .filter((v) => v.achievementId === id)
    .map((v) => v.tier)
    .sort((a, b) => a - b);

const unlockedIds = async (userId: string) =>
  (await db.achievementUnlock.findMany({ where: { userId } })).map(
    (u) => `${u.achievementId}:${u.tier}`,
  );

/** Jours consécutifs à partir du 1er décembre 2026. */
const days = (n: number) =>
  Array.from({ length: n }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);

async function douzeDays(userId: string, dates: string[], points = 5) {
  await db.douzeRound.createMany({
    data: dates.flatMap((date) =>
      Array.from({ length: 12 }, (_, slot) => ({ userId, date, slot, kind: "test", points })),
    ),
  });
}

beforeEach(async () => {
  await truncateTestDb();
  await setTrackingStart(START);
  for (const u of [ADMIN, MEMBER]) {
    await db.user.create({
      data: {
        id: u.id,
        discordId: u.discordId,
        name: `Joueur ${u.discordId.slice(-3)}`,
        email: `${u.discordId}@example.test`,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
    });
  }
});

afterEach(() => {
  registerStatsProvider("goty", null);
});

describe("règles : seuils et paliers", () => {
  it("haut-fait simple (vrai/faux) et paliers numériques", async () => {
    await douzeDays(MEMBER.id, days(7));
    await db.douzeRound.updateMany({
      where: { userId: MEMBER.id, date: "2026-12-01", slot: 0 },
      data: { points: 0 },
    });
    const views = await evaluate(MEMBER.id, "douze", { now: NOW });
    expect(tiersOf(views, "douze-premier")).toEqual([0]);
    expect(tiersOf(views, "douze-zero")).toEqual([0]);
    // 7 journées : palier « 7 journées », pas « 15 journées »
    expect(tiersOf(views, "douze-jours")).toEqual([0]);
    expect(tiersOf(views, "douze-parfait")).toEqual([]);
    expect(tiersOf(views, "douze-serie")).toEqual([]);
    const jours = views.find((v) => v.achievementId === "douze-jours" && v.tier === 0);
    // PotoCoins du palier « 7 journées » : barème du catalogue (PotoCoins finaux)
    const def = getAchievement("douze-jours");
    expect(def?.tiers[0]?.proposedCoins).toBeGreaterThan(0);
    expect(jours).toMatchObject({
      tierName: expect.any(String),
      tierCount: 8,
      coins: def?.tiers[0]?.proposedCoins ?? 0,
    });
  });

  it("palier à seuil dynamique : tous les sons actifs entendus", async () => {
    await db.tcgVictorySound.createMany({
      data: ["vic-01", "vic-02"].map((id, position) => ({
        id,
        title: `Son ${position + 1}`,
        soundKey: `sons/${id}.mp3`,
        bytes: 1,
        position,
      })),
    });
    await db.tcgHeardVictorySound.createMany({
      data: [
        { userId: MEMBER.id, soundId: "vic-01", count: 10 },
        { userId: MEMBER.id, soundId: "vic-02" },
      ],
    });
    const views = await evaluate(MEMBER.id, "tcg", { now: NOW });
    // 2 sons : pas le palier « 5 sons », mais « J'ai tout entendu » (dernier palier, dynamique)
    expect(tiersOf(views, "sons-distincts")).toEqual([6]);
  });

  it("plusieurs sources : DOUZE, Pose JoJo et TROIS finis le même jour", async () => {
    const [day] = days(1) as [string];
    await douzeDays(MEMBER.id, [day]);
    await db.poseRound.createMany({
      data: [0, 1, 2].map((slot) => ({
        userId: MEMBER.id,
        date: day,
        slot,
        poseId: "p",
        percent: 85,
      })),
    });
    for (const slot of [0, 1, 2]) {
      await db.troisGame.create({
        data: {
          userId: MEMBER.id,
          date: day,
          slot,
          status: "WON",
          guesses: { create: [{ attempt: 1, word: "carte", marks: "CCCCC" }] },
        },
      });
    }
    // un seul déclencheur suffit : les autres sources sont lues par leur module
    const views = await evaluate(MEMBER.id, "trois", { now: NOW });
    expect(tiersOf(views, "jeux-triathlon")).toEqual([0]);
    expect(tiersOf(views, "trois-premier-essai")).toEqual([0]);
    expect(tiersOf(views, "trois-parfait")).toEqual([0]);
    // déclencheur « trois » : les hauts-faits propres à Pose ne sont pas évalués
    expect(tiersOf(views, "pose-trio")).toEqual([]);
    expect(tiersOf(await evaluate(MEMBER.id, "pose", { now: NOW }), "pose-trio")).toEqual([0]);
  });

  it("Morpion et Agents Doubles : revanche, binôme, défaites du jour", async () => {
    const at = (min: number) => new Date(Date.UTC(2026, 11, 10, 10, min));
    // perdu contre ADMIN, puis gagné contre lui : revanche
    await db.morpionGame.createMany({
      data: [
        {
          userA: ADMIN.id,
          userB: MEMBER.id,
          theme: "mario",
          status: "WON",
          winner: 0,
          updatedAt: at(0),
        },
        {
          userA: MEMBER.id,
          userB: ADMIN.id,
          theme: "mario",
          status: "WON",
          winner: 0,
          updatedAt: at(5),
        },
        { userA: MEMBER.id, userB: ADMIN.id, theme: "sw", status: "DRAW", updatedAt: at(9) },
      ],
    });
    const morpion = await evaluate(MEMBER.id, "morpion", { now: NOW });
    expect(tiersOf(morpion, "morpion-revanche")).toEqual([0]);
    // barème du 19/12 : premiers paliers à 5 victoires et 5 nuls
    expect(tiersOf(morpion, "morpion-victoires")).toEqual([]);
    expect(tiersOf(morpion, "morpion-nuls")).toEqual([]);
    expect(tiersOf(await evaluate(ADMIN.id, "morpion", { now: NOW }), "morpion-revanche")).toEqual(
      [],
    );

    const mission = (status: "WON" | "LOST", min: number, mistakes = 1) => ({
      userA: MEMBER.id,
      userB: ADMIN.id,
      words: [],
      keyA: "",
      keyB: "",
      clueSeat: 0,
      status,
      mistakes,
      turnsUsed: 7,
      finishedAt: at(min),
    });
    await db.agentsGame.createMany({
      data: [mission("WON", 1), mission("WON", 2), mission("LOST", 3), mission("WON", 4, 0)],
    });
    const agents = await evaluate(ADMIN.id, "agents", { now: NOW });
    // barème du 19/12 : premier palier à 5 missions réussies
    expect(tiersOf(agents, "agents-missions")).toEqual([]);
    expect(tiersOf(agents, "agents-zero-faute")).toEqual([0]);
    expect(tiersOf(agents, "agents-echec")).toEqual([0]);
    // deux réussites, un échec, une réussite : pas 3 d'affilée
    expect(tiersOf(agents, "agents-duo")).toEqual([]);
    expect(tiersOf(agents, "agents-eclair")).toEqual([]);
    await db.agentsGame.createMany({ data: [mission("WON", 5), mission("WON", 6)] });
    expect(tiersOf(await evaluate(ADMIN.id, "agents", { now: NOW }), "agents-duo")).toEqual([0]);
  });

  it("compteur propre aux hauts-faits : abandon au Morpion", async () => {
    expect(tiersOf(await evaluate(MEMBER.id, "morpion"), "morpion-abandon")).toEqual([]);
    await bumpCounter({ userId: MEMBER.id, key: "morpion:abandons" });
    expect(tiersOf(await evaluate(MEMBER.id, "morpion"), "morpion-abandon")).toEqual([0]);
  });

  it("émeraudes : couleur, nombre et speedrun en moins de 10 minutes", async () => {
    const colors = ["green", "red", "blue", "yellow", "cyan", "white", "purple"];
    const start = new Date("2026-12-10T10:00:00Z").getTime();
    await db.inventoryItem.createMany({
      data: colors.map((c, i) => ({
        userId: MEMBER.id,
        itemId: `emerald-${c}`,
        foundAt: new Date(start + i * 60_000),
      })),
    });
    const views = await evaluate(MEMBER.id, "inventory", { now: NOW });
    expect(tiersOf(views, "emeraudes")).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(tiersOf(views, "emeraude-violette")).toEqual([0]);
    expect(tiersOf(views, "emeraudes-speedrun")).toEqual([0]);
  });
});

describe("rien de rétroactif : date de départ (achievements.meta)", () => {
  // mode strict (heure exacte de la date de départ) : le rattrapage du 19/12 est testé à part
  beforeEach(() => setAchievementCatchup(false));
  afterEach(() => setAchievementCatchup(ACHIEVEMENT_CATCHUP_DEFAULT));
  it("une action antérieure à tracking_start ne débloque rien ; la même action après débloque", async () => {
    const start = new Date("2026-12-12T00:00:00Z");
    await setTrackingStart(start);
    const before = new Date(start.getTime() - 60_000);
    const after = new Date(start.getTime() + 60_000);
    await douzeDays(MEMBER.id, ["2026-12-11"]);
    await db.douzeRound.updateMany({ data: { createdAt: before } });
    await db.inventoryItem.create({
      data: { userId: MEMBER.id, itemId: "emerald-green", foundAt: before },
    });
    expect(await evaluate(MEMBER.id, "douze", { now: NOW })).toEqual([]);
    expect(await evaluate(MEMBER.id, "inventory", { now: NOW })).toEqual([]);
    // le recalcul garde la même date de départ
    expect(await recomputeAll({ now: NOW })).toMatchObject({ unlocked: 0 });
    expect(await unlockedIds(MEMBER.id)).toEqual([]);

    // les mêmes actions, faites après le déploiement
    await db.douzeRound.updateMany({ data: { createdAt: after } });
    await db.inventoryItem.updateMany({ data: { foundAt: after } });
    expect(tiersOf(await evaluate(MEMBER.id, "douze", { now: NOW }), "douze-premier")).toEqual([0]);
    expect(tiersOf(await evaluate(MEMBER.id, "inventory", { now: NOW }), "emeraude-verte")).toEqual(
      [0],
    );
  });

  it("sans date de départ, rien n'est évalué", async () => {
    await db.achievementMeta.deleteMany();
    await douzeDays(MEMBER.id, days(1));
    expect(await evaluate(MEMBER.id, "douze", { now: NOW })).toEqual([]);
  });
});

describe("cartes : obtenues un jour", () => {
  it("obtenir puis désenchanter : le haut-fait reste et le compteur ne baisse pas", async () => {
    const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    for (const rarity of ["common", "uncommon", "rare"] as const) {
      await createCard(ADMIN, {
        name: `Carte ${rarity}`,
        rarity,
        setId,
        type: "Créature",
        family: "Test",
        cost: 1,
        power: 1,
      });
    }
    await openBooster(ADMIN, { setCode: "S1" }, { test: false, rnd: () => 0 });
    const views = await evaluate(ADMIN.id, "tcg", { now: NOW });
    expect(tiersOf(views, "tcg-premiere")).toEqual([0]);
    expect(tiersOf(views, "booster-premier")).toEqual([0]);
    const totalBefore = (await getProgress(ADMIN.id, { now: NOW })).find(
      (p) => p.def.id === "tcg-total",
    )?.value;
    expect(totalBefore).toBe(5);

    // désenchantement : seule la collection (owned_cards) baisse
    await db.tcgOwnedCard.updateMany({ data: { count: 0 } });
    expect(await evaluate(ADMIN.id, "tcg", { now: NOW })).toEqual([]);
    const progress = await getProgress(ADMIN.id, { now: NOW });
    expect(progress.find((p) => p.def.id === "tcg-total")?.value).toBe(5);
    expect(progress.find((p) => p.def.id === "tcg-premiere")?.unlocked).toHaveLength(1);
  });
});

describe("idempotence", () => {
  it("rejouer une évaluation ou le recalcul n'ajoute rien", async () => {
    await douzeDays(MEMBER.id, days(3));
    const first = await evaluate(MEMBER.id, "douze", { now: NOW });
    expect(first.length).toBeGreaterThan(0);
    const unlocked = await unlockedIds(MEMBER.id);
    expect(await evaluate(MEMBER.id, "douze", { now: NOW })).toEqual([]);
    // évaluations simultanées : la clé unique empêche tout doublon
    await Promise.all([1, 2, 3].map(() => evaluate(MEMBER.id, "all", { now: NOW })));
    const again = await recomputeAll({ now: NOW });
    expect(again).toMatchObject({ members: 2, failed: 0, unlocked: 0 });
    expect((await unlockedIds(MEMBER.id)).filter((id) => id.startsWith("douze"))).toEqual(
      unlocked.filter((id) => id.startsWith("douze")),
    );
    expect(await recomputeAll({ now: NOW })).toMatchObject({ unlocked: 0 });
  });

  it("recalcul pour tous : rattrape l'historique de chaque membre", async () => {
    await douzeDays(MEMBER.id, days(1));
    await douzeDays(ADMIN.id, days(1));
    const result = await recomputeAll({ now: NOW });
    expect(result.members).toBe(2);
    expect(await unlockedIds(MEMBER.id)).toContain("douze-premier:0");
    expect(await unlockedIds(ADMIN.id)).toContain("douze-premier:0");
  });

  it("une source en échec n'empêche pas les autres hauts-faits", async () => {
    registerStatsProvider("goty", async () => {
      throw new Error("source indisponible");
    });
    await douzeDays(MEMBER.id, days(1));
    const views = await evaluate(MEMBER.id, "all", { now: NOW });
    expect(tiersOf(views, "douze-premier")).toEqual([0]);
    await expect(evaluateSafely(MEMBER.id, "goty")).resolves.toEqual([]);
  });

  it("entrée invalide : evaluate refuse, evaluateSafely ne lève jamais", async () => {
    await expect(evaluate("", "douze")).rejects.toThrow();
    await expect(evaluate(MEMBER.id, "inconnu" as "douze")).rejects.toThrow();
    await expect(evaluateSafely("", "douze")).resolves.toEqual([]);
  });
});

describe("affichage fermé, récompenses versées", () => {
  it("membre non admin : rien de visible ; chaque déblocage verse son barème une fois", async () => {
    delete process.env.ACHIEVEMENTS_OPEN;
    expect(achievementsVisible({ isAdmin: false })).toBe(false);
    await credit({ userId: MEMBER.id, amount: 121, reason: "test", idempotencyKey: "k1" });
    const views = await evaluate(MEMBER.id, "economy", { now: NOW });
    expect(tiersOf(views, "coins-premier")).toEqual([0]);
    // solde 121 atteint après une opération postérieure au lancement : palindrome
    expect(tiersOf(views, "coins-palindrome")).toEqual([0]);

    // chaque vue annonce le barème × 10 de son palier
    const coinsOf = (id: string, tier: number) => {
      const def = getAchievement(id);
      if (!def) throw new Error(`haut-fait inconnu : ${id}`);
      return rewardCoins(def, tier);
    };
    for (const v of views) expect(v.coins).toBe(coinsOf(v.achievementId, v.tier));
    const rewards = views.reduce((sum, v) => sum + v.coins, 0);
    expect(rewards).toBeGreaterThan(0);

    // les récompenses sont des crédits : « Tirelire » (gagnés) et « gagnés par les hauts-faits »
    // suivent les montants versés, recalculés ici depuis les seuils du catalogue
    const reachedTiers = (id: string, value: number) =>
      (getAchievement(id)?.tiers ?? []).flatMap((t, i) => (value >= t.threshold ? [i] : []));
    expect(tiersOf(views, "coins-solde")).toEqual(reachedTiers("coins-solde", 121 + rewards));
    expect(tiersOf(views, "coins-gagnes")).toEqual(reachedTiers("coins-gagnes", rewards));
    expect(await getBalance(MEMBER.id)).toBe(121 + rewards);

    // une transaction du ledger par déblocage payant, liée par reward_tx_id
    const rows = await db.achievementUnlock.findMany();
    const paying = rows.filter((r) => coinsOf(r.achievementId, r.tier) > 0);
    expect(paying.every((r) => r.rewardTxId !== null)).toBe(true);
    expect(
      rows.filter((r) => coinsOf(r.achievementId, r.tier) === 0).every((r) => !r.rewardTxId),
    ).toBe(true);
    const txCount = await db.transaction.count();
    expect(txCount).toBe(1 + paying.length);

    // déblocages déjà enregistrés : le recalcul n'appelle plus le ledger
    await recomputeAll({ now: NOW });
    expect(await db.transaction.count()).toBe(txCount);
    expect(await getBalance(MEMBER.id)).toBe(121 + rewards);
  });
});

describe("déblocages vus, récents et avancement", () => {
  it("non vus → marqués vus (seulement les siens), 5 derniers, part des membres", async () => {
    await douzeDays(MEMBER.id, days(3));
    await douzeDays(ADMIN.id, days(1));
    await evaluate(MEMBER.id, "douze", { now: NOW });
    await evaluate(ADMIN.id, "douze", { now: NOW });
    const unseen = await listUnseenUnlocks(MEMBER.id);
    expect(unseen.length).toBeGreaterThan(1);
    const adminUnseen = await listUnseenUnlocks(ADMIN.id);
    // un membre ne marque jamais les déblocages d'un autre
    expect(
      await markUnlocksSeen(MEMBER.id, [
        ...unseen.map((u) => u.unlockId),
        ...adminUnseen.map((u) => u.unlockId),
      ]),
    ).toBe(unseen.length);
    expect(await listUnseenUnlocks(MEMBER.id)).toEqual([]);
    expect(await listUnseenUnlocks(ADMIN.id)).toHaveLength(adminUnseen.length);
    await expect(markUnlocksSeen(MEMBER.id, ["pas-un-id"])).rejects.toThrow();

    expect((await recentUnlocks(MEMBER.id)).length).toBeLessThanOrEqual(5);
    expect(await recentUnlocks(MEMBER.id, 2)).toHaveLength(2);

    const progress = await getProgress(MEMBER.id, { now: NOW });
    expect(progress).toHaveLength(169);
    const premier = progress.find((p) => p.def.id === "douze-premier");
    expect(premier).toMatchObject({ memberShare: 100, value: null });
    expect(progress.find((p) => p.def.id === "douze-jours")?.value).toBe(3);
    // haut-fait du navigateur (PR 2) : pas de valeur
    expect(progress.find((p) => p.def.id === "anim-sonic")?.value).toBeNull();
  });
});
