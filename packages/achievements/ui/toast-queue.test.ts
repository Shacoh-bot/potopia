import { describe, expect, it } from "vitest";
import type { UnlockView } from "../src/types";
import {
  advanceToasts,
  createToastQueue,
  enqueueToasts,
  nextWakeAt,
  pendingLabel,
  SOUND_MIN_GAP_MS,
  TOAST_DURATION_MS,
  TOAST_EXIT_MS,
  TOAST_MAX_VISIBLE,
  TOAST_STAGGER_MS,
  type ToastItem,
  type ToastQueueState,
  toastText,
  visibleToasts,
} from "./toast-queue";

function unlock(n: number, over: Partial<UnlockView> = {}): UnlockView {
  return {
    unlockId: `u${n}`,
    achievementId: "douze-premier",
    tier: 0,
    tierCount: 1,
    name: `Haut-fait ${n}`,
    rank: "bronze",
    hidden: false,
    unlockedAt: "2026-12-13T10:00:00.000Z",
    coins: 0,
    ...over,
  };
}

const items = (count: number, from = 0): ToastItem[] =>
  Array.from({ length: count }, (_, i) => ({
    key: `u${from + i}`,
    unlock: unlock(from + i),
    markSeen: true,
  }));

/** Fait tourner la file jusqu'au bout, réveil après réveil, en notant tout ce qui se passe. */
function runAll(start: ToastQueueState, t0: number) {
  let tick = advanceToasts(start, t0);
  const entries: { key: string; at: number }[] = [];
  const sounds: number[] = [];
  let maxActive = 0;
  let now = t0;
  for (let guard = 0; guard < 1000; guard++) {
    for (const t of tick.entered) entries.push({ key: t.key, at: now });
    if (tick.playSound) sounds.push(now);
    maxActive = Math.max(maxActive, tick.state.active.length);
    const wake = nextWakeAt(tick.state);
    if (wake === null) break;
    now = wake;
    tick = advanceToasts(tick.state, now);
  }
  return { entries, sounds, maxActive, end: tick.state };
}

describe("file des toasts de hauts-faits", () => {
  it("7 d'un coup : 4 à l'écran, « +3 en attente », entrées espacées de 0,35 s", () => {
    const tick = advanceToasts(enqueueToasts(createToastQueue(), items(7)), 0);
    expect(tick.state.active).toHaveLength(TOAST_MAX_VISIBLE);
    expect(tick.state.active.map((t) => t.enterAt)).toEqual([0, 350, 700, 1050]);
    expect(pendingLabel(tick.state)).toBe("+3 en attente");
    expect(tick.entered.map((t) => t.key)).toEqual(["u0"]);
    expect(TOAST_STAGGER_MS).toBe(350);
    expect(TOAST_DURATION_MS).toBe(6000);
  });

  it("le plus récent est dessiné au-dessus, rien n'apparaît avant son tour", () => {
    let state = advanceToasts(enqueueToasts(createToastQueue(), items(4)), 0).state;
    expect(visibleToasts(state).map((t) => t.key)).toEqual(["u0"]);
    state = advanceToasts(state, 1050).state;
    expect(visibleToasts(state).map((t) => t.key)).toEqual(["u3", "u2", "u1", "u0"]);
    expect(pendingLabel(state)).toBeNull();
  });

  it("jamais plus de 4 places prises ; le suivant entre dès qu'une place se libère", () => {
    const { entries, maxActive, end } = runAll(enqueueToasts(createToastQueue(), items(7)), 0);
    expect(maxActive).toBe(TOAST_MAX_VISIBLE);
    expect(entries.map((e) => e.key)).toEqual(["u0", "u1", "u2", "u3", "u4", "u5", "u6"]);
    // u4 entre quand u0 a fini de sortir (6 s + sortie), u5 quand u1 libère la sienne…
    const at = Object.fromEntries(entries.map((e) => [e.key, e.at]));
    expect(at.u4).toBe(TOAST_DURATION_MS + TOAST_EXIT_MS);
    expect(at.u5).toBe(350 + TOAST_DURATION_MS + TOAST_EXIT_MS);
    expect(at.u6).toBe(700 + TOAST_DURATION_MS + TOAST_EXIT_MS);
    expect(end.active).toHaveLength(0);
    expect(end.waiting).toHaveLength(0);
  });

  it("le badge d'attente diminue à chaque place libérée", () => {
    let state = advanceToasts(enqueueToasts(createToastQueue(), items(6)), 0).state;
    expect(pendingLabel(state)).toBe("+2 en attente");
    state = advanceToasts(state, TOAST_DURATION_MS).state;
    expect(state.active[0]?.phase).toBe("leaving");
    expect(pendingLabel(state)).toBe("+2 en attente");
    state = advanceToasts(state, TOAST_DURATION_MS + TOAST_EXIT_MS).state;
    expect(pendingLabel(state)).toBe("+1 en attente");
  });

  it("un ajout tardif garde l'espacement de 0,35 s", () => {
    let state = advanceToasts(enqueueToasts(createToastQueue(), items(1)), 0).state;
    state = advanceToasts(enqueueToasts(state, items(1, 1)), 100).state;
    expect(state.active.map((t) => t.enterAt)).toEqual([0, 350]);
    state = advanceToasts(enqueueToasts(state, items(1, 2)), 5000).state;
    expect(state.active.at(-1)?.enterAt).toBe(5000);
  });

  it("ignore un déblocage déjà reçu (relu avant d'être marqué vu)", () => {
    let state = advanceToasts(enqueueToasts(createToastQueue(), items(2)), 0).state;
    state = enqueueToasts(state, items(3));
    expect([...state.active, ...state.waiting].map((t) => t.key)).toEqual(["u0", "u1", "u2"]);
    const done = runAll(state, 0).end;
    expect(enqueueToasts(done, items(1))).toBe(done);
  });

  it("son : au plus un toutes les 1,2 s (4 d'un coup = un seul son)", () => {
    expect(SOUND_MIN_GAP_MS).toBe(1200);
    const four = runAll(enqueueToasts(createToastQueue(), items(4)), 0);
    expect(four.entries).toHaveLength(4);
    expect(four.sounds).toEqual([0]);

    const seven = runAll(enqueueToasts(createToastQueue(), items(7)), 0);
    expect(seven.sounds).toEqual([0, TOAST_DURATION_MS + TOAST_EXIT_MS]);
    for (let i = 1; i < seven.sounds.length; i++)
      expect((seven.sounds[i] ?? 0) - (seven.sounds[i - 1] ?? 0)).toBeGreaterThanOrEqual(1200);
  });

  it("son : un nouveau déblocage 1 s après n'en rejoue pas, 1,3 s après si", () => {
    let tick = advanceToasts(enqueueToasts(createToastQueue(), items(1)), 0);
    expect(tick.playSound).toBe(true);
    tick = advanceToasts(enqueueToasts(tick.state, items(1, 1)), 1000);
    expect(tick.entered).toHaveLength(1);
    expect(tick.playSound).toBe(false);
    tick = advanceToasts(enqueueToasts(tick.state, items(1, 2)), 2300);
    expect(tick.playSound).toBe(true);
  });

  it("prochain réveil : entrée, début de sortie puis place libérée", () => {
    let state = advanceToasts(enqueueToasts(createToastQueue(), items(2)), 0).state;
    expect(nextWakeAt(state)).toBe(350);
    state = advanceToasts(state, 350).state;
    expect(nextWakeAt(state)).toBe(TOAST_DURATION_MS);
    state = advanceToasts(state, TOAST_DURATION_MS).state;
    expect(nextWakeAt(state)).toBe(350 + TOAST_DURATION_MS);
    expect(nextWakeAt(createToastQueue())).toBeNull();
  });
});

describe("texte du toast", () => {
  it("palier, rang, sans montant quand rien n'est crédité", () => {
    const text = toastText(
      unlock(1, { tier: 2, tierCount: 5, tierName: "Une semaine douze", rank: "or" }),
    );
    expect(text).toEqual({
      kicker: "Haut-fait débloqué",
      name: "Haut-fait 1",
      tier: "Palier 3 / 5 · Une semaine douze",
      detail: null,
      rank: "OR",
      gain: null,
    });
  });

  it("haut-fait simple caché : « secret », pas de ligne de palier", () => {
    const text = toastText(unlock(1, { hidden: true, rank: "platine" }));
    expect(text.kicker).toBe("Haut-fait secret !");
    expect(text.tier).toBeNull();
    expect(text.rank).toBe("PLATINE");
  });

  it("montant affiché seulement s'il a vraiment été crédité", () => {
    expect(toastText(unlock(1, { coins: 15 })).gain).toMatch(/^\+15 /);
  });
});
