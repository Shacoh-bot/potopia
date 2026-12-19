import type { DbTx } from "@app/db";
import { z } from "zod";
import { credit } from "./ledger";

/**
 * PotoCoins des jeux du jour (décision de l'utilisateur, 19/12 : +100 par jeu). Finir la partie du
 * jour de DOUZE, TROIS ou Pose JoJo crédite DAILY_GAME_COINS, une seule fois par jeu et par jour de
 * Paris (clé d'idempotence `daily:<jeu>:<membre>:<date>`). Une partie d'un autre jour (TROIS finie
 * après minuit pendant le délai de grâce) ne rapporte rien. Pas de rattrapage des parties passées.
 */
export const DAILY_GAME_COINS = 100;

/** Raison des crédits « jeu du jour » dans le ledger ; `ref` = `<jeu>:<date>:<numéro>`. */
export const DAILY_GAME_REASON = "daily_game";

export const DAILY_GAMES = ["douze", "trois", "pose"] as const;
export type DailyGame = (typeof DAILY_GAMES)[number];

/** Clé d'idempotence du crédit d'un jeu du jour. */
export const dailyGameKey = (game: DailyGame, userId: string, date: string) =>
  `daily:${game}:${userId}:${date}`;

/** `ref` du crédit : jeu, date et numéro de la partie (lu par l'historique « Ma monnaie »). */
export const dailyGameRef = (game: DailyGame, date: string, number: number) =>
  `${game}:${date}:${number}`;

/** Date du jour à Paris (AAAA-MM-JJ). */
export function parisDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const dailyGameInput = z.object({
  userId: z.string().min(1),
  game: z.enum(DAILY_GAMES),
  date: z.iso.date(),
  number: z.number().int().nonnegative(),
});

/**
 * Crédite la partie du jour finie (à appeler dans la transaction de l'événement `day_completed`).
 * Renvoie les PotoCoins de cette partie : 0 si elle n'est pas du jour de Paris (`now`).
 * Rejouer ne crédite pas une seconde fois.
 */
export async function creditDailyGame(
  input: z.input<typeof dailyGameInput>,
  opts?: { tx?: DbTx; now?: Date },
): Promise<number> {
  const { userId, game, date, number } = dailyGameInput.parse(input);
  if (date !== parisDate(opts?.now ?? new Date())) return 0;
  await credit(
    {
      userId,
      amount: DAILY_GAME_COINS,
      reason: DAILY_GAME_REASON,
      ref: dailyGameRef(game, date, number),
      idempotencyKey: dailyGameKey(game, userId, date),
    },
    { tx: opts?.tx },
  );
  return DAILY_GAME_COINS;
}
