"use client";

import { useEffect, useState } from "react";
import { AUTO_KEY, measureFrames, p95, shouldLighten, SLOW_P95_MS, useFxMode } from "./fxMode";

function readAuto(): boolean | null {
  try {
    const v = window.sessionStorage.getItem(AUTO_KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
}

/**
 * Pose ou retire `fx-light` sur <html> (effets allégés, voir fxMode.ts). En mode « auto », mesure
 * la fluidité 2 s une fois la page chargée et au calme (onglet visible), une seule fois par onglet.
 */
export function FxLight() {
  const mode = useFxMode();
  // résultat déjà mesuré dans cet onglet (rien à rendre : pas d'écart d'hydratation)
  const [measured, setMeasured] = useState<boolean | null>(() =>
    typeof window === "undefined" ? null : readAuto(),
  );

  useEffect(() => {
    if (mode !== "auto" || measured !== null) return;
    let cancelled = false;
    let timer = 0;
    const run = () => {
      if (cancelled) return;
      if (document.visibilityState !== "visible") {
        timer = window.setTimeout(run, 1000);
        return;
      }
      void measureFrames().then((frames) => {
        if (cancelled || document.visibilityState !== "visible") return;
        const slow = p95(frames) > SLOW_P95_MS;
        try {
          window.sessionStorage.setItem(AUTO_KEY, slow ? "1" : "0");
        } catch {
          /* rien à garder : nouvelle mesure au prochain chargement */
        }
        setMeasured(slow);
      });
    };
    // après le chargement et l'hydratation, qui ralentissent les premières images sur tout PC
    const start = () => {
      timer = window.setTimeout(run, 1500);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("load", start);
    };
  }, [mode, measured]);

  useEffect(() => {
    document.documentElement.classList.toggle("fx-light", shouldLighten(mode, measured));
  }, [mode, measured]);

  return null;
}
