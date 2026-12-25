/*
 * Règles du Traîneau express, partagées par le jeu (navigateur) et le serveur (anti-triche) :
 * module pur, sans base ni React.
 *
 * Le traîneau avance tout seul : sa vitesse ne dépend que du temps de jeu, `v(t) = V0 + A·t`,
 * plafonnée à `MAX_SPEED`. La distance parcourue en `t` secondes est donc connue d'avance
 * (`distanceAt`) : le serveur refuse une distance plus grande que celle permise par le temps
 * écoulé depuis le départ de la partie (heure du serveur).
 */

/** Vitesse de départ (m/s). */
export const START_SPEED = 10;
/** Accélération (m/s²). */
export const ACCELERATION = 0.25;
/** Vitesse maximale (m/s), atteinte après 80 s de jeu. */
export const MAX_SPEED = 30;

/** Temps (s) pour atteindre la vitesse maximale. */
const RAMP_SECONDS = (MAX_SPEED - START_SPEED) / ACCELERATION;
/** Distance (m) parcourue pendant la montée en vitesse. */
const RAMP_DISTANCE = START_SPEED * RAMP_SECONDS + (ACCELERATION * RAMP_SECONDS ** 2) / 2;

/** Vitesse (m/s) après `t` secondes de jeu. */
export function speedAt(t: number): number {
  return Math.min(START_SPEED + ACCELERATION * Math.max(0, t), MAX_SPEED);
}

/** Distance (m) parcourue après `t` secondes de jeu : la plus grande possible en `t` secondes. */
export function distanceAt(t: number): number {
  const s = Math.max(0, t);
  if (s <= RAMP_SECONDS) return START_SPEED * s + (ACCELERATION * s * s) / 2;
  return RAMP_DISTANCE + MAX_SPEED * (s - RAMP_SECONDS);
}

/** Temps (s) minimal pour parcourir `d` mètres (inverse de `distanceAt`). */
export function timeForDistance(d: number): number {
  const m = Math.max(0, d);
  if (m <= RAMP_DISTANCE) {
    return (-START_SPEED + Math.sqrt(START_SPEED ** 2 + 2 * ACCELERATION * m)) / ACCELERATION;
  }
  return RAMP_SECONDS + (m - RAMP_DISTANCE) / MAX_SPEED;
}

/** Vitesse (m/s) au moment où le traîneau passe à `d` mètres (sert au placement des obstacles). */
export function speedAtDistance(d: number): number {
  return speedAt(timeForDistance(d));
}

/**
 * Seuil du 2e booster de l'event : 500 m, atteints en ~35 s de jeu (`timeForDistance(500)` ≈
 * 34,8 s), soit une partie « moyenne » réussie après quelques essais.
 */
export const REWARD_DISTANCE = 500;

/** Marge accordée au contrôle de durée (horloges, arrondis) : 2 % + 5 m. */
export function maxPlausibleDistance(elapsedSeconds: number): number {
  return Math.floor(distanceAt(elapsedSeconds) * 1.02 + 5);
}

/** Une partie se termine dans ce délai après son départ, sinon elle est refusée (trop vieille). */
export const MAX_RUN_MS = 15 * 60_000;

/** Distance au-delà de laquelle un score est refusé d'office (≈ 10 min de jeu sans faute). */
export const MAX_DISTANCE = Math.floor(distanceAt(600));
