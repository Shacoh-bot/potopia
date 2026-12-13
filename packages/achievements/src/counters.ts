import { db, type DbTx } from "@app/db";
import { z } from "zod";

/** Clés de compteurs connues (liste fermée : rien d'autre ne s'écrit). */
export const COUNTER_KEYS = ["morpion:abandons"] as const;
export type CounterKey = (typeof COUNTER_KEYS)[number];

const bumpInput = z.object({
  userId: z.string().min(1),
  key: z.enum(COUNTER_KEYS),
  by: z.number().int().positive().max(1000).default(1),
});

/** Ajoute `by` (1 par défaut) au compteur d'un membre. Jamais décrémenté. */
export async function bumpCounter(
  input: z.input<typeof bumpInput>,
  opts?: { tx?: DbTx },
): Promise<number> {
  const { userId, key, by } = bumpInput.parse(input);
  const row = await (opts?.tx ?? db).achievementCounter.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, value: BigInt(by) },
    update: { value: { increment: BigInt(by) } },
    select: { value: true },
  });
  return Number(row.value);
}

/** Compteurs d'un membre (clé → valeur). */
export async function readCounters(
  userId: string,
  opts?: { tx?: DbTx },
): Promise<Record<string, number>> {
  const rows = await (opts?.tx ?? db).achievementCounter.findMany({
    where: { userId },
    select: { key: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
}

const seenInput = z.object({
  userId: z.string().min(1),
  kind: z.string().min(1).max(50),
  item: z.string().min(1).max(100),
});

/** Note une chose vue (animation, thème…) ; `true` si c'est la première fois. */
export async function recordSeen(
  input: z.input<typeof seenInput>,
  opts?: { tx?: DbTx },
): Promise<boolean> {
  const data = seenInput.parse(input);
  const { count } = await (opts?.tx ?? db).achievementSeen.createMany({
    data: [data],
    skipDuplicates: true,
  });
  return count === 1;
}
