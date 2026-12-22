import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import type { OpenedCard } from "@app/tcg/ui";
import { beforeEach, describe, expect, it } from "vitest";
import { type Pack, withVictorySounds } from "@/app/(platform)/admin/boosters/pack";

// Données d'exemple : aucun vrai son ni vrai joueur (règle 6 de CLAUDE.md).
const ADMIN = { discordId: "100000000000000001", id: "joueur-admin" };
const MEMBER = { discordId: "100000000000000002", id: "joueur-membre" };

const card = (rarity: string): OpenedCard => ({
  id: `carte-${rarity}`,
  card: { rarity } as OpenedCard["card"],
  imageUrl: null,
});
const PACK: Pack = { setSize: 3, cards: [card("common"), card("sr"), card("ssr")] };

beforeEach(async () => {
  await truncateTestDb();
  // hauts-faits allumés (sinon aucun compteur ne bouge)
  const value = new Date(Date.now() - 60_000);
  await db.achievementMeta.upsert({
    where: { key: "tracking_start" },
    create: { key: "tracking_start", value },
    update: { value },
  });
  await db.tcgVictorySound.createMany({
    data: ["vic-a", "vic-b", "vic-c"].map((id, position) => ({
      id,
      title: `Son ${id}`,
      soundKey: `sounds/victory/${id}.mp3`,
      bytes: 8,
      position,
    })),
  });
});

async function recorded(userId: string) {
  const [heard, counters] = await Promise.all([
    db.tcgHeardVictorySound.count({ where: { userId } }),
    db.achievementCounter.count({ where: { userId, key: { startsWith: "victory-sound:" } } }),
  ]);
  return { heard, counters };
}

describe("sons de victoire : paquet d'essai admin et paquet de membre", () => {
  it("paquet d'essai admin : le son joue sur les SR/SSR, sans découverte ni écoute notées", async () => {
    const pack = await withVictorySounds(ADMIN, PACK, { record: false });
    expect(pack.cards.map((c) => Boolean(c.victorySoundUrl))).toEqual([false, true, true]);
    expect(await recorded(ADMIN.id)).toEqual({ heard: 0, counters: 0 });
  });

  it("paquet de membre : découvertes et écoutes (« Disque rayé ») notées", async () => {
    const pack = await withVictorySounds(MEMBER, PACK);
    expect(pack.cards.map((c) => Boolean(c.victorySoundUrl))).toEqual([false, true, true]);
    expect(await recorded(MEMBER.id)).toEqual({ heard: 2, counters: 2 });
  });
});
