import { listRecentEvents } from "@app/core";
import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { countEventBoosters, grantEventBooster } from "@app/tcg";
import { beforeEach, describe, expect, it } from "vitest";
import {
  EVENT_ID,
  finishRun,
  getTraineauState,
  maxPlausibleDistance,
  REWARD_DISTANCE,
  startRun,
  TraineauError,
} from "../src/index";

const ME = "user-me";
const OTHER = "user-other";
// pendant l'event (midi à Paris le 25/12) et après
const DURING = new Date("2026-12-25T11:00:00Z");
const AFTER = new Date("2027-01-03T11:00:00Z");

const later = (from: Date, seconds: number) => new Date(from.getTime() + seconds * 1000);

/** Joue une partie de `seconds` secondes finie à `distance` m. */
async function play(userId: string, distance: number, seconds: number, at = DURING) {
  const { runId } = await startRun({ userId }, { now: at });
  return finishRun({ userId, runId, distance }, { now: later(at, seconds) });
}

async function expectError(promise: Promise<unknown>, status: number): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(TraineauError);
  await expect(promise).rejects.toMatchObject({ status });
}

beforeEach(async () => {
  await truncateTestDb();
  await db.user.createMany({
    data: [
      { id: ME, name: "Moi", email: "me@example.test" },
      { id: OTHER, name: "Autre", email: "other@example.test" },
    ],
  });
});

describe("anti-triche", () => {
  it("refuse une distance impossible dans le temps écoulé depuis le départ", async () => {
    const { runId } = await startRun({ userId: ME }, { now: DURING });
    await expectError(
      finishRun({ userId: ME, runId, distance: REWARD_DISTANCE }, { now: later(DURING, 20) }),
      400,
    );
    // la partie n'est pas finie : elle peut encore l'être avec une distance plausible
    const ok = await finishRun(
      { userId: ME, runId, distance: maxPlausibleDistance(20) },
      { now: later(DURING, 20) },
    );
    expect(ok.distance).toBe(maxPlausibleDistance(20));
  });

  it("refuse une partie déjà finie, même avec deux fins simultanées", async () => {
    const { runId } = await startRun({ userId: ME }, { now: DURING });
    const end = { now: later(DURING, 30) };
    const results = await Promise.allSettled([
      finishRun({ userId: ME, runId, distance: 200 }, end),
      finishRun({ userId: ME, runId, distance: 250 }, end),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expectError(finishRun({ userId: ME, runId, distance: 100 }, end), 409);
  });

  it("refuse une partie trop vieille, inconnue ou d'un autre membre", async () => {
    const { runId } = await startRun({ userId: ME }, { now: DURING });
    await expectError(finishRun({ userId: OTHER, runId, distance: 10 }, { now: DURING }), 404);
    await expectError(finishRun({ userId: ME, runId: "nope", distance: 10 }, { now: DURING }), 404);
    await expectError(
      finishRun({ userId: ME, runId, distance: 10 }, { now: later(DURING, 16 * 60) }),
      409,
    );
  });
});

describe("boosters de l'event", () => {
  it("1 booster à la 1re partie finie, 1 de plus au 1er score ≥ seuil, jamais plus de 2", async () => {
    expect((await play(ME, 120, 15)).boostersWon).toBe(1);
    expect((await play(ME, 150, 15)).boostersWon).toBe(0);
    expect((await play(ME, REWARD_DISTANCE, 40)).boostersWon).toBe(1);
    expect((await play(ME, 900, 60)).boostersWon).toBe(0);
    expect(await countEventBoosters({ userId: ME, event: EVENT_ID })).toBe(2);
  });

  it("score ≥ seuil dès la 1re partie : les 2 boosters d'un coup", async () => {
    expect((await play(ME, 600, 45)).boostersWon).toBe(2);
  });

  it("plafond de 2 même avec des parties finies en parallèle", async () => {
    const runs = await Promise.all(
      Array.from({ length: 4 }, () => startRun({ userId: ME }, { now: DURING })),
    );
    const results = await Promise.allSettled(
      runs.map(({ runId }) =>
        finishRun({ userId: ME, runId, distance: 600 }, { now: later(DURING, 45) }),
      ),
    );
    const won = results.reduce(
      (n, r) => n + (r.status === "fulfilled" ? r.value.boostersWon : 0),
      0,
    );
    expect(won).toBeLessThanOrEqual(2);
    expect(await countEventBoosters({ userId: ME, event: EVENT_ID })).toBe(2);
  });

  it("unicité en base : deux dons simultanés du même rang n'en créent qu'un, rang 2 refusé", async () => {
    const granted = await Promise.all([
      grantEventBooster({ userId: ME, event: EVENT_ID, seq: 0 }),
      grantEventBooster({ userId: ME, event: EVENT_ID, seq: 0 }),
      grantEventBooster({ userId: ME, event: EVENT_ID, seq: 1 }),
      grantEventBooster({ userId: ME, event: EVENT_ID, seq: 1 }),
    ]);
    expect(granted.filter(Boolean)).toHaveLength(2);
    await expect(grantEventBooster({ userId: ME, event: EVENT_ID, seq: 2 })).rejects.toThrow();
    // la contrainte CHECK bloque aussi une écriture directe d'un 3e rang
    await expect(
      db.tcgBoosterCredit.create({ data: { userId: ME, kind: "EVENT", period: EVENT_ID, seq: 2 } }),
    ).rejects.toThrow();
    expect(await countEventBoosters({ userId: ME, event: EVENT_ID })).toBe(2);
  });

  it("après l'event : jeu jouable, aucun booster", async () => {
    const result = await play(ME, 700, 50, AFTER);
    expect(result.boostersWon).toBe(0);
    expect(await countEventBoosters({ userId: ME, event: EVENT_ID })).toBe(0);
    expect((await getTraineauState({ userId: ME }, { now: AFTER })).eventActive).toBe(false);
  });
});

describe("scores et activité", () => {
  it("une ligne d'activité par nouveau record (≥ 100 m), pas à chaque partie", async () => {
    await play(ME, 80, 8); // record mais trop court
    await play(ME, 300, 25); // record
    await play(ME, 200, 20); // pas un record
    await play(ME, 450, 35); // record
    const lines = (await listRecentEvents()).filter((e) => e.app === "traineau");
    expect(lines.map((e) => (e.payload as { distance: number }).distance).sort()).toEqual([
      300, 450,
    ]);
  });

  it("meilleurs scores : le record de chaque membre, du plus grand au plus petit", async () => {
    await play(ME, 300, 25);
    await play(ME, 450, 35);
    await play(OTHER, 600, 45);
    const state = await getTraineauState({ userId: ME }, { now: DURING });
    expect(state.best).toBe(450);
    expect(state.leaderboard.map((r) => [r.name, r.distance, r.me])).toEqual([
      ["Autre", 600, false],
      ["Moi", 450, true],
    ]);
  });
});
