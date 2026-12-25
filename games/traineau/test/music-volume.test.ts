import { describe, expect, it } from "vitest";
import { MUSIC_FACTOR, musicVolume } from "../ui/music-volume";

describe("musique de HO! HO! HOP! : volume du site", () => {
  it("suit le niveau du site, réduit du facteur musique", () => {
    expect(musicVolume({ level: 1, muted: false })).toBeCloseTo(MUSIC_FACTOR);
    expect(musicVolume({ level: 0.02, muted: false })).toBeCloseTo(0.02 * MUSIC_FACTOR);
  });

  it("est muette quand le site est à 0 ou coupé", () => {
    expect(musicVolume({ level: 0, muted: false })).toBe(0);
    expect(musicVolume({ level: 0.8, muted: true })).toBe(0);
  });
});
