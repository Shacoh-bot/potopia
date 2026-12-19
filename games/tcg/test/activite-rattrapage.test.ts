import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import {
  CARD_RARITIES,
  createCard,
  ensureSet,
  giftBoosters,
  openMemberBooster,
  setSetPublished,
} from "../src/index";

/**
 * Rattrapage de l'activité récente (migration 20261219180000) : les SR, SSR et full art tirées
 * dans un vrai booster de membre ouvert avant #196 deviennent des lignes `tcg/rare_card`, à l'heure
 * de l'ouverture ; jamais un paquet de test ; une 2e exécution n'ajoute rien.
 */
const MIGRATION = fileURLToPath(
  new URL(
    "../../../packages/db/prisma/migrations/20261219180000_tcg_activite_rares_rattrapage/migration.sql",
    import.meta.url,
  ),
);
const SQL = readFileSync(MIGRATION, "utf8")
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n");

/** Générateur à graine (mulberry32), comme admin-gifts.test.ts : même graine, mêmes tirages. */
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

const rattrapage = (): Promise<number> => db.$executeRawUnsafe(SQL);
const rareEvents = () =>
  db.activityEvent.findMany({ where: { app: "tcg", type: "rare_card" }, orderBy: { id: "asc" } });

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;
// Ouverture de la SSR de Naellhan en prod : après la sortie (#191), avant #196.
const AVANT_196 = new Date("2026-12-18T23:23:54Z");

let setId = "";
const ids = { common: "", ssr: "", sr: "", fullArtOnly: "" };
let seq = 0;

/** Ouverture « d'avant #196 » telle qu'en base : liée à un booster de l'inventaire, sans activité. */
async function oldOpening(cardIds: string[], opts: { isTest?: boolean; credit?: boolean } = {}) {
  const opening = await db.tcgBoosterOpening.create({
    data: {
      userId: MEMBER.id,
      setId,
      cardIds,
      hasSsr: cardIds.includes(ids.ssr),
      isTest: opts.isTest ?? false,
      createdAt: AVANT_196,
    },
  });
  if (opts.credit ?? true) {
    await db.tcgBoosterCredit.create({
      data: {
        userId: MEMBER.id,
        kind: "PURCHASE",
        period: "2026-W51",
        seq: seq++,
        openedAt: AVANT_196,
        openingId: opening.id,
      },
    });
  }
  return opening;
}

beforeEach(async () => {
  await truncateTestDb();
  seq = 0;
  await db.user.createMany({
    data: [
      { id: ADMIN.id, discordId: ADMIN.discordId, name: "Admin", email: "admin@example.test" },
      { id: MEMBER.id, discordId: MEMBER.discordId, name: "Membre", email: "membre@example.test" },
    ],
  });
  setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
  const card = (name: string, rarity: "common" | "sr" | "ssr", fullArtOnly = false) =>
    createCard(ADMIN, {
      ...BASE,
      name,
      rarity,
      setId,
      hasNormal: !fullArtOnly,
      hasFullArt: fullArtOnly,
      layout: fullArtOnly ? "fullart" : "normal",
    });
  ids.common = (await card("Commune", "common")).id;
  ids.ssr = (await card("La SSR", "ssr")).id;
  ids.sr = (await card("La SR", "sr")).id;
  ids.fullArtOnly = (await card("Full art seule", "common", true)).id;
});

describe("rattrapage de l'activité récente (ouvertures d'avant #196)", () => {
  it("SSR et full art d'une ouverture d'avant #196 : une ligne chacune, à l'heure de l'ouverture", async () => {
    const opening = await oldOpening([ids.common, ids.ssr, ids.fullArtOnly, ids.common]);
    expect(await rattrapage()).toBe(2);
    const events = await rareEvents();
    expect(events.map((e) => e.userId)).toEqual([MEMBER.id, MEMBER.id]);
    expect(events.map((e) => e.createdAt.toISOString())).toEqual([
      AVANT_196.toISOString(),
      AVANT_196.toISOString(),
    ]);
    const payloads = events.map((e) => e.payload);
    expect(payloads).toEqual(
      expect.arrayContaining([
        {
          rarity: "ssr",
          fullArt: false,
          set: "S1",
          openingId: opening.id,
        },
        {
          rarity: "common",
          fullArt: true,
          set: "S1",
          openingId: opening.id,
        },
      ]),
    );
  });

  it("jamais le nom de la carte dans la ligne rattrapée", async () => {
    await oldOpening([ids.ssr]);
    await rattrapage();
    for (const e of await rareEvents()) {
      expect(e.payload).not.toHaveProperty("name");
      expect(e.payload).not.toHaveProperty("cardId");
      expect(JSON.stringify(e.payload)).not.toContain("La SSR");
    }
  });

  it("2e exécution : rien de plus", async () => {
    await oldOpening([ids.sr, ids.ssr]);
    expect(await rattrapage()).toBe(2);
    expect(await rattrapage()).toBe(0);
    expect(await rareEvents()).toHaveLength(2);
  });

  it("paquet de test (is_test) et ouverture de la page admin (sans booster) : rien", async () => {
    await oldOpening([ids.ssr], { isTest: true });
    await oldOpening([ids.ssr], { credit: false });
    expect(await rattrapage()).toBe(0);
    expect(await rareEvents()).toHaveLength(0);
  });

  it("ouverture d'avant la sortie des boosters (essais) : rien", async () => {
    const opening = await oldOpening([ids.ssr]);
    await db.tcgBoosterOpening.update({
      where: { id: opening.id },
      data: { createdAt: new Date("2026-12-18T20:00:00Z") },
    });
    expect(await rattrapage()).toBe(0);
  });

  it("ouvertures depuis #196 (lignes déjà écrites) : aucun doublon", async () => {
    // set à part, garni comme dans admin-gifts.test.ts (vrais tirages, graine 42 : des rares sortent)
    const s2 = (await ensureSet(ADMIN, { code: "S2", name: "Set ouvert" })).id;
    await setSetPublished(ADMIN, { setCode: "S2", published: true });
    for (const rarity of CARD_RARITIES) {
      for (let i = 0; i < 2; i++) {
        await createCard(ADMIN, {
          ...BASE,
          name: `${rarity} ${i + 1}`,
          rarity,
          setId: s2,
          hasNormal: true,
          hasFullArt: true,
          layout: "normal",
        });
      }
    }
    await giftBoosters({ actor: ADMIN, userId: MEMBER.id, count: 10 });
    const rnd = seeded(42);
    for (let i = 0; i < 10; i++) await openMemberBooster(MEMBER, { setCode: "S2" }, { rnd });
    const before = await rareEvents();
    expect(before.length).toBeGreaterThan(0);
    for (const e of before) expect((e.payload as { openingId?: string }).openingId).toBeTruthy();
    expect(await rattrapage()).toBe(0);
    expect(await rareEvents()).toHaveLength(before.length);
  });
});
