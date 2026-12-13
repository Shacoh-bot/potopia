import type { UnlockView } from "../src/types";
import type { ToastItem } from "./toast-queue";

/*
 * Canal entre le code client et le toaster monté dans le layout : `pushAchievementToasts` y pousse
 * des déblocages (renvoyés par une action serveur, ou une démo). Sans toaster monté (hauts-faits
 * fermés pour ce membre), rien ne se passe.
 */

type Listener = (items: ToastItem[]) => void;
const listeners = new Set<Listener>();

export function pushAchievementToasts(
  unlocks: readonly UnlockView[],
  opts?: { markSeen?: boolean },
): void {
  if (unlocks.length === 0) return;
  const markSeen = opts?.markSeen ?? true;
  const items = unlocks.map((unlock) => ({ key: unlock.unlockId, unlock, markSeen }));
  for (const listener of listeners) listener(items);
}

export function onAchievementToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
