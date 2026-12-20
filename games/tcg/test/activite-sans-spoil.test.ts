import { listRecentEvents } from "@app/core";
import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CARD_RARITIES,
  createCard,
  ensureSet,
  giftBoosters,
  openMemberBooster,
  RARE_REVEAL_DELAY_MS,
  revealRareCards,
  setSetPublished,
} from "../src/index";

/**
 * Pas de spoil (règle de l'utilisateur, 20/12) : une sortie rare n'entre dans l'activité récente
 * qu'une fois l'écran d'ouverture quitté (`revealRareCards`, ouverture suivante), ou après
 * `RARE_REVEAL_DELAY_MS` si le joueur ferme l'onglet net. Aucune ligne perdue.
 */
const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;

/** Générateur à graine (mulberry32), comme admin-gifts.test.ts. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rareCount = () => db.activityEvent.count({ where: { app: "tcg", type: "rare_card" } });
const visibleRares = async () =>
  (await listRecentEvents(50)).filter((e) => e.app === "tcg" && e.type === "rare_card").length;

/** Ouvre des paquets jusqu'à une sortie rare (graine fixe : arrive vite). */
async function openUntilRare(rnd: () => number): Promise<void> {
  for (let i = 0; i < 20 && (await rareCount()) === 0; i++) {
    await openMemberBooster(MEMBER, { setCode: "S1" }, { rnd });
  }
  expect(await rareCount()).toBeGreaterThan(0);
}

beforeEach(async () => {
  await truncateTestDb();
  await db.user.createMany({
    data: [
      { id: ADMIN.id, discordId: ADMIN.discordId, name: "Admin", email: "admin@example.test" },
      { id: MEMBER.id, discordId: MEMBER.discordId, name: "Membre", email: "membre@example.test" },
    ],
  });
  const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set ouvert" })).id;
  await setSetPublished(ADMIN, { setCode: "S1", published: true });
  for (const rarity of CARD_RARITIES) {
    for (let i = 0; i < 2; i++) {
      await createCard(ADMIN, {
        ...BASE,
        name: `${rarity} ${i + 1}`,
        rarity,
        setId,
        hasNormal: true,
        hasFullArt: true,
        layout: "normal",
      });
    }
  }
  await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 30 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("activité récente sans spoil pendant l'ouverture d'un booster", () => {
  it("pendant l'ouverture : ligne retenue ; écran quitté : visible pour tous", async () => {
    await openUntilRare(seeded(42));
    expect(await visibleRares()).toBe(0);
    await revealRareCards(MEMBER);
    expect(await visibleRares()).toBe(await rareCount());
  });

  it("ouverture suivante : les sorties du paquet d'avant deviennent visibles", async () => {
    await openUntilRare(seeded(42));
    const first = await rareCount();
    await openMemberBooster(MEMBER, { setCode: "S1" }, { rnd: seeded(7) });
    expect(await visibleRares()).toBe(first);
  });

  it("onglet fermé sans sortie propre : visible après le délai, aucune ligne perdue", async () => {
    await openUntilRare(seeded(42));
    expect(await visibleRares()).toBe(0);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + RARE_REVEAL_DELAY_MS + 1000);
    expect(await visibleRares()).toBe(await rareCount());
  });
});
