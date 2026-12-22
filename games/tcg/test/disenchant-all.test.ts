import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { getBalance, getHistory } from "@app/economy";
import { beforeEach, describe, expect, it } from "vitest";
import {
  type CardRarityId,
  createCard,
  disenchantAllDuplicates,
  disenchantValue,
  ensureSet,
  getDuplicatesSummary,
  setSetPublished,
  TcgShopError,
} from "../src/index";

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const BASE = { type: "Créature", family: "Test", cost: 1, power: 1 } as const;

let setId = "";
let draftId = "";

async function rejectsWith(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(TcgShopError);
  expect((error as TcgShopError).code).toBe(code);
}

async function card(rarity: CardRarityId, inSet = setId) {
  const created = await createCard(ADMIN, {
    ...BASE,
    name: `${rarity} ${Math.random().toString(36).slice(2, 7)}`,
    rarity,
    setId: inSet,
    hasNormal: true,
    hasFullArt: true,
    layout: "normal",
  });
  return created.id;
}

async function own(cardId: string, version: "normal" | "fullart", count: number) {
  await db.tcgOwnedCard.create({ data: { userId: MEMBER.id, cardId, version, count } });
}

async function counts() {
  const rows = await db.tcgOwnedCard.findMany({
    where: { userId: MEMBER.id },
    select: { cardId: true, version: true, count: true },
  });
  return new Map(rows.map((r) => [`${r.cardId}:${r.version}`, r.count]));
}

describe("tout désenchanter", () => {
  beforeEach(async () => {
    await truncateTestDb();
    await db.user.create({
      data: { id: MEMBER.id, name: "Membre", email: "membre@example.test" },
    });
    setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    await setSetPublished(ADMIN, { setCode: "S1", published: true });
    draftId = (await ensureSet(ADMIN, { code: "S2", name: "Brouillon" })).id;
  });

  it("doublons seulement, un exemplaire de chaque version gardé, total exact, une transaction", async () => {
    const common = await card("common");
    const legendary = await card("legendary");
    const single = await card("rare");
    const draft = await card("ssr", draftId);
    await own(common, "normal", 4); // 3 en trop
    await own(legendary, "normal", 1); // aucun
    await own(legendary, "fullart", 3); // 2 en trop, full art ×4
    await own(single, "normal", 1);
    await own(draft, "normal", 5); // set non publié : pas touché
    const total =
      3 * disenchantValue("common", "normal") + 2 * disenchantValue("legendary", "fullart");
    expect(total).toBe(3 * 20 + 2 * 2240);
    expect(await getDuplicatesSummary(MEMBER)).toEqual({ cards: 5, total });

    const done = await disenchantAllDuplicates(MEMBER, { expected: { cards: 5, total } });
    expect(done).toEqual({ cards: 5, total, balance: total });
    expect(await getBalance(MEMBER.id)).toBe(total);
    const after = await counts();
    expect(after.get(`${common}:normal`)).toBe(1);
    expect(after.get(`${legendary}:normal`)).toBe(1);
    expect(after.get(`${legendary}:fullart`)).toBe(1);
    expect(after.get(`${single}:normal`)).toBe(1);
    expect(after.get(`${draft}:normal`)).toBe(5);
    const ledger = (await getHistory(MEMBER.id)).items;
    expect(ledger.map((t) => [t.amount, t.reason])).toEqual([
      [total, "Désenchantement de 5 doublons"],
    ]);

    // second clic : plus rien, aucun crédit de plus
    expect(await getDuplicatesSummary(MEMBER)).toEqual({ cards: 0, total: 0 });
    await rejectsWith(disenchantAllDuplicates(MEMBER), "NO_DUPLICATE");
    expect(await getBalance(MEMBER.id)).toBe(total);
  });

  it("aucun doublon : rien ; confirmation périmée : refus sans rien toucher", async () => {
    const rare = await card("rare");
    await own(rare, "normal", 1);
    expect(await getDuplicatesSummary(MEMBER)).toEqual({ cards: 0, total: 0 });
    await rejectsWith(disenchantAllDuplicates(MEMBER), "NO_DUPLICATE");
    await db.tcgOwnedCard.update({
      where: { userId_cardId_version: { userId: MEMBER.id, cardId: rare, version: "normal" } },
      data: { count: 3 },
    });
    await rejectsWith(
      disenchantAllDuplicates(MEMBER, { expected: { cards: 1, total: 95 } }),
      "DUPLICATES_CHANGED",
    );
    expect((await counts()).get(`${rare}:normal`)).toBe(3);
    expect(await getBalance(MEMBER.id)).toBe(0);
  });
});
