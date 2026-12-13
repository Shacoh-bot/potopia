import { effectiveVolume } from "@app/ui";

/*
 * Son de déblocage (Steam, `vh-steam-succes`, choisi le 30/11) : fichier de
 * `apps/web/public/sounds/achievements/`. Joué « pas trop fort » : en dessous des sons de victoire
 * (joués au volume général), soit ×0,5 (≈ -6 dB), toujours soumis au volume général du header.
 * La limite d'un son toutes les 1,2 s est tenue par la file (`toast-queue.ts`).
 */

export const ACHIEVEMENT_SOUND_SRC = "/sounds/achievements/vh-steam-succes.mp3";
export const ACHIEVEMENT_SOUND_GAIN = 0.5;

/** Volume du son de déblocage pour un volume général donné (0 à 1). */
export function achievementSoundVolume(siteVolume: number = effectiveVolume()): number {
  return Math.min(1, Math.max(0, siteVolume * ACHIEVEMENT_SOUND_GAIN));
}

/** Joue le son de déblocage ; rien (pas même de chargement) si le volume du site est à 0. */
export function playAchievementSound(src: string = ACHIEVEMENT_SOUND_SRC): void {
  if (typeof Audio === "undefined") return;
  const volume = achievementSoundVolume();
  if (volume <= 0) return;
  const audio = new Audio(src);
  audio.volume = volume;
  // lecture refusée (pas encore de geste de l'utilisateur) : le toast s'affiche sans son
  void audio.play().catch(() => undefined);
}
