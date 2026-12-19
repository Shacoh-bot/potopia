import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { credit, debit, getBalance } from "@app/economy";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/catalog";
import { evaluate, rewardCoins } from "../src/index";

/*
 * Rééquilibrage des hauts-faits du 19/12 : le SQL lancé à la main (sql/reequilibrage-2026-12-19.sql)
 * reprend le barème du catalogue, fait exactement ce qu'annonce la lecture (…-lecture.sql), ne passe
 * aucun solde sous 0 et refuse un second passage. Plus l'anti-boucle des hauts-faits de monnaie.
 */

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../sql/${name}`, import.meta.url)), "utf8");
const APPLY = read("reequilibrage-2026-12-19.sql");
const LECTURE = read("reequilibrage-2026-12-19-lecture.sql");

/** Joue le SQL comme psql : ses instructions, dans une transaction. */
const runApply = () =>
  db.$transaction(
    async (tx) => {
      const statements = APPLY.split(/;\s*$/m)
        .map((part) => part.replace(/^\s*--.*$/gm, "").trim())
        .filter((part) => part && part !== "BEGIN" && part !== "COMMIT");
      for (const statement of statements) await tx.$executeRawUnsafe(statement);
    },
    { timeout: 30_000 },
  );

type Ligne = {
  membre: string;
  recu_hauts_faits: number;
  cible_bareme_final: number;
  reprise: number;
  versement: number;
  solde_actuel: number;
  solde_apres: number;
  paliers_retires: string;
  deja_applique: boolean | null;
};
const runLecture = async (): Promise<Ligne[]> => {
  const select = LECTURE.slice(
    LECTURE.indexOf("BEGIN READ ONLY;") + 16,
    LECTURE.indexOf("ROLLBACK;"),
  )
    .trim()
    .replace(/;$/, "");
  return db.$queryRawUnsafe<Ligne[]>(select);
};

const coins = (id: string, tier: number) => {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) throw new Error(id);
  return rewardCoins(def, tier);
};

const USERS = ["user-a", "user-b", "user-c"] as const;

async function launchNow(): Promise<void> {
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  if (!row) throw new Error("heure de la base illisible");
  await db.achievementMeta.upsert({
    where: { key: "tracking_start" },
    create: { key: "tracking_start", value: row.now },
    update: { value: row.now },
  });
}

/** Palier débloqué au barème d'avant, payé (clé de l'ancien barème) ou non. */
async function oldUnlock(userId: string, achievementId: string, tier: number, paid?: number) {
  const unlock = await db.achievementUnlock.create({ data: { userId, achievementId, tier } });
  if (paid === undefined) return;
  const tx = await credit({
    userId,
    amount: paid,
    reason: "achievement",
    ref: unlock.id,
    idempotencyKey: `ach:${userId}:${achievementId}:${tier}`,
  });
  await db.achievementUnlock.update({ where: { id: unlock.id }, data: { rewardTxId: tx.id } });
}

beforeEach(async () => {
  await truncateTestDb();
  for (const [i, id] of USERS.entries()) {
    await db.user.create({
      data: {
        id,
        discordId: `10000000000000001${i}`,
        name: `Joueur 01${i}`,
        email: `joueur${i}@example.test`,
        emailVerified: true,
      },
    });
  }
});

describe("SQL du rééquilibrage", () => {
  it("recopie exactement le barème du catalogue ; la lecture a le même corps", () => {
    const inSql = new Map(
      [...APPLY.matchAll(/\('([a-z0-9-]+)', (\d+), (\d+), (\d+)\)/g)].map((m) => [
        `${m[1]}:${m[2]}`,
        `${m[3]}/${m[4]}`,
      ]),
    );
    const expected = new Map<string, string>();
    for (const def of ACHIEVEMENTS) {
      if (def.tiers.length === 0) expected.set(`${def.id}:0`, `1/${rewardCoins(def, 0)}`);
      def.tiers.forEach((t, i) =>
        expected.set(
          `${def.id}:${i}`,
          `${t.dynamic ? 999999 : t.threshold}/${rewardCoins(def, i)}`,
        ),
      );
    }
    expect(inSql).toEqual(expected);
    const body = APPLY.slice(
      APPLY.indexOf("WITH atteint AS") + 5,
      APPLY.indexOf("SELECT * FROM lignes;"),
    );
    expect(body.length).toBeGreaterThan(500);
    expect(LECTURE).toContain(body.trim());
    for (const row of APPLY.matchAll(/\('[a-z0-9-]+', \d+, \d+(?:, \d+)?\)/g)) {
      expect(LECTURE).toContain(row[0]);
    }
  });

  it("fait ce qu'annonce la lecture : reprise plafonnée au solde, paliers retirés, un seul passage", async () => {
    // A : boucle des pièces (Chasseur de primes 1 à 6) + douze-jours « 3 journées » + douze-premier
    const loop = [50, 100, 200, 300, 600, 1000];
    for (const [tier, amount] of loop.entries())
      await oldUnlock("user-a", "coins-gagnes", tier, amount);
    await oldUnlock("user-a", "douze-jours", 0, 50);
    await oldUnlock("user-a", "douze-premier", 0, 100);
    // B : rares 1 et 3 (nouveaux seuils 3 et 6 : seul le premier reste), puis un achat : solde 100
    await oldUnlock("user-b", "pose-premiere", 0, 100);
    await oldUnlock("user-b", "tcg-rares", 0, 200);
    await oldUnlock("user-b", "tcg-rares", 1, 400);
    await debit({
      userId: "user-b",
      amount: 600,
      reason: "Achat d'un booster",
      idempotencyKey: "b:1",
    });
    // C : palier jamais payé : ni cible ni reprise (un rattrapage le paiera au nouveau barème)
    await oldUnlock("user-c", "douze-premier", 0);

    const before = await runLecture();
    const byName = new Map(before.map((l) => [l.membre, l]));
    const a = byName.get("Joueur 010");
    const b = byName.get("Joueur 011");
    const cibleA = coins("douze-premier", 0);
    expect(a).toMatchObject({
      recu_hauts_faits: 2400,
      cible_bareme_final: cibleA,
      reprise: 2400 - cibleA,
      versement: 0,
      solde_actuel: 2400,
      solde_apres: cibleA,
      deja_applique: false,
    });
    expect(a?.paliers_retires).toBe(
      "coins-gagnes:0, coins-gagnes:1, coins-gagnes:2, coins-gagnes:3, coins-gagnes:4, coins-gagnes:5, douze-jours:0",
    );
    expect(b).toMatchObject({
      recu_hauts_faits: 700,
      cible_bareme_final: coins("pose-premiere", 0) + coins("tcg-rares", 0),
      reprise: 100, // plafonnée au solde
      solde_apres: 0,
      paliers_retires: "tcg-rares:1",
    });
    expect(byName.get("Joueur 012")).toMatchObject({
      recu_hauts_faits: 0,
      reprise: 0,
      solde_apres: 0,
    });
    const total = before.at(-1);
    expect(total?.membre).toBe("== TOTAL");
    expect(total?.reprise).toBe(2400 - cibleA + 100);

    await runApply();
    for (const line of before.slice(0, -1)) {
      const id = USERS[Number(line.membre.slice(-1))] ?? "";
      expect(await getBalance(id)).toBe(line.solde_apres);
    }
    const txA = await db.transaction.findUniqueOrThrow({
      where: { idempotencyKey: "ach-rebalance:user-a:2026-12-19" },
    });
    expect(txA).toMatchObject({ amount: -(2400 - cibleA), reason: "achievement_rebalance" });
    expect(await db.transaction.count({ where: { reason: "achievement_rebalance" } })).toBe(2);
    const left = await db.achievementUnlock.findMany({
      select: { userId: true, achievementId: true, tier: true },
      orderBy: [{ userId: "asc" }, { achievementId: "asc" }, { tier: "asc" }],
    });
    expect(left).toEqual([
      { userId: "user-a", achievementId: "douze-premier", tier: 0 },
      { userId: "user-b", achievementId: "pose-premiere", tier: 0 },
      { userId: "user-b", achievementId: "tcg-rares", tier: 0 },
      { userId: "user-c", achievementId: "douze-premier", tier: 0 },
    ]);

    // second passage : refusé, rien ne change
    await expect(runApply()).rejects.toThrow();
    expect(await getBalance("user-a")).toBe(cibleA);
    expect(await db.achievementUnlock.count()).toBe(4);
    expect((await runLecture())[0]?.deja_applique).toBe(true);
  });
});

describe("anti-boucle des hauts-faits de monnaie", () => {
  it("les pièces des hauts-faits ne font avancer aucun haut-fait de monnaie", async () => {
    await launchNow();
    await credit({
      userId: "user-a",
      amount: 5000,
      reason: "achievement",
      idempotencyKey: "ach:x",
    });
    await credit({
      userId: "user-a",
      amount: 5000,
      reason: "achievement_rebalance",
      idempotencyKey: "ach-rebalance:x",
    });
    const views = await evaluate("user-a", "all");
    expect(views.filter((v) => v.achievementId.startsWith("coins-"))).toEqual([]);

    // gains hors hauts-faits : premier sou + Tirelire 1 000 ; le désenchantement n'est pas « en jouant »
    await credit({
      userId: "user-a",
      amount: 1000,
      reason: "Désenchantement d'une carte",
      idempotencyKey: "dust:1",
    });
    const next = await evaluate("user-a", "all");
    const ids = next.map((v) => `${v.achievementId}:${v.tier}`);
    expect(ids).toContain("coins-premier:0");
    expect(ids).toContain("coins-solde:0");
    expect(ids.some((id) => id.startsWith("coins-gagnes"))).toBe(false);
    // ces petits montants (10 à 25) ne relancent pas la boucle au passage suivant
    expect(await evaluate("user-a", "all")).toEqual([]);
    expect(coins("coins-premier", 0)).toBe(10);
    expect(coins("coins-solde", 0)).toBe(25);
  });
});
