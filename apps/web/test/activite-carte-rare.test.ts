import { describe, expect, it } from "vitest";
import { describeEvent } from "@/lib/activity";

/** Activité récente : qui a sorti quelle rareté, jamais le nom de la carte (règle du 19/12). */
describe("activité : carte rare tirée", () => {
  const line = (payload: Parameters<typeof describeEvent>[2]) =>
    describeEvent("tcg", "rare_card", payload);

  it("seulement la rareté : SR, SSR, Full art", () => {
    expect(line({ rarity: "ssr", fullArt: false, set: "S1" })).toBe("a sorti une SSR ✨");
    expect(line({ rarity: "sr", fullArt: false, set: "S1" })).toBe("a sorti une SR ✨");
    expect(line({ rarity: "common", fullArt: true, set: "S1" })).toBe("a sorti une Full art ✨");
    expect(line({ rarity: "ssr", fullArt: true, set: "S1" })).toBe("a sorti une Full art ✨");
  });

  it("lignes d'avant la règle (nom stocké) : le nom n'est jamais affiché", () => {
    for (const payload of [
      { cardId: "c1", name: "Bubu le pervers", rarity: "ssr", fullArt: false, set: "S1" },
      { cardId: "c2", name: "Bubu le pervers", rarity: "sr", fullArt: true, set: "S1" },
    ]) {
      expect(line(payload)).not.toContain("Bubu");
    }
  });
});
