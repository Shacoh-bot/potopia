import type { Card } from "@app/tcg";
import { describe, expect, it } from "vitest";
import { appSections, groupApps } from "@/components/Accueil";
import { memberSafeCard } from "@/lib/member-cards";

const app = (id: string) => ({ id });

describe("apps de l'accueil", () => {
  it("range les apps par catégorie (DAILY, VERSUS, le reste), dans l'ordre des catégories", () => {
    const apps = ["admin", "morpion", "trois", "ideas", "agents", "douze", "pose", "goty"].map(app);
    expect(groupApps(apps).map((g) => g.map((a) => a.id))).toEqual([
      ["trois", "douze", "pose"],
      ["agents", "morpion"],
      ["goty", "ideas", "admin"],
    ]);
  });

  it("une app sans catégorie rejoint le dernier groupe ; le vote des cartes et les groupes vides disparaissent", () => {
    const apps = ["cards", "nouvelle", "trois", "ideas"].map(app);
    expect(groupApps(apps).map((g) => g.map((a) => a.id))).toEqual([
      ["trois"],
      ["ideas", "nouvelle"],
    ]);
  });

  it("chaque groupe garde son titre de section (DAILY, VERSUS, APPS)", () => {
    const apps = ["trois", "morpion", "goty"].map(app);
    expect(appSections(apps).map((s) => s.title)).toEqual(["DAILY", "VERSUS", "APPS"]);
    expect(appSections(["agents", "ideas"].map(app)).map((s) => s.title)).toEqual([
      "VERSUS",
      "APPS",
    ]);
  });
});

describe("cartes envoyées à un membre", () => {
  it("n'emportent ni la note d'admin ni le lien vers l'idée", () => {
    const card = { id: "c1", name: "Carte", adminNote: "Doublon de 12", ideaId: "idee-1" } as Card;
    expect(memberSafeCard(card)).toMatchObject({ id: "c1", adminNote: null, ideaId: null });
  });
});
