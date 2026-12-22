"use server";

import {
  buyMissingCard,
  CARD_LAYOUTS,
  CardInputError,
  disenchantAllDuplicates,
  disenchantCard,
  toggleFavoriteCard,
} from "@app/tcg";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import { trackAchievements } from "@/lib/achievements";
import { actionMember } from "@/lib/session";

const cardIdSchema = z.string().trim().min(1).max(64);
const versionSchema = z.enum(CARD_LAYOUTS);

/** Réponse d'une action du Potodex : refus en français prêt à afficher (`TcgShopError`…). */
export type PotodexResult = { ok: true } | { ok: false; error: string };

/** Refus attendus (carte introuvable, solde insuffisant, pas de doublon…) : leur message. */
function refusal(error: unknown): PotodexResult {
  if (error instanceof CardInputError) return { ok: false, error: error.message };
  if (error instanceof ZodError) return { ok: false, error: "Carte invalide." };
  throw error;
}

/** Étoile du Potodex : ajoute ou retire une carte possédée des favorites (3 au plus). */
export async function toggleFavoriteAction(cardId: string): Promise<PotodexResult> {
  const member = await actionMember();
  try {
    await toggleFavoriteCard(member, { cardId: cardIdSchema.parse(cardId) });
    revalidatePath("/potodex");
    return { ok: true };
  } catch (error) {
    return refusal(error);
  }
}

/** Achète la version normale d'une carte manquante d'un set publié, au prix de sa rareté. */
export async function buyCardAction(cardId: string): Promise<PotodexResult> {
  const member = await actionMember();
  try {
    await buyMissingCard(member, { cardId: cardIdSchema.parse(cardId) });
    // hauts-faits cartes / Potodex (carte fabriquée), après l'achat ; ne lève jamais
    await trackAchievements(member.id, "tcg");
    // solde de la colonne de gauche et Potodex
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return refusal(error);
  }
}

/** Désenchante un doublon d'une version possédée en 2 exemplaires ou plus (gain crédité). */
export async function disenchantAction(cardId: string, version: string): Promise<PotodexResult> {
  const member = await actionMember();
  try {
    await disenchantCard(member, {
      cardId: cardIdSchema.parse(cardId),
      version: versionSchema.parse(version),
    });
    // hauts-faits de monnaie (gain crédité) ; ne lève jamais
    await trackAchievements(member.id, "economy");
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return refusal(error);
  }
}

/**
 * « Tout désenchanter » : chaque doublon de chaque version redescend à 1 exemplaire, gain total
 * crédité en une fois. `expected` = ce que la confirmation a annoncé (refus si ça a changé).
 */
export async function disenchantAllAction(expected: {
  cards: number;
  total: number;
}): Promise<PotodexResult> {
  const member = await actionMember();
  try {
    await disenchantAllDuplicates(member, { expected });
    // hauts-faits de monnaie (gain crédité), comme un désenchantement unitaire ; ne lève jamais
    await trackAchievements(member.id, "economy");
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return refusal(error);
  }
}
