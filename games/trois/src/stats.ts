import { db, type DbTx } from "@app/db";
import { z } from "zod";
import { MAX_TRIES, shiftDate, WORDS_PER_DAY } from "./game";

/** Ce que les hauts-faits lisent de TROIS pour un membre. */
export type TroisStats = {
  /** Mots trouvés en tout. */
  wordsFound: number;
  /** Journées parfaites : les 3 mots du jour trouvés. */
  perfectDays: number;
  /** Plus longue série de journées terminées d'affilée (comme `maxStreak` des statistiques). */
  maxStreak: number;
  /** Mot trouvé au 1er essai, au dernier essai possible. */
  firstTry: boolean;
  lastTry: boolean;
  /** Parties perdues. */
  lost: number;
  /** Mot trouvé après un essai sans aucune lettre juste (bien ou mal placée). */
  blankThenWon: boolean;
  /** Jours (AAAA-MM-JJ, heure de Paris) où le membre a joué au moins un mot. */
  days: string[];
  /** Jours terminés (les 3 mots finis, trouvés ou non). */
  completedDays: string[];
  /** Parties perdues par jour. */
  lossesByDay: Record<string, number>;
};

/**
 * Statistiques TROIS d'un membre pour les hauts-faits (parties du jour, pas l'entraînement), rien
 * d'antérieur au jour de `since` (date de départ des hauts-faits) : comptent les mots des parties
 * du jour datées de ce jour (heure de Paris) ou après, même joués avant l'heure exacte du départ
 * (Triathlon du 19/12 : TROIS joué à 00:27, départ à 00:32).
 */
export async function statsFor(
  userId: string,
  opts: {
    since: Date;
    tx?: DbTx;
    /**
     * Rattrapage du 19/12 (désactivé tant que le nouveau barème n'est pas validé) : vrai, comptent
     * les parties du jour datées du jour de `since` (heure de Paris) ou après ; faux, seules celles
     * jouées depuis l'heure exacte de `since`.
     */
    launchDay?: boolean;
  },
): Promise<TroisStats> {
  z.string().min(1).parse(userId);
  const since = z.date().parse(opts.since);
  const startDay = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(since);
  const rows = await (opts.tx ?? db).troisGame.findMany({
    where: { userId, ...(opts.launchDay ? { date: { gte: startDay } } : {}) },
    select: {
      date: true,
      status: true,
      guesses: { select: { marks: true, createdAt: true }, orderBy: { attempt: "asc" } },
    },
  });
  const games = rows.filter(
    (g) => g.guesses.length > 0 && (opts.launchDay || g.guesses.every((x) => x.createdAt >= since)),
  );
  const byDate = new Map<string, typeof games>();
  for (const g of games) byDate.set(g.date, [...(byDate.get(g.date) ?? []), g]);
  const days = [...byDate.keys()].filter((d) => byDate.get(d)?.some((g) => g.guesses.length > 0));
  const completed = [...byDate]
    .filter(([, gs]) => gs.length === WORDS_PER_DAY && gs.every((g) => g.status !== "PLAYING"))
    .map(([d]) => d)
    .sort();

  let maxStreak = 0;
  let run = 0;
  let last = "";
  for (const day of completed) {
    run = last && shiftDate(last, 1) === day ? run + 1 : 1;
    maxStreak = Math.max(maxStreak, run);
    last = day;
  }

  const won = games.filter((g) => g.status === "WON");
  const lossesByDay: Record<string, number> = {};
  for (const g of games) {
    if (g.status === "LOST") lossesByDay[g.date] = (lossesByDay[g.date] ?? 0) + 1;
  }
  return {
    wordsFound: won.length,
    perfectDays: [...byDate.values()].filter(
      (gs) => gs.length === WORDS_PER_DAY && gs.every((g) => g.status === "WON"),
    ).length,
    maxStreak,
    firstTry: won.some((g) => g.guesses.length === 1),
    lastTry: won.some((g) => g.guesses.length === MAX_TRIES),
    lost: games.filter((g) => g.status === "LOST").length,
    // marques codées « C » (bien placée), « P » (mal placée), « A » (absente)
    blankThenWon: won.some((g) =>
      g.guesses.some((x) => x.marks.length > 0 && /^A+$/.test(x.marks)),
    ),
    days: days.sort(),
    completedDays: completed,
    lossesByDay,
  };
}
