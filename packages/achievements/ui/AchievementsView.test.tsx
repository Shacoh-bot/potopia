import { BRAND } from "@app/config/brand";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AchievementDef, AchievementProgressView, UnlockView } from "../src/types";
import { AchievementsView } from "./AchievementsView";
import { achievementRow, achievementTotals, groupByCategory, recentUnlockModels } from "./progress";
import { RecentUnlockDetail } from "./RecentUnlocks";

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

  it("caché non débloqué : ni nom, ni condition, ni paliers dans la ligne (rien à chercher)", () => {
    const row = achievementRow({
      ...(progress[1] as AchievementProgressView),
      def: def({ id: "secret", name: "Vrai nom", hidden: true, hint: "Cherche bien.", tiers }),
    });
    expect(row.tierNames).toEqual([]);
    expect(JSON.stringify(row)).not.toContain("Vrai nom");
    expect(JSON.stringify(row)).not.toContain("Palier 3");
  });

  it("recherche et filtre : champ, menu « Toutes » et nombre de résultats", () => {
    const html = renderToStaticMarkup(
      <AchievementsView progress={progress} recent={[]} coinsEarned={0} trackingStart={null} />,
    );
    expect(html).toContain('role="search"');
    expect(html).toContain('type="search"');
    expect(html).toContain(">Toutes</option>");
    expect(html).toContain(">Boosters</option>");
    expect(html).toContain("4 résultats");
  });

  it("interrupteur éteint : bandeau « pas encore démarrés » ; allumé : date de départ", () => {
    const off = renderToStaticMarkup(
      <AchievementsView progress={progress} recent={[]} coinsEarned={0} trackingStart={null} />,
    );
    expect(off).toContain(
      "Hauts-faits pas encore démarrés : rien n&#x27;est compté pour l&#x27;instant.",
    );
    expect(off).not.toContain("Compté à partir du");
    const on = renderToStaticMarkup(
      <AchievementsView
        progress={progress}
        recent={[]}
        coinsEarned={0}
        trackingStart="2026-12-14T10:00:00.000Z"
      />,
    );
    expect(on).toContain("Compté à partir du 14 décembre 2026");
    expect(on).not.toContain("pas encore démarrés");
  });
});

describe("derniers déblocages : détail au clic", () => {
  const unlock = (over: Partial<UnlockView>): UnlockView => ({
    unlockId: "u1",
    achievementId: "douze-jours",
    tier: 1,
    tierCount: 5,
    name: "Le Douzième Homme",
    tierName: "Palier 7",
    rank: "argent",
    hidden: false,
    unlockedAt: "2026-12-14T11:00:00.000Z",
    coins: 0,
    ...over,
  });
  const secret: AchievementProgressView = {
    def: def({
      id: "secret-x",
      name: "Vrai nom",
      condition: "Faire la chose secrète.",
      hidden: true,
    }),
    unlocked: [{ tier: 0, unlockedAt: "2026-12-14T12:00:00.000Z" }],
    value: null,
    memberShare: 0,
  };

  it("chaque ligne est un bouton qui ouvre une fenêtre de dialogue", () => {
    const html = renderToStaticMarkup(
      <AchievementsView
        progress={progress}
        recent={[unlock({})]}
        coinsEarned={0}
        trackingStart="2026-12-14T10:00:00.000Z"
      />,
    );
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*>/);
    expect(html).toContain("<dialog");
  });

  it("détail : nom, condition, palier k / n et son nom, date ; un caché débloqué en clair", () => {
    const [model] = recentUnlockModels([unlock({})], progress);
    if (!model) throw new Error("déblocage manquant");
    expect(model).toMatchObject({
      condition: "Finir une première journée.",
      tierLabel: "7 journées",
    });
    const html = renderToStaticMarkup(<RecentUnlockDetail unlock={model} />);
    expect(html).toContain("Le Douzième Homme");
    expect(html).toContain("Finir une première journée.");
    expect(html).toContain("2 / 5 · Palier 7");
    expect(html).toContain("(7 journées)");
    expect(html).toContain("14 décembre 2026");

    const [hidden] = recentUnlockModels(
      [
        unlock({
          achievementId: "secret-x",
          name: "Vrai nom",
          tier: 0,
          tierCount: 1,
          hidden: true,
          tierName: undefined,
        }),
      ],
      [secret],
    );
    if (!hidden) throw new Error("déblocage manquant");
    const secretHtml = renderToStaticMarkup(<RecentUnlockDetail unlock={hidden} />);
    expect(secretHtml).toContain("Vrai nom");
    expect(secretHtml).toContain("Faire la chose secrète.");
    expect(secretHtml).not.toContain("Palier");
  });
});
