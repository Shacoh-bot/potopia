import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { getBalance } from "@app/economy";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/catalog";
import { bumpCounter, evaluate, rewardCoins, rewardKey } from "../src/index";

/*
 * Récompenses des hauts-faits (ouvertes le 19/12) : le palier débloqué crédite son barème dans la
 * même transaction, une seule fois, et la migration de rattrapage reprend le même barème.
 */

const MEMBER = { id: "user-member", discordId: "100000000000000002" };

async function launchNow(): Promise<void> {
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  if (!row) throw new Error("heure de la base illisible");
  const value = row.now;
  await db.achievementMeta.upsert({
    where: { key: "tracking_start" },
    create: { key: "tracking_start", value },
    update: { value },
  });
}

beforeEach(async () => {
  await truncateTestDb();
  await db.user.create({
    data: { ...MEMBER, name: "Joueur 002", email: "membre@example.test", emailVerified: true },
  });
});

describe("PotoCoins des hauts-faits", () => {
  it("verse le barème au déblocage, une seule fois", async () => {
    await launchNow();
    expect(await getBalance(MEMBER.id)).toBe(0);
    await bumpCounter({ userId: MEMBER.id, key: "avatar-phrase" });

    const views = await evaluate(MEMBER.id, "avatar");
    const phrase = views.find((v) => v.achievementId === "avatar-phrase");
    expect(phrase?.coins).toBe(50); // catalogue 5 × 10
    // le versement est un crédit : il débloque aussi des hauts-faits de monnaie, payés à leur tour
    expect(views.some((v) => v.achievementId === "coins-premier")).toBe(true);
    const rewards = views.reduce((sum, v) => sum + v.coins, 0);
    expect(await getBalance(MEMBER.id)).toBe(rewards);
    const txCount = await db.transaction.count({ where: { userId: MEMBER.id } });
    expect(txCount).toBe(views.filter((v) => v.coins > 0).length);

    const unlock = await db.achievementUnlock.findFirstOrThrow({
      where: { userId: MEMBER.id, achievementId: "avatar-phrase" },
    });
    const tx = await db.transaction.findUniqueOrThrow({
      where: { idempotencyKey: rewardKey(MEMBER.id, "avatar-phrase", 0) },
    });
    expect(unlock.rewardTxId).toBe(tx.id);
    expect(tx.amount).toBe(50);

    // rejouer (même déclencheur ou recalcul complet) ne verse rien de plus
    expect(await evaluate(MEMBER.id, "avatar")).toEqual([]);
    expect(await evaluate(MEMBER.id, "all")).toEqual([]);
    expect(await getBalance(MEMBER.id)).toBe(rewards);
    expect(await db.transaction.count({ where: { userId: MEMBER.id } })).toBe(txCount);
    expect(
      await db.transaction.count({
        where: { userId: MEMBER.id, idempotencyKey: rewardKey(MEMBER.id, "avatar-phrase", 0) },
      }),
    ).toBe(1);
  });

  it("hauts-faits éteints : aucun déblocage, aucune pièce", async () => {
    await bumpCounter({ userId: MEMBER.id, key: "avatar-phrase" });
    expect(await evaluate(MEMBER.id, "avatar")).toEqual([]);
    expect(await getBalance(MEMBER.id)).toBe(0);
  });
});

describe("migration de rattrapage", () => {
  const sql = readFileSync(
    fileURLToPath(
      new URL(
        "../../db/prisma/migrations/20261219120000_achievements_pieces/migration.sql",
        import.meta.url,
      ),
    ),
    "utf8",
  );

  /** Rejoue la migration comme Prisma : ses instructions, dans une transaction. */
  const runMigration = () =>
    db.$transaction(async (tx) => {
      const statements = sql
        .split(/;\s*$/m)
        .map((part) => part.replace(/^\s*--.*$/gm, "").trim())
        .filter((part) => part && part !== "BEGIN" && part !== "COMMIT");
      for (const statement of statements) await tx.$executeRawUnsafe(statement);
    });

  it("reprend exactement le barème versé par le code (catalogue × 10)", () => {
    const inSql = new Map(
      [...sql.matchAll(/\('([a-z0-9-]+)', (\d+), (\d+)\)/g)].map((m) => [
        `${m[1]}:${m[2]}`,
        Number(m[3]),
      ]),
    );
    const expected = new Map<string, number>();
    for (const def of ACHIEVEMENTS) {
      const tiers = def.tiers.length > 0 ? def.tiers.map((_, i) => i) : [0];
      for (const tier of tiers) {
        const coins = rewardCoins(def, tier);
        if (coins > 0) expected.set(`${def.id}:${tier}`, coins);
      }
    }
    expect(inSql).toEqual(expected);
  });

  it("verse les déblocages déjà faits, sans doublon au second passage", async () => {
    await launchNow();
    const unlock = await db.achievementUnlock.create({
      data: { userId: MEMBER.id, achievementId: "avatar-phrase", tier: 0 },
    });
    await runMigration();
    expect(await getBalance(MEMBER.id)).toBe(50);
    await runMigration();
    expect(await getBalance(MEMBER.id)).toBe(50);
    const row = await db.achievementUnlock.findUniqueOrThrow({ where: { id: unlock.id } });
    expect(row.rewardTxId).not.toBeNull();
  });
});
