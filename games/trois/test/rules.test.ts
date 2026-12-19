import { describe, expect, it } from "vitest";
import solutions from "../data/solutions.json";
import { WORD_LEN } from "../src/game";

describe("règles affichées", () => {
  it("aucun mot à trouver n'a deux fois la même lettre", () => {
    const doubles = (solutions as string[]).filter((w) => new Set(w).size !== WORD_LEN);
    expect(doubles).toEqual([]);
  });
});
