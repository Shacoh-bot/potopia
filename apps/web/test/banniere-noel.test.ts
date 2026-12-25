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
});
