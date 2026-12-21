"use client";

import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { AchievementIcon } from "./AchievementIcon";
import { playAchievementSound } from "./sound";
import { onAchievementToasts } from "./toast-bus";
import {
  type ActiveToast,
  advanceToasts,
  createToastQueue,
  enqueueToasts,
  nextWakeAt,
  pendingLabel,
  RANK_COLORS,
  type ToastItem,
  type ToastQueueState,
  toastText,
  visibleToasts,
} from "./toast-queue";

/*
 * Toast de déblocage, animation C « Le coffre » (choisie le 30/11, agrandie le 06/12) : coin
 * bas-droit, icône 88 px qui se lève dans un halo, nom en 22 px (il sort du flou pour un caché),
 * « Palier k / n · nom · RANG », gerbe de pièces (montant seulement si des pièces ont vraiment été
 * créditées). Styles : `achievements.css` (classes `hf-*`), importé par l'app.
 * Calque fixe au-dessus de tout et cliquable à travers (`pointer-events: none` partout).
 */

/** Styles du calque, aussi posés en ligne : rien ne doit jamais intercepter un clic. */
export const TOAST_LAYER_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 2147483000,
  pointerEvents: "none",
  overflow: "hidden",
};

/** Petit hachage stable (positions des pièces identiques d'un rendu à l'autre). */
function seed(key: string, k: number): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

const COINS = 6;

export function AchievementToast({ toast }: { toast: ActiveToast }) {
  const { unlock } = toast;
  const text = toastText(unlock);
  const [c1, c2] = RANK_COLORS[unlock.rank];
  return (
    <div
      className="hf-toast"
      data-phase={toast.phase}
      data-rank={unlock.rank}
      style={{ "--hf-c1": c1, "--hf-c2": c2, pointerEvents: "none" } as CSSProperties}
    >
      <div className="hf-toast-corps">
        {Array.from({ length: COINS }, (_, q) => (
          <span
            key={q}
            className="hf-piece"
            aria-hidden
            style={
              {
                "--hf-x": `${40 + q * 40}px`,
                "--hf-dx": `${Math.round((seed(toast.key, q) - 0.5) * 80)}px`,
                "--hf-d": `${(0.35 + seed(toast.key, q + COINS) * 0.4).toFixed(2)}s`,
              } as CSSProperties
            }
          />
        ))}
        <div className="hf-panneau">
          <div className="hf-ic">
            <AchievementIcon
              achievementId={unlock.achievementId}
              rank={unlock.rank}
              tier={unlock.tier}
              tierCount={unlock.tierCount}
              size={88}
            />
          </div>
          <div className="hf-texte">
            <div className="hf-t1">{text.kicker}</div>
            <div className={unlock.hidden ? "hf-t2 hf-flou" : "hf-t2"}>{text.name}</div>
            {text.detail ? <div className="hf-t3">{text.detail}</div> : null}
            <div className="hf-t3">
              {text.tier ? `${text.tier} · ` : null}
              <i>{text.rank}</i>
            </div>
            {text.gain ? <div className="hf-gain">{text.gain}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pile dessinée : badge d'attente en haut, puis les toasts, le plus récent au-dessus. */
export function AchievementToastStack({
  toasts,
  pending,
}: {
  toasts: readonly ActiveToast[];
  pending: string | null;
}) {
  return (
    <div className="hf-calque" style={TOAST_LAYER_STYLE} aria-live="polite">
      <div className="hf-pile">
        {pending ? <div className="hf-attente">{pending}</div> : null}
        {toasts.map((t) => (
          <AchievementToast key={t.key} toast={t} />
        ))}
      </div>
    </div>
  );
}

export interface AchievementToasterProps {
  /** Toasts entrés à l'écran (pour les marquer « vus » côté serveur). */
  onShown?: (toasts: ActiveToast[]) => void;
  /** Lecture du son (par défaut : son Steam au volume du site ×0,5). */
  playSound?: () => void;
}

/**
 * Toaster des hauts-faits : à monter une fois dans le layout, seulement si les hauts-faits sont
 * visibles pour le membre (décidé côté serveur). Reçoit les déblocages par `pushAchievementToasts`.
 */
export function AchievementToaster({
  onShown,
  playSound = playAchievementSound,
}: AchievementToasterProps) {
  const queue = useRef<ToastQueueState>(createToastQueue());
  const [state, setState] = useState<ToastQueueState>(queue.current);
  const effects = useRef({ onShown, playSound });
  useEffect(() => {
    effects.current = { onShown, playSound };
  }, [onShown, playSound]);

  const step = useCallback((now: number, add?: ToastItem[]) => {
    const tick = advanceToasts(add ? enqueueToasts(queue.current, add) : queue.current, now);
    queue.current = tick.state;
    setState(tick.state);
    if (tick.playSound) effects.current.playSound();
    if (tick.entered.length > 0) effects.current.onShown?.(tick.entered);
  }, []);

  useEffect(() => onAchievementToasts((items) => step(Date.now(), items)), [step]);

  useEffect(() => {
    const wake = nextWakeAt(state);
    if (wake === null) return;
    // au réveil, l'heure est au moins `wake` : pas de boucle si la minuterie part un peu tôt
    const timer = setTimeout(
      () => step(Math.max(Date.now(), wake)),
      Math.max(0, wake - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [state, step]);

  return <AchievementToastStack toasts={visibleToasts(state)} pending={pendingLabel(state)} />;
}
