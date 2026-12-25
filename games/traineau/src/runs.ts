import { randomInt } from "node:crypto";
import { getUsersByIds, publishEvent } from "@app/core";
import { db, type DbTx, withTx } from "@app/db";
import { countEventBoosters, grantEventBooster } from "@app/tcg";
import { z } from "zod";
import { TraineauError } from "./errors";
import { EVENT_BOOSTERS, EVENT_END, EVENT_ID, isEventActive } from "./event";
import { MAX_DISTANCE, MAX_RUN_MS, maxPlausibleDistance, REWARD_DISTANCE } from "./rules";

/** Nom du jeu, affiché sur sa page. */
export const TRAINEAU_NAME = "Traîneau express";

/** Distance minimale d'un record pour qu'il apparaisse dans l'activité récente (pas de bruit). */
export const MIN_ACTIVITY_DISTANCE = 100;

/** Meilleurs scores affichés sur la page du jeu. */
const LEADERBOARD_SIZE = 10;

type Opts = { tx?: DbTx; now?: Date };

const startInput = z.object({ userId: z.string().min(1) });

/** Démarre une partie : le serveur note l'heure de départ et tire la graine des obstacles. */
export async function startRun(
  input: z.input<typeof startInput>,
  opts?: Opts,
): Promise<{ runId: string; seed: number }> {
  const { userId } = startInput.parse(input);
  const run = await (opts?.tx ?? db).traineauRun.create({
    data: { userId, seed: randomInt(0, 2 ** 31), startedAt: opts?.now ?? new Date() },
  });
  return { runId: run.id, seed: run.seed };
}

const finishInput = z.object({
  userId: z.string().min(1),
  runId: z.string().min(1).max(64),
  distance: z.number().int().min(0).max(MAX_DISTANCE),
});

export type FinishResult = {
  distance: number;
  /** Meilleur score du membre, cette partie comprise. */
  best: number;
  /** Nouveau record personnel. */
  record: boolean;
  /** Boosters de l'event gagnés par cette partie (0, 1 ou 2). */
  boostersWon: number;
};

/**
 * Finit une partie avec la distance parcourue. Refus : partie inconnue ou d'un autre membre (404),
 * déjà finie ou trop vieille (409), distance impossible dans le temps écoulé depuis le départ
 * (400). Pendant l'event : 1 booster EVENT à la 1re partie finie, 1 au 1er score ≥
 * `REWARD_DISTANCE` (2 au plus, garanti par l'unicité en base). Nouveau record ≥
 * `MIN_ACTIVITY_DISTANCE` : une ligne dans l'activité récente.
 */
export async function finishRun(
  input: z.input<typeof finishInput>,
  opts?: Opts,
): Promise<FinishResult> {
  const { userId, runId, distance } = finishInput.parse(input);
  const now = opts?.now ?? new Date();
  return withTx(async (tx) => {
    const run = await tx.traineauRun.findUnique({ where: { id: runId } });
    if (!run || run.userId !== userId) throw new TraineauError(404, "Partie introuvable.");
    if (run.finishedAt) throw new TraineauError(409, "Cette partie est déjà finie.");
    const elapsedMs = now.getTime() - run.startedAt.getTime();
    if (elapsedMs > MAX_RUN_MS) {
      throw new TraineauError(409, "Partie trop ancienne : lance une nouvelle partie.");
    }
    if (distance > maxPlausibleDistance(elapsedMs / 1000)) {
      throw new TraineauError(400, "Score impossible dans ce temps.");
    }
    const previous = await tx.traineauRun.aggregate({
      where: { userId, distance: { not: null } },
      _max: { distance: true },
    });
    // seule la première fin compte, même avec deux requêtes simultanées
    const { count } = await tx.traineauRun.updateMany({
      where: { id: runId, finishedAt: null },
      data: { finishedAt: now, distance },
    });
    if (count !== 1) throw new TraineauError(409, "Cette partie est déjà finie.");

    let boostersWon = 0;
    if (isEventActive(now)) {
      if (await grantEventBooster({ userId, event: EVENT_ID, seq: 0 }, { tx })) boostersWon++;
      if (
        distance >= REWARD_DISTANCE &&
        (await grantEventBooster({ userId, event: EVENT_ID, seq: 1 }, { tx }))
      ) {
        boostersWon++;
      }
    }

    const before = previous._max.distance;
    const record = before === null || distance > before;
    if (record && distance >= MIN_ACTIVITY_DISTANCE) {
      await publishEvent(
        { userId, app: "traineau", type: "record", payload: { distance } },
        { tx },
      );
    }
    return { distance, best: Math.max(before ?? 0, distance), record, boostersWon };
  }, opts);
}

export type LeaderboardRow = { userId: string; name: string; distance: number; me: boolean };

export type TraineauState = {
  best: number | null;
  /** Boosters de l'event déjà reçus (sur `EVENT_BOOSTERS`). */
  boosters: number;
  maxBoosters: number;
  rewardDistance: number;
  eventActive: boolean;
  /** Fin de l'event (ISO). */
  eventEnd: string;
  leaderboard: LeaderboardRow[];
};

/** État de la page du jeu : meilleur score du membre, boosters reçus, meilleurs scores. */
export async function getTraineauState(
  input: z.input<typeof startInput>,
  opts?: { now?: Date },
): Promise<TraineauState> {
  const { userId } = startInput.parse(input);
  const [mine, boosters, top] = await Promise.all([
    db.traineauRun.aggregate({
      where: { userId, distance: { not: null } },
      _max: { distance: true },
    }),
    countEventBoosters({ userId, event: EVENT_ID }),
    db.traineauRun.groupBy({
      by: ["userId"],
      where: { distance: { not: null } },
      _max: { distance: true },
      orderBy: { _max: { distance: "desc" } },
      take: LEADERBOARD_SIZE,
    }),
  ]);
  const users = new Map((await getUsersByIds(top.map((r) => r.userId))).map((u) => [u.id, u]));
  return {
    best: mine._max.distance,
    boosters,
    maxBoosters: EVENT_BOOSTERS,
    rewardDistance: REWARD_DISTANCE,
    eventActive: isEventActive(opts?.now),
    eventEnd: EVENT_END.toISOString(),
    leaderboard: top.map((r) => ({
      userId: r.userId,
      name: users.get(r.userId)?.name ?? "Membre",
      distance: r._max.distance ?? 0,
      me: r.userId === userId,
    })),
  };
}
