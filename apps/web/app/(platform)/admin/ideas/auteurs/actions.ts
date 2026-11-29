"use server";

import { authorAliasInput, setAuthorAlias, UnknownIdeaAuthorError } from "@app/ideas";
import { revalidatePath } from "next/cache";
import { actionAdmin } from "@/lib/session";

export type AliasState = { error?: string; saved?: boolean };

/**
 * Enregistre le nom affiché d'un auteur d'idées (champ vide : son nom d'origine). Droits admin
 * vérifiés côté serveur ; renvoie le message d'une saisie refusée.
 */
export async function saveAuthorAliasAction(
  _previous: AliasState,
  form: FormData,
): Promise<AliasState> {
  const admin = await actionAdmin();
  const parsed = authorAliasInput.safeParse({
    userId: form.get("userId"),
    displayName: form.get("displayName") ?? "",
  });
  if (!parsed.success) return { error: "Nom invalide (40 caractères au plus)." };
  try {
    await setAuthorAlias(admin, parsed.data);
  } catch (error) {
    if (error instanceof UnknownIdeaAuthorError) return { error: error.message };
    throw error;
  }
  // Le pied « idée de … » change sur toutes les cartes : fiche, liste, booster, Potodex.
  revalidatePath("/admin", "layout");
  return { saved: true };
}
