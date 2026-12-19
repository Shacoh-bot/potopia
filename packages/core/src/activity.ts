import { db, type DbTx, type Prisma } from "@app/db";
import { z } from "zod";

export type ActivityEvent = {
  id: string;
  userId: string;
  app: string;
  type: string;
  payload: Prisma.JsonValue;
  createdAt: Date;
};

const publishEventInput = z.object({
  userId: z.string().min(1),
  app: z.string().min(1).max(50),
  type: z.string().min(1).max(50),
  // Visible par tous les membres : ne jamais y mettre de contenu privé.
  payload: z.record(z.string(), z.json()).default({}),
});

export async function publishEvent(
  input: z.input<typeof publishEventInput>,
  opts?: { tx?: DbTx },
): Promise<ActivityEvent> {
  const data = publishEventInput.parse(input);
  return (opts?.tx ?? db).activityEvent.create({
    data: { ...data, payload: data.payload as Prisma.InputJsonObject },
  });
}

const hasEventSinceInput = z.object({
  userId: z.string().min(1),
  app: z.string().min(1).max(50),
  type: z.string().min(1).max(50),
  since: z.date(),
  /**
   * Jour de la partie (AAAA-MM-JJ, Paris) : seuls comptent les événements dont `payload.date` est
   * ce jour (ou sans `payload.date`, publiés avant son ajout : comptés au jour
   * de leur publication à Paris, déjà borné par `since`). Une partie de la veille finie après
   * minuit ne compte donc pas pour le nouveau jour.
   */
  day: z.iso.date().optional(),
});

/**
 * Le membre a-t-il publié un événement `app`/`type` depuis `since` (inclus), pour le jour `day`
 * s'il est donné ? Sert aux autres modules (booster bonus du jour après une partie terminée…) sans
 * lire la table d'activité. `opts.tx` : lit dans la transaction de l'appelant.
 */
export async function hasEventSince(
  input: z.input<typeof hasEventSinceInput>,
  opts?: { tx?: DbTx },
): Promise<boolean> {
  const { userId, app, type, since, day } = hasEventSinceInput.parse(input);
  const events = await (opts?.tx ?? db).activityEvent.findMany({
    where: { userId, app, type, createdAt: { gte: since } },
    select: { payload: true },
    take: 20,
  });
  return events.some((e) => {
    if (!day) return true;
    const payload = e.payload as { date?: unknown } | null;
    return payload?.date === undefined || payload.date === day;
  });
}

/** Nombre maximal d'événements renvoyés, quelle que soit la limite demandée. */
export const MAX_RECENT_EVENTS = 50;

export async function listRecentEvents(limit = 20): Promise<ActivityEvent[]> {
  return db.activityEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), MAX_RECENT_EVENTS),
  });
}

/**
 * Marge (ms) retranchée à `since` : `createdAt` est posé à l'ouverture de la transaction qui
 * publie l'événement, qui peut n'être validée que plus tard. Sans marge, un événement antidaté
 * par rapport au moment où le client a relevé l'heure ne lui serait jamais livré.
 */
export const EVENT_COMMIT_GRACE_MS = 10_000;

/**
 * Événements publiés après `since - EVENT_COMMIT_GRACE_MS`, du plus ancien au plus récent,
 * MAX_RECENT_EVENTS au plus. À cause de la marge (et de la troncature), un même événement peut
 * être renvoyé à deux appels successifs : l'appelant dédoublonne par `id`.
 */
export async function listEventsSince(since: Date): Promise<ActivityEvent[]> {
  return db.activityEvent.findMany({
    where: { createdAt: { gt: new Date(since.getTime() - EVENT_COMMIT_GRACE_MS) } },
    orderBy: { createdAt: "asc" },
    take: MAX_RECENT_EVENTS,
  });
}
