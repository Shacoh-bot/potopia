"use server";

import {
  buyBooster,
  CardInputError,
  claimFreeBooster,
  getBoosterStatus,
  type FreeBoosterKind,
  getPotodex,
  newCardFlags,
  openMemberBooster,
  packToken,
  prepareMemberBooster,
  recordHeardVictorySounds,
  VICTORY_RARITIES,
} from "@app/tcg";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import { trackAchievements, trackVictorySounds } from "@/lib/achievements";
import { actionMember } from "@/lib/session";
import type { Pack } from "../admin/boosters/pack";
import { preparedPack } from "./prepared";

const setCodeSchema = z.string().trim().min(1).max(12);

/** Réponse d'un achat : refus en français prêt à afficher (`TcgShopError`). */
export type ShopResult = { ok: true } | { ok: false; error: string };

/** Paquet préparé (`prepareMemberBoosterAction`) : rien n'est encore ouvert. */
export type PrepareResult = { ok: true; pack: Pack; toOpen: number } | { ok: false; error: string };

/** Ouverture validée : le paquet suivant, déjà préparé, et les boosters qui restent. */
export type ValidateResult =
  { ok: true; next: Pack; toOpen: number } | { ok: false; error: string };

function refusal(error: unknown): { ok: false; error: string } {
  if (error instanceof CardInputError) return { ok: false, error: error.message };
  if (error instanceof ZodError) return { ok: false, error: "Set invalide." };
  throw error;
}

/**
 * Prépare l'ouverture d'un booster du membre connecté (tout membre) dans un set publié, SANS rien
 * ouvrir : le paquet tiré d'avance, illustré, avec ses « NEW » et ses sons de victoire. Sert quand
 * le navigateur n'a pas de paquet prêt (le premier vient de la page, les suivants de la validation).
 * Aucune écriture en base, hormis le tirage d'avance s'il manque ; pas de rafraîchissement de page.
 */
export async function prepareMemberBoosterAction(setCode: string): Promise<PrepareResult> {
  const member = await actionMember();
  try {
    const code = setCodeSchema.parse(setCode);
    const [prep, dex] = await Promise.all([
      prepareMemberBooster(member, { setCode: code }),
      getPotodex(member, { setCode: code }),
    ]);
    const pack = await preparedPack(member, prep.cards, dex.size, prep);
    return { ok: true, pack, toOpen: prep.toOpen };
  } catch (error) {
    return refusal(error);
  }
}

/**
 * Valide l'ouverture au PREMIER retournement d'une carte : booster consommé, cartes au Potodex,
 * activité, sons de victoire notés découverts, hauts-faits, colonne de gauche rafraîchie. Le paquet
 * ouvert est celui montré (`token`), sinon refus et rien n'est ouvert. Idempotent : un 2e appel
 * pour le même paquet ne refait rien. Renvoie le paquet suivant, préparé, à précharger.
 */
export async function validateMemberBoosterAction(
  setCode: string,
  token: string,
  soundIds: string[],
): Promise<ValidateResult> {
  const member = await actionMember();
  try {
    const code = setCodeSchema.parse(setCode);
    const expect = z.string().min(1).max(2000).parse(token);
    const sounds = z.array(z.string().min(1).max(64)).max(5).parse(soundIds);
    const opened = await openMemberBooster(member, { setCode: code, expect });
    const [dex, isNew] = await Promise.all([
      getPotodex(member, { setCode: code }),
      newCardFlags(member.id, opened.next),
    ]);
    const next = await preparedPack(member, opened.next, dex.size, {
      token: packToken(opened.next),
      isNew,
    });
    if (!opened.already) {
      // au plus un son par SR/SSR ouverte : rien d'autre n'est noté
      const slots = opened.cards.filter((c) => VICTORY_RARITIES.includes(c.rarity)).length;
      const heard = await recordHeardVictorySounds(member, sounds.slice(0, slots)).catch(
        (error: unknown) => {
          console.error("Sons de victoire :", error);
          return [];
        },
      );
      // chaque son tiré est joué au retournement : une écoute de plus (« Disque rayé »)
      await trackVictorySounds(member.id, heard);
      await trackAchievements(member.id, "tcg");
      revalidatePath("/", "layout");
    }
    return { ok: true, next, toOpen: opened.toOpen };
  } catch (error) {
    return refusal(error);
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
