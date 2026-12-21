import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { credit } from "@app/economy";
import { beforeEach, describe, expect, it } from "vitest";
import { recentUnlocks } from "../src/index";

beforeEach(async () => {
  await truncateTestDb();
  await db.user.create({
    data: {
      id: "user-a",
      discordId: "100000000000000010",
      name: "Joueur 010",
      email: "joueur0@example.test",
      emailVerified: true,
    },
  });
});

describe("historique des hauts-faits", () => {
  it("pièces = montant de la transaction liée (ancien barème compris), chiffre du palier", async () => {
    // palier payé à l'ancien barème (clé ach:…) : montant différent du barème actuel
    const old = await db.achievementUnlock.create({
      data: { userId: "user-a", achievementId: "douze-jours", tier: 0 },
    });
    const tx = await credit({
      userId: "user-a",
      amount: 37,
      reason: "achievement",
      ref: old.id,
      idempotencyKey: `ach:user-a:douze-jours:0`,
    });
    await db.achievementUnlock.update({ where: { id: old.id }, data: { rewardTxId: tx.id } });
    // palier sans transaction liée : 0 pièce affichée
    await db.achievementUnlock.create({
      data: { userId: "user-a", achievementId: "douze-jours", tier: 1 },
    });

    const recent = await recentUnlocks("user-a", 5);
    const byTier = new Map(recent.map((u) => [u.tier, u]));
    expect(byTier.get(0)?.coins).toBe(37);
    expect(byTier.get(0)?.description).toBe("Finir 7 journées complètes de DOUZE.");
    expect(byTier.get(1)?.coins).toBe(0);
    expect(byTier.get(1)?.description).toBe("Finir 15 journées complètes de DOUZE.");
  });
});
