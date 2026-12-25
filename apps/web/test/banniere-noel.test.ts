import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EVENT_END } from "@app/traineau";
import { BANNIERE_NOEL_FIN, banniereNoelVisible } from "@/lib/banniere-noel";

describe("bannière de Noël", () => {
  it("reprend la fin de l'event HO! HO! HOP!", () => {
    expect(BANNIERE_NOEL_FIN).toBe(EVENT_END);
  });

  it("est visible jusqu'au 02/01/2027 inclus, heure de Paris", () => {
    expect(banniereNoelVisible(new Date("2026-12-25T10:00:00+01:00"), undefined)).toBe(true);
    expect(banniereNoelVisible(new Date("2027-01-02T23:59:59+01:00"), undefined)).toBe(true);
  });

  it("disparaît d'elle-même le 03/01/2027 à minuit, heure de Paris", () => {
    expect(banniereNoelVisible(new Date("2027-01-03T00:00:00+01:00"), undefined)).toBe(false);
    expect(banniereNoelVisible(new Date("2027-02-01T12:00:00+01:00"), undefined)).toBe(false);
  });

  it("reste fermée quand le membre l'a fermée", () => {
    expect(banniereNoelVisible(new Date("2026-12-26T12:00:00+01:00"), "ferme")).toBe(false);
    expect(banniereNoelVisible(new Date("2026-12-26T12:00:00+01:00"), "autre")).toBe(true);
  });

  it("a son fond, large et mobile, en 1x et 2x", () => {
    for (const nom of [
      "banniere-large.webp",
      "banniere-large-1x.webp",
      "banniere-mobile.webp",
      "banniere-mobile-1x.webp",
    ]) {
      const chemin = fileURLToPath(new URL(`../public/event/noel-2026/${nom}`, import.meta.url));
      expect(existsSync(chemin), nom).toBe(true);
    }
  });
});
