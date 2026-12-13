import { db, type DbTx } from "@app/db";
import { z } from "zod";
import { getTrackingStart } from "./start";

/** Clés fixes de compteurs connues (liste fermée, avec les familles de `COUNTER_PATTERNS`). */
export const COUNTER_KEYS = ["morpion:abandons", "avatar-phrase"] as const;

/** Préfixe des compteurs d'écoutes d'un son de victoire (`victory-sound:<id du son>`). */
export const VICTORY_SOUND_COUNTER = "victory-sound:";

/** Familles de clés de compteurs : une par élément (id de son de victoire « vic-01 »…). */
const COUNTER_PATTERNS = [/^victory-sound:[a-z0-9-]{1,40}$/] as const;

export type CounterKey = (typeof COUNTER_KEYS)[number] | `${typeof VICTORY_SOUND_COUNTER}${string}`;

const counterKey = z
  .string()
  .refine(
    (key) =>
      (COUNTER_KEYS as readonly string[]).includes(key) ||
      COUNTER_PATTERNS.some((pattern) => pattern.test(key)),
    "Clé de compteur inconnue.",
  );

const bumpInput = z.object({
  userId: z.string().min(1),
  key: counterKey,
  by: z.number().int().positive().max(1000).default(1),
});

/**
 * Rien de rétroactif : un compteur ou une découverte ne s'enregistre qu'après la date de départ
 * des hauts-faits (sans elle, rien ne s'enregistre).
 */
async function tracking(opts?: { tx?: DbTx; now?: Date }): Promise<boolean> {
  const since = await getTrackingStart(opts);
  return since !== null && (opts?.now ?? new Date()) >= since;
}

/**
 * Ajoute `by` (1 par défaut) au compteur d'un membre. Jamais décrémenté. Avant la date de départ
 * des hauts-faits (ou sans elle), n'enregistre rien et renvoie 0.
 */
export async function bumpCounter(
  input: { userId: string; key: CounterKey; by?: number },
  opts?: { tx?: DbTx; now?: Date },
): Promise<number> {
  const { userId, key, by } = bumpInput.parse(input);
  if (!(await tracking(opts))) return 0;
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

/**
 * Note une chose vue (animation, thème, « Ma monnaie » vide…) ; `true` si c'est la première fois.
 * Avant la date de départ des hauts-faits (ou sans elle), n'enregistre rien et renvoie false.
 */
export async function recordSeen(
  input: z.input<typeof seenInput>,
  opts?: { tx?: DbTx; now?: Date },
): Promise<boolean> {
  const data = seenInput.parse(input);
  if (!(await tracking(opts))) return false;
  const { count } = await (opts?.tx ?? db).achievementSeen.createMany({
    data: [data],
    skipDuplicates: true,
  });
  return count === 1;
}

/** Clé d'une chose vue dans les statistiques (`<sorte>:<élément>`). */
export const seenKey = (kind: string, item: string) => `${kind}:${item}`;

/** Choses vues par un membre depuis `since` (clés `<sorte>:<élément>`), rien d'antérieur. */
export async function readSeen(
  userId: string,
  opts: { since: Date; tx?: DbTx },
): Promise<string[]> {
  const rows = await (opts.tx ?? db).achievementSeen.findMany({
    where: { userId, firstAt: { gte: z.date().parse(opts.since) } },
    select: { kind: true, item: true },
  });
  return rows.map((r) => seenKey(r.kind, r.item));
}
