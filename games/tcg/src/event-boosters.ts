import { db, type DbTx } from "@app/db";
import { z } from "zod";

/*
 * Boosters d'event (origine EVENT de `booster_credits`, période = identifiant de l'event, ex.
 * « noel-2026 ») : donnés par un jeu d'event (Traîneau express) et ouverts comme les autres depuis
 * l'inventaire. Rang `seq` 0 ou 1 seulement (contrôlé ici et par une contrainte CHECK en base) et
 * unicité (membre, origine, période, rang) : au plus `EVENT_BOOSTERS_MAX` boosters par membre et
 * par event, même avec des requêtes simultanées.
 */

/** Boosters au plus par membre et par event. */
export const EVENT_BOOSTERS_MAX = 2;

const grantInput = z.object({
  userId: z.string().min(1),
  event: z.string().min(1).max(50),
  seq: z
    .number()
    .int()
    .min(0)
    .max(EVENT_BOOSTERS_MAX - 1),
});

/**
 * Ajoute le booster `seq` de l'event à l'inventaire du membre s'il ne l'a pas déjà. Renvoie `true`
 * si un booster a été ajouté, `false` s'il l'avait déjà (rien ne change).
 */
export async function grantEventBooster(
  input: z.input<typeof grantInput>,
  opts?: { tx?: DbTx },
): Promise<boolean> {
  const { userId, event, seq } = grantInput.parse(input);
  const { count } = await (opts?.tx ?? db).tcgBoosterCredit.createMany({
    data: [{ userId, kind: "EVENT", period: event, seq }],
    skipDuplicates: true,
  });
  return count === 1;
}

const countInput = z.object({ userId: z.string().min(1), event: z.string().min(1).max(50) });

/** Boosters de l'event déjà reçus par le membre (ouverts ou non). */
export async function countEventBoosters(
  input: z.input<typeof countInput>,
  opts?: { tx?: DbTx },
): Promise<number> {
  const { userId, event } = countInput.parse(input);
  return (opts?.tx ?? db).tcgBoosterCredit.count({
    where: { userId, kind: "EVENT", period: event },
  });
}
