"use server";

import { CardInputError, setSetPublished } from "@app/tcg";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import { actionAdmin } from "@/lib/session";

const publishInput = z.object({
  setCode: z.string().trim().min(1).max(12),
  published: z.boolean(),
});

/**
 * Publie un set (ouvert aux membres : Potodex, boosters, achats) ou le repasse en brouillon
 * (admins seulement).
 */
export async function setPublishedAction(
  setCode: string,
  published: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await actionAdmin();
  try {
    await setSetPublished(admin, publishInput.parse({ setCode, published }));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof CardInputError) return { ok: false, error: error.message };
    if (error instanceof ZodError) return { ok: false, error: "Set invalide." };
    throw error;
  }
}
