"use client";

import { useSyncExternalStore } from "react";

/**
 * Effets allégés pour les PC faibles (perf E5, 05/12). La classe `fx-light` sur <html> coupe ou
 * espace les effets les plus coûteux (globals.css, theme.css : « html.fx-light »). Réglage gardé sur
 * l'appareil (page Paramètres) : « auto » (défaut) mesure la fluidité au démarrage, « light » force
 * les effets allégés, « full » les effets complets.
 */
export type FxMode = "auto" | "light" | "full";

const MODE_KEY = "potopia:fx-mode";
const CHANGE_EVENT = "potopia:fx-mode-setting";
/** Résultat de la mesure automatique, gardé le temps de l'onglet (pas de nouvelle mesure). */
export const AUTO_KEY = "potopia:fx-auto";
/** Au-delà de 25 ms pour 1 image sur 20 (p95, moins de 40 images/s), le PC est jugé faible. */
export const SLOW_P95_MS = 25;
/** Durée de la mesure au démarrage. */
export const MEASURE_MS = 2000;

export function parseFxMode(value: string | null | undefined): FxMode {
  return value === "light" || value === "full" ? value : "auto";
}

function readMode(): FxMode {
  try {
    return parseFxMode(window.localStorage.getItem(MODE_KEY));
  } catch {
    return "auto";
  }
}

export function setFxMode(mode: FxMode): void {
  try {
    if (mode === "auto") window.localStorage.removeItem(MODE_KEY);
    else window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* navigation privée : le réglage ne survivra pas au rechargement */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(fn: () => void) {
  window.addEventListener(CHANGE_EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(CHANGE_EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

export function useFxMode(): FxMode {
  return useSyncExternalStore(subscribe, readMode, () => "auto");
}

/** 95e centile des durées entre deux images (ms) ; 0 sans mesure. */
export function p95(frames: readonly number[]): number {
  if (frames.length === 0) return 0;
  const sorted = [...frames].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
}

/** Faut-il alléger les effets ? `measured` : décision de la mesure auto (null = pas encore). */
export function shouldLighten(mode: FxMode, measured: boolean | null): boolean {
  if (mode === "light") return true;
  if (mode === "full") return false;
  return measured === true;
}

/** Mesure les durées entre images pendant `ms` (requestAnimationFrame). */
export function measureFrames(ms = MEASURE_MS): Promise<number[]> {
  return new Promise((resolve) => {
    const frames: number[] = [];
    let start = 0;
    let last = 0;
    const tick = (t: number) => {
      if (start === 0) start = t;
      else frames.push(t - last);
      last = t;
      if (t - start < ms) requestAnimationFrame(tick);
      else resolve(frames);
    };
    requestAnimationFrame(tick);
  });
}
