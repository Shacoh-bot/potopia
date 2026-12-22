import type { AchievementDef } from "@app/achievements";
import { describe, expect, it } from "vitest";
import { describeTransaction } from "@/lib/transaction-label";

const catalog = [
  {
    id: "douze-jours",
    name: "Le Douzième Homme",
    tiers: [{ name: "Échauffement" }, { name: "Une semaine douze" }],
  },
  { id: "douze-premier", name: "Douze-moi ta main", tiers: [] },
] as unknown as AchievementDef[];

const line = (reason: string, over: Partial<Parameters<typeof describeTransaction>[0]> = {}) =>
  describeTransaction(
    { amount: 10, reason, idempotencyKey: "k:1", actorId: null, ...over },
    catalog,
  );

describe("describeTransaction (historique /wallet)", () => {
  it("haut-fait à paliers : nom + palier, lien ancré", () => {
    expect(line("achievement", { idempotencyKey: "ach:v2:u1:douze-jours:1" })).toEqual({
      label: "Haut-fait : Le Douzième Homme — Une semaine douze",
      href: "/hauts-faits#hf-douze-jours",
    });
    // clé de l'ancien barème : rangs changés le 19/12, nom du haut-fait seul
    expect(line("achievement", { idempotencyKey: "ach:u1:douze-jours:1" })).toEqual({
      label: "Haut-fait : Le Douzième Homme",
      href: "/hauts-faits#hf-douze-jours",
    });
  });
  it("rééquilibrage des hauts-faits du 19/12 : libellé clair, reprise comme complément", () => {
    const rebalance = { idempotencyKey: "ach-rebalance:u1:2026-12-19" };
    expect(line("achievement_rebalance", { ...rebalance, amount: -300 })).toEqual({
      label: "Rééquilibrage des hauts-faits",
      href: "/hauts-faits",
    });
    expect(line("achievement_rebalance", rebalance).label).toBe("Rééquilibrage des hauts-faits");
  });
  it("haut-fait simple : nom seul ; haut-fait inconnu : libellé générique", () => {
    expect(line("achievement", { idempotencyKey: "ach:u1:douze-premier:0" }).label).toBe(
      "Haut-fait : Douze-moi ta main",
    );
    expect(line("achievement", { idempotencyKey: "ach:u1:disparu:0" })).toEqual({
      label: "Haut-fait débloqué",
      href: "/hauts-faits",
    });
  });
  it("achat de booster, fabrication, désenchantement", () => {
    expect(line("Achat d'un booster", { amount: -100 })).toEqual({
      label: "Achat d'un booster",
      href: "/boosters",
    });
    expect(line("Achat d'une carte manquante", { amount: -50 })).toEqual({
      label: "Fabrication d'une carte manquante",
      href: "/potodex",
    });
    expect(line("Désenchantement d'une carte")).toEqual({
      label: "Désenchantement d'une carte",
      href: "/potodex",
    });
  });
  it("tout désenchanter : nombre de doublons gardé, lien vers le Potodex", () => {
    expect(line("Désenchantement de 23 doublons")).toEqual({
      label: "Désenchantement de 23 doublons",
      href: "/potodex",
    });
    expect(line("Désenchantement d'un doublon").href).toBe("/potodex");
  });

  it("cadeau et reprise d'un admin : motif gardé, sans lien", () => {
    expect(line("Bravo pour le tournoi", { actorId: "adm" })).toEqual({
      label: "Cadeau d'un admin : Bravo pour le tournoi",
    });
    expect(line("Erreur", { amount: -5, idempotencyKey: "admin:x" }).label).toBe(
      "Reprise par un admin : Erreur",
    );
  });
  it("type inconnu : libellé générique, jamais le code brut", () => {
    const gain = line("mystery_code");
    expect(gain.label).toMatch(/^Gain de /);
    expect(gain.label).not.toContain("mystery_code");
    expect(gain.href).toBeUndefined();
    expect(line("mystery_code", { amount: -1 }).label).toMatch(/^Dépense de /);
  });
});

describe("jeux du jour", () => {
  const line = (idempotencyKey: string) => ({
    amount: 100,
    reason: "daily_game",
    idempotencyKey,
    actorId: null,
  });

  it("nomme le jeu, avec un lien vers la page du jeu", () => {
    expect(describeTransaction(line("daily:trois:user-1:2026-12-19"), catalog)).toEqual({
      label: "Jeu du jour terminé : TROIS",
      href: "/trois",
    });
    expect(describeTransaction(line("daily:pose:user-1:2026-12-20"), catalog).label).toBe(
      "Jeu du jour terminé : Pose JoJo",
    );
  });

  it("DOUZE : lien vers /douze", () => {
    expect(describeTransaction(line("daily:douze:user-1:2026-12-19"), catalog)).toEqual({
      label: "Jeu du jour terminé : DOUZE",
      href: "/douze",
    });
  });

  it("clé inconnue : libellé générique", () => {
    expect(describeTransaction(line("autre"), catalog)).toEqual({ label: "Jeu du jour terminé" });
  });
});
