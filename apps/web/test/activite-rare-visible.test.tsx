import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ActivityFeed, type ActivityItem } from "@app/core/ui";
import { lineOf } from "@/lib/activity";

vi.mock("@app/ui", () => ({ Avatar: () => null }));

/** Activité récente : les SR, SSR et Full art ressortent (choix B du 19/12), sans nom de carte. */
describe("activité : ligne de carte très rare", () => {
  const at = new Date("2026-12-19T20:00:00Z");
  const item = (id: string, payload: Parameters<typeof lineOf>[2]): ActivityItem => ({
    id,
    user: { name: "Naellhan", image: null },
    ...lineOf("tcg", "rare_card", payload),
    href: "/potodex?set=S1",
    createdAt: at,
  });

  it("donne la rareté de la ligne : SR, SSR, Full art", () => {
    expect(lineOf("tcg", "rare_card", { rarity: "sr" }).rare).toBe("sr");
    expect(lineOf("tcg", "rare_card", { rarity: "SSR" }).rare).toBe("ssr");
    expect(lineOf("tcg", "rare_card", { rarity: "common", fullArt: true }).rare).toBe("fullart");
    expect(lineOf("trois", "day_completed", { found: 3 }).rare).toBeUndefined();
  });

  it("affiche la classe et le badge de la rareté, l'heure, jamais le nom de la carte", () => {
    const html = renderToStaticMarkup(
      <ActivityFeed
        fill
        compact
        items={[
          item("1", { rarity: "sr", name: "Bubu le pervers", cardId: "c1", set: "S1" }),
          item("2", { rarity: "ssr", name: "Bubu le pervers", set: "S1" }),
          item("3", { rarity: "r", fullArt: true, name: "Bubu le pervers", set: "S1" }),
          {
            id: "4",
            user: { name: "Kanz" },
            text: "a fini TROIS #353",
            createdAt: at,
          } as ActivityItem,
        ]}
      />,
    );
    expect(html).not.toContain("Bubu");
    for (const [kind, label] of [
      ["sr", "SR"],
      ["ssr", "SSR"],
      ["fullart", "Full art"],
    ]) {
      expect(html).toMatch(
        new RegExp(`activity-rare--${kind}"[^]*?activity-rare__badge[^>]*>${label}<`),
      );
    }
    expect(html.match(/class="activity-rare /g)).toHaveLength(3);
    expect(html.match(/<time /g)).toHaveLength(4);
    expect(html).toContain("a fini TROIS #353");
  });
});
