import { effectiveVolume, getVolume, type VolumeState } from "@app/ui";

/**
 * Part du volume du site donnée à la musique de HO! HO! HOP! : le fichier est déjà adouci, et la
 * musique tourne en continu, donc plus bas que les bruitages ponctuels du site.
 */
export const MUSIC_FACTOR = 0.5;

/** Volume à appliquer à la musique : volume du site × facteur, 0 quand le son du site est coupé. */
export function musicVolume(state: VolumeState = getVolume()): number {
  return effectiveVolume(state) * MUSIC_FACTOR;
}
