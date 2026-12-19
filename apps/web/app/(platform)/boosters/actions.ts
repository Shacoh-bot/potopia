"use server";

import {
  buyBooster,
  CardInputError,
  claimFreeBooster,
  getBoosterStatus,
  type FreeBoosterKind,
  getPotodex,
  openMemberBooster,
} from "@app/tcg";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import { trackAchievements } from "@/lib/achievements";
import { memberPackOf } from "@/lib/member-cards";
import { actionMember } from "@/lib/session";
import type { OpenResult } from "../admin/boosters/actions";
import { withVictorySounds } from "../admin/boosters/pack";

const setCodeSchema = z.string().trim().min(1).max(12);

/** Réponse d'un achat : refus en français prêt à afficher (`TcgShopError`). */
export type ShopResult = { ok: true } | { ok: false; error: string };

/**
 * Ouvre un booster de l'inventaire du membre connecté (tout membre) dans un set publié : le paquet
 * tiré d'avance (`peekMemberBooster`). Renvoie ses 5 cartes illustrées (sons de victoire des SR et
 * SSR compris), celles du paquet suivant à précharger et les boosters qui restent à ouvrir. La
 * colonne de gauche (compteur, solde) est rafraîchie.
 */
export async function openMemberBoosterAction(setCode: string): Promise<OpenResult> {
  const member = await actionMember();
  try {
    const code = setCodeSchema.parse(setCode);
    const [opened, dex] = await Promise.all([
      openMemberBooster(member, { setCode: code }),
      // taille du set (« 07/44 ») : cartes numérotées, comme le Potodex
      getPotodex(member, { setCode: code }),
    ]);
    const [pack, nextPack] = await Promise.all([
      memberPackOf(opened.cards, dex.size).then((p) => withVictorySounds(member, p)),
      memberPackOf(opened.next, dex.size),
    ]);
    // après les sons de victoire (entendus pendant `withVictorySounds`)
    await trackAchievements(member.id, "tcg");
    revalidatePath("/", "layout");
    return { ok: true, ...pack, next: nextPack, toOpen: opened.toOpen };
  } catch (error) {
    if (error instanceof CardInputError) return { ok: false, error: error.message };
    if (error instanceof ZodError) return { ok: false, error: "Set invalide." };
    throw error;
  }
}

/** Achète un booster (tout membre) : 10 000 au plus 2 fois par semaine, refus expliqués. */
/**
 * Prend le booster « Daily » ou « Défi » (cadre « Boosters gratuits ») : il rejoint l'inventaire, le
 * compteur du cadre avatar est rafraîchi. Pas d'ouverture. Refus (bonus verrouillé) en français.
 */
export async function claimFreeBoosterAction(kind: FreeBoosterKind): Promise<ShopResult> {
  const member = await actionMember();
  try {
    await claimFreeBooster(member, kind);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof CardInputError) return { ok: false, error: error.message };
    if (error instanceof ZodError) return { ok: false, error: "Booster inconnu." };
    throw error;
  }
}

/**
 * Bonus du jour débloqué pour ce membre (une partie du jour finie) : relu par le bloc « Boosters du
 * jour » après chaque coup d'un jeu du jour, la colonne de gauche n'étant pas rechargée par une
 * partie jouée. Lecture seule.
 */
export async function bonusDebloqueAction(): Promise<boolean> {
  const member = await actionMember();
  return (await getBoosterStatus(member)).bonusUnlocked;
}

export async function buyBoosterAction(): Promise<ShopResult> {
  const member = await actionMember();
  try {
    await buyBooster(member);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof CardInputError) return { ok: false, error: error.message };
    throw error;
  }
}
