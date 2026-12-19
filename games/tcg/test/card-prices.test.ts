import { describe, expect, it } from "vitest";
import { CARD_PRICES } from "../src/index";

/* Prix d'achat d'une carte manquante (version normale) : barème C choisi le 19/12. */
describe("CARD_PRICES", () => {
  it("donne les 7 prix du barème C, du moins cher (commune) au plus cher (SSR)", () => {
    expect(CARD_PRICES).toEqual({
      common: 2_000,
      uncommon: 4_000,
      rare: 6_000,
      epic: 10_000,
      legendary: 20_000,
      sr: 40_000,
      ssr: 80_000,
    });
  });
});
