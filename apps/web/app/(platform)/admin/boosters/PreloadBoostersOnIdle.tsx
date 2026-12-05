"use client";

import { preloadBoosterOpening } from "@app/tcg/ui";
import { saveData, whenIdle } from "@app/ui";
import { useEffect } from "react";

/**
 * Ouverture d'un booster (code 3D, modèle, vidéo de 5 Mo, vidéos d'aura) téléchargée en fond quand
 * le PC ne fait rien, depuis les pages qui mènent aux boosters (perf P4, 05/12) : la 1re ouverture
 * part sans attente. Jamais sur mobile ni en économie de données. Le cache du navigateur garde
 * tout (next.config.ts), la page des boosters n'a plus rien à attendre.
 */
export function PreloadBoostersOnIdle() {
  useEffect(() => {
    if (saveData() || matchMedia("(pointer: coarse)").matches) return;
    return whenIdle(() => preloadBoosterOpening(), 4000);
  }, []);
  return null;
}
