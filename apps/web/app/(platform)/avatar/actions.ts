"use server";

import type { AvatarSaveState, PhraseSaveState } from "@app/avatar/ui";
import { AvatarConfigError, AvatarPhraseError, saveAvatar, setAvatarPhrase } from "@app/core";
import { refresh } from "next/cache";
import { trackAchievements } from "@/lib/achievements";
import { sprites } from "@/lib/avatar";
import { actionMember } from "@/lib/session";

/** Enregistre l'avatar du membre connecté : la config reçue est revalidée par le serveur. */
export async function saveAvatarAction(config: unknown): Promise<AvatarSaveState> {
  const user = await actionMember();
  try {
    await saveAvatar({ userId: user.id, config, sprites });
  } catch (error) {
    if (error instanceof AvatarConfigError) return { status: "error", message: error.message };
    throw error;
  }
  await trackAchievements(user.id, "avatar");
  // Rafraîchit le routeur client (place du dashboard : nouvelle planche, sans recharger la page).
  refresh();
  return { status: "ok" };
}

/** Enregistre la phrase du membre connecté (validée par `setAvatarPhrase`). */
export async function savePhraseAction(
  _state: PhraseSaveState,
  formData: FormData,
): Promise<PhraseSaveState> {
  const user = await actionMember();
  try {
    await setAvatarPhrase({ userId: user.id, phrase: formData.get("phrase") ?? "" });
  } catch (error) {
    if (error instanceof AvatarPhraseError) return { status: "error", message: error.message };
    throw error;
  }
  await trackAchievements(user.id, "avatar");
  return { status: "ok" };
}
