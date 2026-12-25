import { headObject, presignGetStable, presignPut } from "@app/storage";
import { z } from "zod";

/*
 * Musique du Traîneau express (event de Noël) : enregistrement non libre, donc jamais dans le
 * dépôt. Il vit dans le stockage objet privé sous une clé fixe, envoyé par un admin depuis la page
 * du jeu (`POST /api/admin/traineau/musique` puis PUT présigné). Sans fichier (ou sans stockage
 * configuré, en local), le jeu reste muet, sans erreur.
 */

/** Clé fixe de la musique dans le stockage objet. */
export const TRAINEAU_MUSIC_KEY = "event/noel-2026/musique.mp3";
/** Taille maximale de la musique (octets). */
export const TRAINEAU_MUSIC_MAX_BYTES = 10 * 1024 * 1024;

/** URL de lecture (présignée, stable 5 min) de la musique, ou null si elle n'est pas envoyée. */
export async function getTraineauMusicUrl(): Promise<string | null> {
  try {
    if (!(await headObject(TRAINEAU_MUSIC_KEY))) return null;
    return await presignGetStable(TRAINEAU_MUSIC_KEY);
  } catch (error) {
    console.warn("Musique du Traîneau express indisponible :", error);
    return null;
  }
}

const uploadInput = z.object({
  contentType: z.literal("audio/mpeg", "Format refusé : MP3 uniquement."),
  size: z
    .number()
    .int()
    .positive("Fichier vide.")
    .max(TRAINEAU_MUSIC_MAX_BYTES, "Fichier trop lourd (10 Mo maximum)."),
});

/**
 * URL d'envoi présignée (5 min) de la musique, à la clé fixe (l'envoi suivant remplace le
 * précédent). Les droits admin sont vérifiés par l'appelant (route admin).
 */
export async function createTraineauMusicUpload(input: unknown): Promise<{ url: string }> {
  const { contentType, size } = uploadInput.parse(input);
  const url = await presignPut({
    key: TRAINEAU_MUSIC_KEY,
    contentType,
    contentLength: size,
    expiresIn: 300,
  });
  return { url };
}
