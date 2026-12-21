import { formatCurrency } from "@app/config/brand";
import { shortCondition } from "../src/describe";
import type { AchievementRank, UnlockView } from "../src/types";

/*
 * File des toasts de déblocage (animation C « Le coffre ») : fonctions pures, sans React ni
 * minuterie, l'heure est passée en argument (testable). Règles :
 * - 4 toasts au plus à l'écran, empilés en bas à droite, le plus récent au-dessus ;
 * - au-delà, file d'attente (badge « +N en attente ») : le suivant entre dès qu'une place se libère ;
 * - chaque toast reste 6 s, les entrées sont espacées de 0,35 s ;
 * - le son joue à l'entrée, au plus une fois toutes les 1,2 s (4 d'un coup = un seul son).
 */

export const TOAST_MAX_VISIBLE = 4;
export const TOAST_DURATION_MS = 6000;
export const TOAST_STAGGER_MS = 350;
/** Sortie : glissement à droite (0,45 s) puis la pile se resserre (0,35 s) ; la place se libère après. */
export const TOAST_EXIT_MS = 800;
export const SOUND_MIN_GAP_MS = 1200;

export type ToastPhase = "scheduled" | "shown" | "leaving";

export interface ToastItem {
  /** Clé unique du toast (id du déblocage, ou id de démo). */
  key: string;
  unlock: UnlockView;
  /** À marquer « vu » en base une fois affiché (faux pour une démo). */
  markSeen: boolean;
}

export interface ActiveToast extends ToastItem {
  /** Heure d'entrée à l'écran (ms) ; plus tard que maintenant tant qu'il attend son tour. */
  enterAt: number;
  /** Heure de début de sortie (entrée + 6 s). */
  leaveAt: number;
  phase: ToastPhase;
}

export interface ToastQueueState {
  /** Toasts qui occupent une place (programmés, affichés ou en sortie). */
  active: readonly ActiveToast[];
  /** File d'attente, du plus ancien au plus récent. */
  waiting: readonly ToastItem[];
  /** Clés déjà reçues pendant la session : un déblocage relu avant d'être marqué n'est pas rejoué. */
  known: ReadonlySet<string>;
  /** Heure la plus tôt possible pour la prochaine entrée (espacement de 0,35 s). */
  nextEntryAt: number;
  lastSoundAt: number;
}

export function createToastQueue(): ToastQueueState {
  return {
    active: [],
    waiting: [],
    known: new Set(),
    nextEntryAt: Number.NEGATIVE_INFINITY,
    lastSoundAt: Number.NEGATIVE_INFINITY,
  };
}

/** Ajoute des toasts en fin de file (doublons ignorés). Appeler ensuite `advanceToasts`. */
export function enqueueToasts(
  state: ToastQueueState,
  items: readonly ToastItem[],
): ToastQueueState {
  const known = new Set(state.known);
  const fresh: ToastItem[] = [];
  for (const item of items) {
    if (known.has(item.key)) continue;
    known.add(item.key);
    fresh.push(item);
  }
  if (fresh.length === 0) return state;
  return { ...state, known, waiting: [...state.waiting, ...fresh] };
}

export interface ToastTick {
  state: ToastQueueState;
  /** Toasts entrés à l'écran pendant ce pas (à marquer « vus »). */
  entered: ActiveToast[];
  /** Jouer le son de déblocage maintenant. */
  playSound: boolean;
}

/**
 * Fait avancer la file à l'heure `now` : libère les places des toasts sortis, fait entrer les
 * suivants (espacés de 0,35 s), met à jour les phases et décide du son.
 */
export function advanceToasts(state: ToastQueueState, now: number): ToastTick {
  const active: ActiveToast[] = state.active.filter((t) => now < t.leaveAt + TOAST_EXIT_MS);
  const waiting = [...state.waiting];
  let nextEntryAt = state.nextEntryAt;
  while (waiting.length > 0 && active.length < TOAST_MAX_VISIBLE) {
    const item = waiting.shift() as ToastItem;
    const enterAt = Math.max(now, nextEntryAt);
    nextEntryAt = enterAt + TOAST_STAGGER_MS;
    active.push({ ...item, enterAt, leaveAt: enterAt + TOAST_DURATION_MS, phase: "scheduled" });
  }

  const entered: ActiveToast[] = [];
  const phased = active.map((t): ActiveToast => {
    const phase: ToastPhase =
      now >= t.leaveAt ? "leaving" : now >= t.enterAt ? "shown" : "scheduled";
    if (phase === t.phase) return t;
    const next = { ...t, phase };
    if (t.phase === "scheduled") entered.push(next);
    return next;
  });

  const playSound = entered.length > 0 && now - state.lastSoundAt >= SOUND_MIN_GAP_MS;
  return {
    state: {
      ...state,
      active: phased,
      waiting,
      nextEntryAt,
      lastSoundAt: playSound ? now : state.lastSoundAt,
    },
    entered,
    playSound,
  };
}

/** Prochaine heure où la file change (entrée, sortie, place libérée) ; null si rien ne bouge. */
export function nextWakeAt(state: ToastQueueState): number | null {
  let wake: number | null = null;
  for (const t of state.active) {
    const at =
      t.phase === "scheduled"
        ? t.enterAt
        : t.phase === "shown"
          ? t.leaveAt
          : t.leaveAt + TOAST_EXIT_MS;
    if (wake === null || at < wake) wake = at;
  }
  return wake;
}

/** Toasts à dessiner, du plus récent (en haut) au plus ancien (en bas). */
export function visibleToasts(state: ToastQueueState): ActiveToast[] {
  return state.active.filter((t) => t.phase !== "scheduled").sort((a, b) => b.enterAt - a.enterAt);
}

/** Badge de la file : « +N en attente », ou null sans attente. */
export function pendingLabel(state: ToastQueueState): string | null {
  return state.waiting.length > 0 ? `+${state.waiting.length} en attente` : null;
}

export const RANK_LABELS: Record<AchievementRank, string> = {
  bronze: "Bronze",
  argent: "Argent",
  or: "Or",
  platine: "Platine",
};

/** Couleurs du cadre du toast par rang : [bord, accent] (mêmes teintes que la maquette). */
export const RANK_COLORS: Record<AchievementRank, readonly [string, string]> = {
  bronze: ["#c47a3a", "#e0a46a"],
  argent: ["#9aa3ad", "#dfe6ee"],
  or: ["#d9a320", "#ffe08a"],
  platine: ["#7fb8e6", "#e6f6ff"],
};

export interface ToastText {
  kicker: string;
  name: string;
  /** « Palier k / n · nom » (haut-fait à paliers), sinon null. */
  tier: string | null;
  /** Condition courte au chiffre du palier, null pour un secret (rien n'est dévoilé). */
  detail: string | null;
  rank: string;
  /** « +N PotoCoins » si des pièces ont vraiment été créditées, sinon null (jamais de montant proposé). */
  gain: string | null;
}

export function toastText(unlock: UnlockView): ToastText {
  const tier =
    unlock.tierCount > 1
      ? `Palier ${unlock.tier + 1} / ${unlock.tierCount}${unlock.tierName ? ` · ${unlock.tierName}` : ""}`
      : null;
  return {
    kicker: unlock.hidden ? "Haut-fait secret !" : "Haut-fait débloqué",
    name: unlock.name,
    tier,
    detail: unlock.hidden || !unlock.description ? null : shortCondition(unlock.description),
    rank: RANK_LABELS[unlock.rank].toUpperCase(),
    gain: unlock.coins > 0 ? `+${formatCurrency(unlock.coins)}` : null,
  };
}
