"use server";

import {
  achievementsVisible,
  listUnseenUnlocks,
  markUnlocksSeen,
  recomputeAll,
  type UnlockView,
} from "@app/achievements";
import { isAdmin } from "@app/core";
import { z } from "zod";
import { actionAdmin, actionMember } from "@/lib/session";

/*
 * Hauts-faits : lectures et marquage pour le toast et les pages. Le drapeau d'affichage
 * (`achievementsVisible` : admins, ou tous avec ACHIEVEMENTS_OPEN=1) est vérifié ici, côté
 * serveur : un membre non admin ne reçoit rien tant que les hauts-faits sont fermés.
 */

/** Déblocages pas encore montrés au membre connecté ([] si les hauts-faits lui sont fermés). */
export async function getUnseenAchievements(): Promise<UnlockView[]> {
  const user = await actionMember();
  if (!achievementsVisible({ isAdmin: isAdmin(user.discordId) })) return [];
  return listUnseenUnlocks(user.id);
}

const unlockIds = z.array(z.uuid()).max(100);

/** Marque comme vus des déblocages du membre connecté (refusé, 0, si fermés pour lui). */
export async function markAchievementsSeen(ids: string[]): Promise<{ marked: number }> {
  const user = await actionMember();
  if (!achievementsVisible({ isAdmin: isAdmin(user.discordId) })) return { marked: 0 };
  const parsed = unlockIds.safeParse(ids);
  if (!parsed.success) return { marked: 0 };
  return { marked: await markUnlocksSeen(user.id, parsed.data) };
}

/**
 * Admin : rejoue l'évaluation de tous les hauts-faits pour tous les membres (rattrapage de
 * l'historique). Idempotent : un second passage n'ajoute rien. Aucune monnaie n'est créditée.
 */
export async function recomputeAchievementsForAll(): Promise<{
  members: number;
  unlocked: number;
  failed: number;
}> {
  await actionAdmin();
  return recomputeAll();
}
