import { writeFileSync } from "node:fs";
import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import {
  type CardRarityId,
  createCard,
  disenchantValue,
  drawMemberPack,
  ensureSet,
  MEMBER_ANTI_REPEAT,
  MEMBER_SLOTS,
  memberForced,
  openMemberBooster,
  setSetPublished,
  type CardLayout,
} from "../src/index";

/*
 * Ajout 11 du 19/12 : le tirage mesuré par le CHEMIN DE LA PROD, pas par la seule fonction de
 * tirage. Chaque paquet est ouvert par `openMemberBooster` sans option, exactement comme l'action
 * serveur `openMemberBoosterAction` (Math.random, paquet tiré d'avance en base, garanties lues au
 * journal, collection lue en base), au set de base tel qu'il est en prod le 19/12 : 19 C / 16 PC /
 * 12 R / 7 É / 5 L / 3 SR / 2 SSR = 64, dont Bubu le pervers (SR, avec Kanz l'énervé et Shacoh
 * muchacho, en full art seule : il sort comme une SR, sans tirage de version ; Bubulove, la
 * commune, a sa version normale). Mesure,
 * place par place : raretés, répétition avec le paquet précédent, doublons dans un paquet,
 * fréquence de chaque carte ; comparées aux réglages (`MEMBER_SLOTS`). 19/12 : anti-répétition
 * (aucun doublon dans un paquet, ≈ 14 % des paquets qui reprennent une carte du paquet d'avant),
 * cartes 4 et 5 revues, valeur moyenne d'un paquet désenchanté. Nombre de paquets :
 * `TIRAGE_PAQUETS` (1 000 en CI, 10 000 pour la mesure complète, ≈ 16 min en local).
 */

const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const N = Number(process.env.TIRAGE_PAQUETS ?? 1000);
const S1: [CardRarityId, number][] = [
  ["common", 19],
  ["uncommon", 16],
  ["rare", 12],
  ["epic", 7],
  ["legendary", 5],
  ["sr", 3],
  ["ssr", 2],
];
const RARE_FIRST = ["common", "uncommon", "rare", "epic", "legendary", "sr", "ssr"];

type Stats = {
  rarity: Record<string, number>[];
  repeats: number[];
  dupPacks: number;
  prevAny: number;
  coins: number;
  seen: Map<string, number>[];
};

function newStats(): Stats {
  return {
    rarity: MEMBER_SLOTS.map(() => ({})),
    repeats: MEMBER_SLOTS.map(() => 0),
    dupPacks: 0,
    prevAny: 0,
    coins: 0,
    seen: MEMBER_SLOTS.map(() => new Map()),
  };
}

type Got = { id: string; rarity: CardRarityId; version: CardLayout };

function add(stats: Stats, pack: Got[], prev: string[] | null) {
  if (prev && pack.some((c) => prev.includes(c.id))) stats.prevAny += 1;
  pack.forEach((c, i) => {
    stats.coins += disenchantValue(c.rarity, c.version);
    const r = stats.rarity[i] ?? {};
    r[c.rarity] = (r[c.rarity] ?? 0) + 1;
    if (prev?.[i] === c.id) stats.repeats[i] = (stats.repeats[i] ?? 0) + 1;
    stats.seen[i]?.set(c.id, (stats.seen[i]?.get(c.id) ?? 0) + 1);
  });
  if (new Set(pack.map((c) => c.id)).size < pack.length) stats.dupPacks += 1;
}

const pct = (n: number, d: number) => `${((100 * n) / d).toFixed(1)} %`;

function summary(label: string, s: Stats, n: number): string {
  const lines = s.rarity.map((r, i) => {
    const parts = RARE_FIRST.filter((k) => r[k]).map((k) => `${k} ${pct(r[k] ?? 0, n)}`);
    return `  carte ${i + 1} : ${parts.join(", ")} ; répétition ${pct(s.repeats[i] ?? 0, n - 1)}`;
  });
  return [
    `${label} (${n} paquets)`,
    ...lines,
    `  paquets avec doublon : ${pct(s.dupPacks, n)}`,
    `  paquets qui reprennent une carte du paquet d'avant : ${pct(s.prevAny, n - 1)}`,
    `  paquet entièrement désenchanté : ${(s.coins / n).toFixed(0)} PotoCoins en moyenne`,
  ].join("\n");
}

describe("tirage des membres par le chemin de la prod (openMemberBooster)", () => {
  const prod = newStats();
  const ref = newStats();
  const byRarity = new Map<string, string>();
  const fullArtOnlyIds = new Set<string>();
  let bubuId = "";
  let setId = "";

  beforeAll(async () => {
    await truncateTestDb();
    setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;
    await setSetPublished(ADMIN, { setCode: "S1", published: true });
    for (const [rarity, count] of S1) {
      for (let i = 0; i < count; i++) {
        // Bubu le pervers : SR en full art seule (comme en prod) ; les autres cartes, Bubulove
        // (commune) comprise, ont leur version normale
        const fullArtOnly = rarity === "sr" && i === 0;
        const card = await createCard(ADMIN, {
          type: "Créature",
          family: "Test",
          cost: 1,
          power: 1,
          name: `${rarity} ${i + 1}`,
          rarity,
          setId,
          hasNormal: !fullArtOnly,
          hasFullArt: true,
          layout: fullArtOnly ? "fullart" : "normal",
        });
        byRarity.set(card.id, rarity);
        if (fullArtOnly) {
          fullArtOnlyIds.add(card.id);
          bubuId = card.id;
        }
      }
    }
    await db.tcgBoosterCredit.createMany({
      data: Array.from({ length: N }, (_, i) => ({
        userId: MEMBER.id,
        kind: "PURCHASE" as const,
        period: `mesure-${i}`,
      })),
    });
    let prev: string[] | null = null;
    for (let k = 0; k < N; k++) {
      const { cards } = await openMemberBooster(MEMBER, { setCode: "S1" });
      add(
        prod,
        cards.map((c) => ({ id: c.id, rarity: c.rarity, version: c.layout })),
        prev,
      );
      prev = cards.map((c) => c.id);
    }
    // référence : la fonction de tirage seule, même set, 10 × plus de paquets
    const pool = [...byRarity].map(([id, rarity]) => ({
      id,
      rarity: rarity as CardRarityId,
      hasNormal: !fullArtOnlyIds.has(id),
      hasFullArt: true,
    }));
    const owned = new Map<string, Set<CardLayout>>();
    let sinceSr = 0;
    let sinceSsr = 0;
    prev = null;
    const last: string[][] = [];
    for (let k = 0; k < 10 * N; k++) {
      const recent = new Set(last.slice(-MEMBER_ANTI_REPEAT.recentPacks).flat());
      const pack = drawMemberPack(
        pool,
        memberForced(sinceSr, sinceSsr),
        owned,
        Math.random,
        recent,
      );
      add(ref, pack, prev);
      last.push(pack.map((c) => c.id));
      for (const c of pack) owned.set(c.id, (owned.get(c.id) ?? new Set()).add(c.version));
      sinceSr = pack.some((c) => c.rarity === "sr") ? 0 : sinceSr + 1;
      // comme le journal (`hasSsr`) : seule une SSR remet la garantie SSR à zéro
      sinceSsr = pack.some((c) => c.rarity === "ssr") ? 0 : sinceSsr + 1;
      prev = pack.map((c) => c.id);
    }
    // résumé lisible pour le compte rendu (`TIRAGE_RAPPORT=<fichier>`)
    const report = process.env.TIRAGE_RAPPORT;
    if (report) {
      writeFileSync(
        report,
        `${summary("CHEMIN PROD", prod, N)}\n${summary("FONCTION SEULE", ref, 10 * N)}\n`,
      );
    }
  }, 1_800_000);

  it("raretés de chaque place = réglages (carte 4 : rare 75 %, épique 18 %, légendaire 5,5 %)", () => {
    MEMBER_SLOTS.forEach((weights, i) => {
      const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
      for (const [rarity, w] of Object.entries(weights)) {
        // carte 5 : les garanties (SR au 20e paquet, SSR au 40e) déplacent les taux (SR ≈ 6 %,
        // SSR ≈ 2,5 %) : comparée à la fonction de tirage seule, garanties comprises
        const last = i === MEMBER_SLOTS.length - 1;
        const q = last ? (ref.rarity[i]?.[rarity] ?? 0) / (10 * N) : (w ?? 0) / total;
        const f = (prod.rarity[i]?.[rarity] ?? 0) / N;
        const tol = 5 * Math.sqrt((q * (1 - q)) / N) + (last ? 0.003 : 0);
        expect(Math.abs(f - q), `carte ${i + 1}, ${rarity} : ${f} vs ${q}`).toBeLessThan(tol);
      }
    });
  });

  it("répétitions avec le paquet précédent et doublons dans un paquet = fonction de tirage seule", () => {
    const tol = (p: number) => 5 * Math.sqrt((p * (1 - p)) / N) + 0.003;
    prod.repeats.forEach((r, i) => {
      const p = (ref.repeats[i] ?? 0) / (10 * N - 1);
      expect(Math.abs(r / (N - 1) - p), `carte ${i + 1}`).toBeLessThan(tol(p));
    });
    expect(prod.dupPacks).toBe(0);
    expect(ref.dupPacks).toBe(0);
    const p = ref.prevAny / (10 * N - 1);
    expect(Math.abs(prod.prevAny / (N - 1) - p)).toBeLessThan(tol(p));
    // proposition « Les deux » du simulateur : ≈ 14 % (37 % avant l'anti-répétition)
    expect(prod.prevAny / (N - 1)).toBeGreaterThan(0.1);
    expect(prod.prevAny / (N - 1)).toBeLessThan(0.18);
  });

  it("chaque carte non SR/SSR sort à sa fréquence, à chaque place", () => {
    MEMBER_SLOTS.forEach((weights, i) => {
      const total = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0);
      for (const [id, rarity] of byRarity) {
        if (rarity === "sr" || rarity === "ssr") continue;
        const n = S1.find(([r]) => r === rarity)?.[1] ?? 1;
        const q = ((weights as Record<string, number>)[rarity] ?? 0) / total / n;
        const f = (prod.seen[i]?.get(id) ?? 0) / N;
        expect(Math.abs(f - q), `carte ${i + 1}, ${rarity}`).toBeLessThan(
          5 * Math.sqrt((q * (1 - q)) / N) + 0.001,
        );
      }
    });
  });

  it("Bubu le pervers sort comme une SR (un tiers des SR), et seulement en full art", async () => {
    let sr = 0;
    let bubu = 0;
    for (const seen of prod.seen) {
      for (const [id, n] of seen) {
        if (byRarity.get(id) !== "sr") continue;
        sr += n;
        if (id === bubuId) bubu += n;
      }
    }
    expect(sr).toBeGreaterThan(0);
    const q = 1 / 3;
    expect(Math.abs(bubu / sr - q), `Bubu : ${bubu} sur ${sr} SR`).toBeLessThan(
      5 * Math.sqrt((q * (1 - q)) / sr),
    );
    // aucune version normale : la full art est la seule version possible
    const owned = await db.tcgOwnedCard.findMany({ where: { userId: MEMBER.id, cardId: bubuId } });
    expect(owned.reduce((a, o) => a + o.count, 0)).toBe(bubu);
    expect(owned.every((o) => o.version === "fullart")).toBe(true);
  });
});
