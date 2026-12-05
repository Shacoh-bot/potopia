import { describe, expect, it } from "vitest";
import { p95, parseFxMode, shouldLighten, SLOW_P95_MS } from "@/components/fxMode";

describe("effets allégés (PC faible, E5)", () => {
  it("lit le réglage gardé, « auto » par défaut", () => {
    expect(parseFxMode("light")).toBe("light");
    expect(parseFxMode("full")).toBe("full");
    expect(parseFxMode(null)).toBe("auto");
    expect(parseFxMode("n'importe quoi")).toBe("auto");
  });

  it("p95 : 1 image sur 20 au-delà", () => {
    expect(p95([])).toBe(0);
    const fluide = Array.from({ length: 120 }, () => 16.7);
    expect(p95(fluide)).toBeCloseTo(16.7);
    // 10 % d'images à 50 ms : le p95 les voit
    const saccade = [
      ...Array.from({ length: 108 }, () => 16.7),
      ...Array.from({ length: 12 }, () => 50),
    ];
    expect(p95(saccade)).toBe(50);
    expect(p95(saccade) > SLOW_P95_MS).toBe(true);
    expect(p95(fluide) > SLOW_P95_MS).toBe(false);
  });

  it("le réglage forcé passe avant la mesure", () => {
    expect(shouldLighten("light", false)).toBe(true);
    expect(shouldLighten("full", true)).toBe(false);
    expect(shouldLighten("auto", true)).toBe(true);
    expect(shouldLighten("auto", false)).toBe(false);
    // tant que la mesure n'a pas eu lieu : effets complets
    expect(shouldLighten("auto", null)).toBe(false);
  });
});
