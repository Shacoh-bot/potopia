import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { creditDailyGame, DAILY_GAME_REASON, getBalance, parisDate } from "../src";

const USER = "user-1";
// 19/12 à midi à Paris, puis 20/12 à 00h10 à Paris (23h10 UTC le 19/12)
const NOON = new Date("2026-12-19T11:00:00Z");
const AFTER_MIDNIGHT = new Date("2026-12-19T23:10:00Z");

beforeEach(truncateTestDb);

describe("jeux du jour", () => {
  it("date de Paris", () => {
    expect(parisDate(NOON)).toBe("2026-12-19");
    expect(parisDate(AFTER_MIDNIGHT)).toBe("2026-12-20");
  });

  it("finir deux fois le même jeu du jour rapporte +100 une seule fois", async () => {
    const game = { userId: USER, game: "trois", date: "2026-12-19", number: 353 } as const;
    expect(await creditDailyGame(game, { now: NOON })).toBe(100);
    await creditDailyGame(game, { now: NOON });
    expect(await getBalance(USER)).toBe(100);
    const rows = await db.transaction.findMany({ where: { userId: USER } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reason: DAILY_GAME_REASON,
      ref: "trois:2026-12-19:353",
      idempotencyKey: "daily:trois:user-1:2026-12-19",
    });
  });

  it("les 3 jeux du jour rapportent +300", async () => {
    for (const game of ["douze", "trois", "pose"] as const) {
      await creditDailyGame({ userId: USER, game, date: "2026-12-19", number: 1 }, { now: NOON });
    }
    expect(await getBalance(USER)).toBe(300);
  });

  it("la partie de la veille finie après minuit ne rapporte rien", async () => {
    const late = { userId: USER, game: "trois", date: "2026-12-19", number: 353 } as const;
    expect(await creditDailyGame(late, { now: AFTER_MIDNIGHT })).toBe(0);
    expect(await getBalance(USER)).toBe(0);
    const today = { ...late, date: "2026-12-20", number: 354 };
    expect(await creditDailyGame(today, { now: AFTER_MIDNIGHT })).toBe(100);
    expect(await getBalance(USER)).toBe(100);
  });
});
