"use server";

import { ForbiddenError, getUser } from "@app/core";
import type { AdjustState } from "@app/economy/ui";
import { giftBoosters, MAX_BOOSTER_GIFT } from "@app/tcg";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionAdmin } from "@/lib/session";
import { adjustBalance } from "../economy/actions";

const giftForm = z.object({
  userId: z.string().min(1, "Choisis un membre."),
  count: z.coerce
    .number()
    .int("Nombre entier attendu.")
    .min(1, "Au moins 1 booster.")
    .max(MAX_BOOSTER_GIFT, `${MAX_BOOSTER_GIFT} boosters au plus à la fois.`),
  reason: z.string().trim().max(200).optional(),
});

/** Donne N boosters à un membre (admins seulement, revérifié par giftBoosters). */
export async function giftBoostersAction(
  _prev: AdjustState,
  formData: FormData,
): Promise<AdjustState> {
  const admin = await actionAdmin();
  const parsed = giftForm.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Formulaire invalide." };
  }
  const { userId, count, reason } = parsed.data;
  const member = await getUser(userId);
  if (!member) return { status: "error", message: "Membre introuvable." };
  try {
    await giftBoosters({ actor: admin, userId, count, reason });
  } catch (error) {
    if (error instanceof ForbiddenError) return { status: "error", message: "Réservé aux admins." };
    throw error;
  }
  revalidatePath("/admin/dons");
  revalidatePath("/", "layout");
  const what = count === 1 ? "1 booster" : `${count} boosters`;
  return { status: "ok", message: `${what} donné${count === 1 ? "" : "s"} à ${member.name}.` };
}

/** Donne ou reprend des PotoCoins : même action que la page Monnaie (solde jamais négatif). */
export async function adjustCoinsAction(
  prev: AdjustState,
  formData: FormData,
): Promise<AdjustState> {
  const result = await adjustBalance(prev, formData);
  revalidatePath("/admin/dons");
  return result;
}
