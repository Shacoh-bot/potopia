import { BRAND } from "@app/config/brand";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AchievementDef, AchievementProgressView } from "../src/types";
import { AchievementsView } from "./AchievementsView";
import { achievementRow, achievementTotals, groupByCategory } from "./progress";

function def(over: Partial<AchievementDef>): AchievementDef {
  return {
    id: "douze-premier",
    category: "Jeu : DOUZE",
    name: "Douze-moi ta main",
    condition: "Finir une première journée.",
    hidden: false,
    proposedCoins: 10,
    tiers: [],
    reviewAtSetEnd: false,
    tracking: "server",
    ...over,
  };
}

const tiers = [3, 7, 12, 15, 30].map((n, k) => ({
  id: `douze-jours-${n}`,
  name: `Palier ${n}`,
  threshold: n,
  label: `${n} journées`,
  proposedCoins: [5, 15, 25, 30, 50][k] ?? 5,
}));

const progress: AchievementProgressView[] = [
  {
    def: def({ id: "douze-jours", name: "Le Douzième Homme", tiers }),
    unlocked: [
      { tier: 0, unlockedAt: "2026-12-13T10:00:00.000Z" },
      { tier: 1, unlockedAt: "2026-12-13T11:00:00.000Z" },
      { tier: 2, unlockedAt: "2026-12-13T12:00:00.000Z" },
    ],
    value: 12,
    memberShare: 40,
  },
  {
    def: def({ id: "secret", name: "Vrai nom", hidden: true, hint: "Cherche bien." }),
    unlocked: [],
    value: null,
    memberShare: 0,
  },
  {
    def: def({ id: "tcg-x", category: "Boosters", tracking: "client", reviewAtSetEnd: true }),
    unlocked: [],
    value: null,
    memberShare: 0,
  },
  {
    def: def({ id: "coins-solde", category: "Boosters", tracking: "paused" }),
    unlocked: [],
    value: null,
    memberShare: 0,
  },
];

describe("page « Mes hauts-faits »", () => {
  it("palier : 3 / 5, rang du plus haut palier, prochain seuil avec la valeur actuelle", () => {
    const row = achievementRow(progress[0] as AchievementProgressView);
    expect(row).toMatchObject({ unlockedCount: 3, tierCount: 5, tier: 2, rank: "argent" });
    expect(row.next).toBe("Prochain palier : 15 journées (12 pour l'instant)");
    expect(row.locked).toBe(false);
  });

  it("caché non débloqué : « ??? » et son indice, jamais son nom ni sa condition", () => {
    const row = achievementRow(progress[1] as AchievementProgressView);
    expect(row).toMatchObject({ name: "???", description: "Cherche bien.", hiddenLocked: true });
  });

  it("états : « Bientôt » (navigateur), « En pause », « À revoir à la fin du set »", () => {
    expect(achievementRow(progress[2] as AchievementProgressView).status).toBe("Bientôt");
    expect(achievementRow(progress[3] as AchievementProgressView).status).toBe("En pause");
    const html = renderToStaticMarkup(
      <AchievementsView progress={progress} recent={[]} coinsEarned={0} trackingStart={null} />,
    );
    expect(html).toContain("Bientôt");
    expect(html).toContain("En pause");
    expect(html).toContain("À revoir à la fin du set");
    expect(html).toContain("???");
    expect(html).not.toContain("Vrai nom");
    expect(html).toContain(`${BRAND.currency.plural} gagnés : 0`);
  });

  it("groupes par catégorie dans l'ordre du catalogue, totaux", () => {
    const groups = groupByCategory(progress);
    expect(groups.map((g) => [g.category, g.rows.length, g.unlocked])).toEqual([
      ["Jeu : DOUZE", 2, 1],
      ["Boosters", 2, 0],
    ]);
    expect(achievementTotals(progress)).toEqual({
      achievements: 1,
      achievementsTotal: 4,
      tiers: 3,
      tiersTotal: 8,
    });
  });
});
