import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/catalog";
import { conditionText, describedTier, shortCondition } from "../src/describe";
import type { AchievementProgressView } from "../src/types";
import { achievementRow, recentUnlockModels } from "./progress";
import { toastText } from "./toast-queue";

/** « N » isolé (seuil non remplacé) ou gabarit `{n}` resté tel quel. */
const LEFTOVER = /\{n\}|(?<![\p{L}\p{N}])N(?![\p{L}\p{N}])/u;

const def = (id: string) => {
  const found = ACHIEVEMENTS.find((a) => a.id === id);
  if (!found) throw new Error(id);
  return found;
};

const view = (id: string, unlocked: number[]): AchievementProgressView => ({
  def: def(id),
  unlocked: unlocked.map((tier) => ({ tier, unlockedAt: "2026-12-20T10:00:00.000Z" })),
  value: null,
  memberShare: 0,
});

describe("chiffre exact des hauts-faits (plus de « N »)", () => {
  it("aucun « N » dans un texte rendu, pour chaque palier de tout le catalogue", () => {
    for (const a of ACHIEVEMENTS) {
      const ranks = a.tiers.length > 0 ? a.tiers.map((_, k) => k) : [0];
      for (const tier of ranks) {
        const text = conditionText(a, tier);
        expect(text, `${a.id} palier ${tier}`).not.toMatch(LEFTOVER);
        expect(shortCondition(text)).not.toMatch(LEFTOVER);
      }
      if (a.hint) expect(a.hint, a.id).not.toMatch(LEFTOVER);
      // page : verrouillé, à moitié, fini
      for (const unlocked of [[], [0], ranks]) {
        const row = achievementRow(view(a.id, unlocked));
        expect(row.description, a.id).not.toMatch(LEFTOVER);
        expect(row.next ?? "", a.id).not.toMatch(LEFTOVER);
      }
    }
  });

  it("donne le seuil du palier concerné", () => {
    const rares = def("tcg-rares");
    const first = rares.tiers[0]?.threshold;
    const second = rares.tiers[1]?.threshold;
    expect(conditionText(rares, 0)).toContain(`Avoir obtenu ${first} cartes Rares`);
    expect(conditionText(rares, 1)).toContain(`Avoir obtenu ${second} cartes Rares`);
    expect(conditionText(def("douze-jours"), 1)).toBe("Finir 15 journées complètes de DOUZE.");
    // palier dynamique : « tous les … »
    const sons = def("sons-distincts");
    expect(conditionText(sons, sons.tiers.length - 1)).toMatch(/^Entendre tous les sons/);
  });

  it("page : le prochain palier, ou le plus haut quand tout est débloqué", () => {
    const douze = def("douze-jours");
    expect(describedTier(douze, [])).toBe(0);
    expect(describedTier(douze, [0, 1])).toBe(2);
    expect(
      describedTier(
        douze,
        douze.tiers.map((_, k) => k),
      ),
    ).toBe(douze.tiers.length - 1);
    expect(achievementRow(view("douze-jours", [0])).description).toBe(
      "Finir 15 journées complètes de DOUZE.",
    );
  });

  it("historique et toast : chiffre du palier obtenu et pièces versées", () => {
    const unlock = {
      unlockId: "u1",
      achievementId: "douze-jours",
      tier: 0,
      tierCount: def("douze-jours").tiers.length,
      name: def("douze-jours").name,
      rank: "bronze" as const,
      hidden: false,
      unlockedAt: "2026-12-20T10:00:00.000Z",
      coins: 37,
      description: conditionText(def("douze-jours"), 0),
    };
    const [model] = recentUnlockModels([unlock], [view("douze-jours", [0])]);
    expect(model?.condition).toBe("Finir 7 journées complètes de DOUZE.");
    expect(model?.summary).toMatch(/^Finir 7 journées complètes de DOUZE · \+37 /);
    expect(toastText(unlock).detail).toBe("Finir 7 journées complètes de DOUZE");
    expect(toastText({ ...unlock, hidden: true }).detail).toBeNull();
    const [unpaid] = recentUnlockModels([{ ...unlock, coins: 0 }], [view("douze-jours", [0])]);
    expect(unpaid?.summary).toBe("Finir 7 journées complètes de DOUZE");
  });
});
