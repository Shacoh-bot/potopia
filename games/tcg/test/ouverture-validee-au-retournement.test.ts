import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import {
  CARD_RARITIES,
  type CardRarityId,
  claimFreeBooster,
  createCard,
  ensureSet,
  getBoosterStatus,
  newCardFlags,
  openMemberBooster,
  packToken,
  prepareMemberBooster,
  setSetPublished,
  TcgShopError,
} from "../src/index";

/*
 * Ouverture d'un booster de membre validée au PREMIER retournement (22/12) : « Ouvrir » ne fait
 * que préparer (aucun effet en base, même paquet à chaque fois) ; la validation (`expect`) ouvre
 * ce paquet-là, une seule fois. « NEW » : carte (dans sa version) jamais eue avant.
 */

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;

/** Tout ce qu'une ouverture change en base pour le membre. */
async function snapshot() {
  const userId = MEMBER.id;
  const [credits, owned, history, openings, events] = await Promise.all([
    db.tcgBoosterCredit.findMany({ where: { userId }, orderBy: { id: "asc" } }),
    db.tcgOwnedCard.findMany({
      where: { userId },
      orderBy: [{ cardId: "asc" }, { version: "asc" }],
    }),
    db.tcgCardHistory.findMany({ where: { userId }, orderBy: [{ cardId: "asc" }] }),
    db.tcgBoosterOpening.count({ where: { userId } }),
    db.activityEvent.count({ where: { userId } }),
  ]);
  return { credits, owned, history, openings, events };
}

async function rejectsWith(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(TcgShopError);
  expect((error as TcgShopError).code).toBe(code);
}

describe("ouverture validée au premier retournement", () => {
  let setId = "";

  beforeEach(async () => {
    await truncateTestDb();
    await db.user.create({ data: { id: MEMBER.id, name: "Membre", email: "membre@example.test" } });
    setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    await setSetPublished(ADMIN, { setCode: "S1", published: true });
    for (const rarity of CARD_RARITIES as readonly CardRarityId[]) {
      for (let i = 0; i < 3; i++) {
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
    await claimFreeBooster(MEMBER, "DAILY");
  });

  it("préparer n'écrit rien (hors tirage d'avance) et rend toujours le même paquet", async () => {
    await prepareMemberBooster(MEMBER, { setCode: "S1" });
    const before = await snapshot();
    const first = await prepareMemberBooster(MEMBER, { setCode: "S1" });
    // « Fermer » sans retourner puis rouvrir : même paquet, rien de changé, booster toujours là
    const again = await prepareMemberBooster(MEMBER, { setCode: "S1" });
    expect(again.token).toBe(first.token);
    expect(first.token).toBe(packToken(first.cards));
    expect(first.cards).toHaveLength(5);
    expect(first.toOpen).toBe(1);
    expect(await snapshot()).toEqual(before);
    expect((await getBoosterStatus(MEMBER)).toOpen).toBe(1);
  });

  it("valider ouvre CE paquet une fois ; un 2e appel ne refait rien", async () => {
    const prep = await prepareMemberBooster(MEMBER, { setCode: "S1" });
    const opened = await openMemberBooster(MEMBER, { setCode: "S1", expect: prep.token });
    expect(opened.already).toBe(false);
    expect(packToken(opened.cards)).toBe(prep.token);
    expect(opened.toOpen).toBe(0);
    const after = await snapshot();
    expect(after.openings).toBe(1);
    expect(after.credits.every((c) => c.openedAt !== null)).toBe(true);
    const total = after.owned.reduce((n, o) => n + o.count, 0);
    expect(total).toBe(5);
    // réponse perdue, 2e appel : rien de plus en base, pas de refus
    const replay = await openMemberBooster(MEMBER, { setCode: "S1", expect: prep.token });
    expect(replay.already).toBe(true);
    expect(await snapshot()).toEqual(after);
  });

  it("paquet changé entre-temps : refus PACK_CHANGED, rien n'est ouvert", async () => {
    const prep = await prepareMemberBooster(MEMBER, { setCode: "S1" });
    const before = await snapshot();
    const other = prep.cards.map((c, i) => `${i === 0 ? "autre" : c.id}:normal`).join(",");
    await rejectsWith(openMemberBooster(MEMBER, { setCode: "S1", expect: other }), "PACK_CHANGED");
    expect(await snapshot()).toEqual(before);
  });

  it("NEW : carte jamais eue dans cette version (Alt Art comptée à part, désenchantée = déjà eue)", async () => {
    const cards = await db.tcgCard.findMany({ where: { setId }, take: 3, orderBy: { id: "asc" } });
    const [a, b, c] = cards.map((x) => x.id) as [string, string, string];
    await db.tcgOwnedCard.create({
      data: { userId: MEMBER.id, cardId: a, version: "normal", count: 1 },
    });
    // désenchantée : plus dans la collection, mais dans l'historique « obtenue un jour »
    await db.tcgCardHistory.create({
      data: { userId: MEMBER.id, cardId: b, version: "normal", totalObtained: 1 },
    });
    const flags = await newCardFlags(MEMBER.id, [
      { id: a, layout: "normal" },
      { id: a, layout: "fullart" },
      { id: b, layout: "normal" },
      { id: c, layout: "normal" },
    ]);
    expect(flags).toEqual([false, true, false, true]);
  });

  it("NEW du paquet préparé : avant ouverture tout est neuf, puis plus rien du paquet ouvert", async () => {
    const prep = await prepareMemberBooster(MEMBER, { setCode: "S1" });
    expect(prep.isNew.every(Boolean)).toBe(true);
    await openMemberBooster(MEMBER, { setCode: "S1", expect: prep.token });
    expect((await newCardFlags(MEMBER.id, prep.cards)).some(Boolean)).toBe(false);
  });
});
