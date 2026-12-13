import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UnlockView } from "../src/types";
import { AchievementToaster, AchievementToastStack } from "./AchievementToaster";
import { type ActiveToast, advanceToasts, createToastQueue, enqueueToasts } from "./toast-queue";

const volume = vi.hoisted(() => ({ value: 0.8 }));
vi.mock("@app/ui", () => ({ effectiveVolume: () => volume.value }));

const { achievementSoundVolume, playAchievementSound, ACHIEVEMENT_SOUND_SRC } =
  await import("./sound");

function unlock(over: Partial<UnlockView> = {}): UnlockView {
  return {
    unlockId: "u1",
    achievementId: "douze-jours",
    tier: 1,
    tierCount: 5,
    name: "Le Douzième Homme",
    tierName: "Une semaine douze",
    rank: "argent",
    hidden: false,
    unlockedAt: "2026-12-13T10:00:00.000Z",
    coins: 0,
    ...over,
  };
}

function shown(...unlocks: UnlockView[]): ActiveToast[] {
  const items = unlocks.map((u) => ({ key: u.unlockId, unlock: u, markSeen: true }));
  return [...advanceToasts(enqueueToasts(createToastQueue(), items), 10_000).state.active];
}

describe("AchievementToaster", () => {
  it("calque fixe, au-dessus de tout, cliquable à travers (pointer-events: none)", () => {
    const html = renderToStaticMarkup(<AchievementToaster />);
    expect(html).toContain('class="hf-calque"');
    expect(html).toMatch(/position:fixed/);
    expect(html).toMatch(/pointer-events:none/);
    expect(html).toMatch(/z-index:2147483000/);
  });

  it("chaque toast et tout le calque ignorent la souris (CSS)", () => {
    const css = readFileSync(new URL("./achievements.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.hf-calque,\s*\.hf-calque \*\s*\{\s*pointer-events: none !important;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    expect(css).toMatch(/width: min\(460px, calc\(100vw - 36px\)\)/);
    const html = renderToStaticMarkup(
      <AchievementToastStack toasts={shown(unlock())} pending={null} />,
    );
    expect(html.match(/class="hf-toast"[^>]*pointer-events:none/g)).toHaveLength(1);
  });

  it("toast agrandi : icône 88 px, nom, palier et rang, gerbe de pièces sans montant", () => {
    const html = renderToStaticMarkup(
      <AchievementToastStack toasts={shown(unlock())} pending={null} />,
    );
    expect(html).toContain('width="88"');
    expect(html).toContain("Le Douzième Homme");
    expect(html).toContain("Palier 2 / 5 · Une semaine douze · <i>ARGENT</i>");
    expect(html.match(/class="hf-piece"/g)).toHaveLength(6);
    expect(html).not.toContain("hf-gain");
    expect(html).not.toContain("hf-flou");
  });

  it("caché : « Haut-fait secret ! », nom qui sort du flou", () => {
    const html = renderToStaticMarkup(
      <AchievementToastStack toasts={shown(unlock({ hidden: true }))} pending={null} />,
    );
    expect(html).toContain("Haut-fait secret !");
    expect(html).toContain('class="hf-t2 hf-flou"');
  });

  it("badge « +N en attente » au-dessus de la pile", () => {
    const html = renderToStaticMarkup(
      <AchievementToastStack toasts={shown(unlock())} pending="+3 en attente" />,
    );
    expect(html.indexOf("+3 en attente")).toBeLessThan(html.indexOf("hf-toast"));
  });
});

describe("son de déblocage", () => {
  const played: { src: string; volume: number }[] = [];
  class FakeAudio {
    volume = 1;
    constructor(readonly src: string) {}
    play() {
      played.push({ src: this.src, volume: this.volume });
      return Promise.resolve();
    }
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    played.length = 0;
  });

  it("volume du site ×0,5 (≈ -6 dB sous les sons de victoire)", () => {
    expect(achievementSoundVolume(1)).toBe(0.5);
    expect(achievementSoundVolume(0.6)).toBeCloseTo(0.3);
    expect(achievementSoundVolume(0)).toBe(0);
  });

  it("joue le fichier au volume réduit, et rien si le volume du site est à 0", () => {
    vi.stubGlobal("Audio", FakeAudio);
    volume.value = 0.8;
    playAchievementSound();
    expect(played).toEqual([{ src: ACHIEVEMENT_SOUND_SRC, volume: 0.4 }]);
    volume.value = 0;
    playAchievementSound();
    expect(played).toHaveLength(1);
  });
});
