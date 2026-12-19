import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_COIN_MULTIPLIER,
  ACHIEVEMENT_COINS_ENABLED,
  ACHIEVEMENTS,
  achievementsVisible,
  getAchievement,
  RULES,
  rankOf,
  rewardCoins,
  SERVER_ACHIEVEMENTS,
} from "../src/index";

/** Les 21 idées refusées par l'utilisateur : jamais au catalogue codé. */
const REFUSED = `douze-matin pose-miroir morpion-serie goty-soirees jeux-nuit tcg-reverse tcg-effets
tcg-vhs tcg-vitrail tcg-or anim-tbc-off anim-maomao-off reglage-tout coins-wallet vote-design
abs-f5 abs-afk abs-scroll abs-curseur abs-hautsfaits meta-pionnier`.split(/\s+/);

describe("catalogue des hauts-faits", () => {
  it("contient les 169 hauts-faits retenus, sans les 21 refusés", () => {
    expect(ACHIEVEMENTS).toHaveLength(169);
    for (const id of REFUSED) expect(getAchievement(id)).toBeUndefined();
  });

  it("server ⇔ règle : chaque haut-fait évalué côté serveur a sa règle, et inversement", () => {
    const server = ACHIEVEMENTS.filter((d) => d.tracking === "server").map((d) => d.id);
    expect(server.sort()).toEqual(Object.keys(RULES).sort());
    expect(SERVER_ACHIEVEMENTS).toHaveLength(server.length);
    expect(server).toHaveLength(103);
    // toujours en pause : GOTY n'a ni vote pour un jeu ni gagnant de catégorie
    const paused = ACHIEVEMENTS.filter((d) => d.tracking === "paused").map((d) => d.id);
    expect(paused.sort()).toEqual(["goty-proposition", "goty-seul"]);
  });

  it("seuils extraits du texte des paliers", () => {
    const solde = getAchievement("coins-solde");
    expect(solde?.tiers.map((t) => t.threshold)).toEqual([
      50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000,
    ]);
    const sons = getAchievement("sons-distincts")?.tiers.at(-1);
    expect(sons).toMatchObject({ threshold: 0, dynamic: true, label: "tous les sons actifs" });
    expect(getAchievement("douze-jours")?.tiers[1]).toMatchObject({
      id: "douze-jours-7",
      threshold: 7,
      label: "7 journées",
    });
  });

  it("à revoir en fin de set, cachés, et nom de marque venu de BRAND", () => {
    expect(getAchievement("tcg-communes")?.reviewAtSetEnd).toBe(true);
    expect(getAchievement("tcg-total")?.reviewAtSetEnd).toBe(false);
    expect(getAchievement("douze-zero")?.hidden).toBe(true);
    const text = JSON.stringify(ACHIEVEMENTS);
    expect(text).not.toMatch(/\{(marque|monnaie|monnaies)\}/);
  });

  it("récompenses ouvertes (barème × 10) et drapeau d'affichage réservé aux admins", () => {
    expect(ACHIEVEMENT_COINS_ENABLED).toBe(true);
    expect(ACHIEVEMENT_COIN_MULTIPLIER).toBe(10);
    const premier = getAchievement("douze-premier");
    expect(premier && rewardCoins(premier, 0)).toBe((premier?.proposedCoins ?? 0) * 10);
    const before = process.env.ACHIEVEMENTS_OPEN;
    try {
      delete process.env.ACHIEVEMENTS_OPEN;
      expect(achievementsVisible({ isAdmin: false })).toBe(false);
      expect(achievementsVisible({ isAdmin: true })).toBe(true);
      process.env.ACHIEVEMENTS_OPEN = "1";
      expect(achievementsVisible({ isAdmin: false })).toBe(true);
      process.env.ACHIEVEMENTS_OPEN = "true";
      expect(achievementsVisible({ isAdmin: false })).toBe(false);
    } finally {
      if (before === undefined) delete process.env.ACHIEVEMENTS_OPEN;
      else process.env.ACHIEVEMENTS_OPEN = before;
    }
  });

  it("rang de l'icône d'après le barème proposé", () => {
    expect([5, 10, 11, 30, 31, 75, 76].map(rankOf)).toEqual([
      "bronze",
      "bronze",
      "argent",
      "argent",
      "or",
      "or",
      "platine",
    ]);
  });
});
