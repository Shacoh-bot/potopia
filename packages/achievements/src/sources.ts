import { statsFor as agentsStats, type AgentsStats } from "@app/agents";
import { statsFor as coreStats, type CoreStats } from "@app/core";
import type { DbTx } from "@app/db";
import { statsFor as douzeStats, type DouzeStats } from "@app/douze";
import { statsFor as economyStats, type EconomyStats } from "@app/economy";
import { statsFor as gotyStats, type GotyStats } from "@app/goty";
import { statsFor as ideasStats, type IdeasStats } from "@app/ideas";
import { statsFor as inventoryStats, type InventoryStats } from "@app/inventory";
import { statsFor as morpionStats, type MorpionStats } from "@app/morpion";
import { statsFor as poseStats, type PoseStats } from "@app/pose";
import { statsFor as tcgStats, type TcgStats } from "@app/tcg";
import { statsFor as troisStats, type TroisStats } from "@app/trois";
import { achievementCatchupEnabled } from "./catchup";
import { readCounters, readSeen } from "./counters";

/*
 * Sources des statistiques : chaque module expose sa fonction `statsFor` (il lit ses propres
 * tables), le module achievements ne lit jamais les tables des autres (règle 1, check:boundaries).
 * Rien n'est rétroactif : chaque source ne compte que ce qui date d'après `since` (la date de
 * départ, `achievements.meta.tracking_start`, posée par l'admin au démarrage des hauts-faits).
 */

/** Statistiques d'un membre, par source. */
export type Stats = {
  agents: AgentsStats;
  core: CoreStats;
  counters: Record<string, number>;
  douze: DouzeStats;
  economy: EconomyStats;
  goty: GotyStats;
  ideas: IdeasStats;
  inventory: InventoryStats;
  morpion: MorpionStats;
  pose: PoseStats;
  /** Choses vues depuis `since` (`achievements.seen`, clés `<sorte>:<élément>`). */
  seen: string[];
  tcg: TcgStats;
  trois: TroisStats;
};
export type Source = keyof Stats;

/** Action serveur qui déclenche une évaluation (nom du module de l'action). */
export const TRIGGERS = [
  "agents",
  "avatar",
  "douze",
  "economy",
  "goty",
  "ideas",
  "inventory",
  "morpion",
  "pose",
  "tcg",
  "trois",
] as const;
export type Trigger = (typeof TRIGGERS)[number];

/** Sources dont les données changent avec chaque déclencheur. */
export const TRIGGER_SOURCES: Record<Trigger, readonly Source[]> = {
  agents: ["agents"],
  // phrase de profil : compteur `avatar-phrase`
  avatar: ["core", "counters"],
  douze: ["douze"],
  // « Ma monnaie » ouverte avec un solde à 0 : `seen` (wallet-empty)
  economy: ["economy", "seen"],
  goty: ["goty"],
  ideas: ["ideas"],
  inventory: ["inventory"],
  morpion: ["morpion", "counters"],
  pose: ["pose"],
  // écoutes des sons de victoire : compteurs `victory-sound:<id>`
  tcg: ["tcg", "counters"],
  trois: ["trois"],
};

/** Contexte d'un chargement : transaction de l'appelant, heure, et les autres sources. */
export type ProviderContext = {
  tx?: DbTx;
  now: Date;
  /** Date de départ des hauts-faits : rien d'antérieur ne compte (`getTrackingStart`). */
  since: Date;
  load: <S extends Source>(source: S) => Promise<Stats[S]>;
};
export type StatsProvider<S extends Source> = (
  userId: string,
  ctx: ProviderContext,
) => Promise<Stats[S]>;

const DEFAULT_PROVIDERS: { [S in Source]: StatsProvider<S> } = {
  agents: (userId, { tx, since }) => agentsStats(userId, { tx, since }),
  core: (userId, { tx, since }) => coreStats(userId, { tx, since }),
  counters: (userId, { tx }) => readCounters(userId, { tx }),
  douze: (userId, { tx, now, since }) =>
    douzeStats(userId, { tx, now, since, launchDay: achievementCatchupEnabled() }),
  economy: (userId, { tx, since }) => economyStats(userId, { tx, since }),
  goty: (userId, { tx, since }) => gotyStats(userId, { tx, since }),
  ideas: (userId, { tx, since }) => ideasStats(userId, { tx, since }),
  inventory: (userId, { tx, since }) => inventoryStats(userId, { tx, since }),
  morpion: (userId, { tx, since }) => morpionStats(userId, { tx, since }),
  pose: (userId, { tx, now, since }) =>
    poseStats(userId, { tx, now, since, launchDay: achievementCatchupEnabled() }),
  seen: (userId, { tx, since }) => readSeen(userId, { tx, since }),
  // cartes nées des idées du membre : ses idées viennent du module ideas
  tcg: async (userId, { tx, since, load }) =>
    tcgStats(userId, {
      tx,
      since,
      ideaIds: (await load("ideas")).ideaIds,
      collection: achievementCatchupEnabled(),
    }),
  trois: (userId, { tx, since }) =>
    troisStats(userId, { tx, since, launchDay: achievementCatchupEnabled() }),
};

const overrides = new Map<Source, StatsProvider<Source>>();

/**
 * Remplace le fournisseur d'une source (tests, ou futur module branché depuis l'app) ; `null`
 * rétablit celui par défaut.
 */
export function registerStatsProvider<S extends Source>(
  source: S,
  provider: StatsProvider<S> | null,
): void {
  if (provider) overrides.set(source, provider as StatsProvider<Source>);
  else overrides.delete(source);
}

/**
 * Chargeur mémorisé des statistiques d'un membre : chaque source n'est lue qu'une fois par
 * évaluation. Une source en échec renvoie null (ses hauts-faits sont sautés, pas les autres).
 */
export function statsLoader(userId: string, opts: { tx?: DbTx; now: Date; since: Date }) {
  const cache = new Map<Source, Promise<unknown>>();
  const load = <S extends Source>(source: S): Promise<Stats[S]> => {
    let pending = cache.get(source);
    if (!pending) {
      const provider = (overrides.get(source) ?? DEFAULT_PROVIDERS[source]) as StatsProvider<S>;
      pending = provider(userId, { ...opts, load });
      cache.set(source, pending);
    }
    return pending as Promise<Stats[S]>;
  };
  const tryLoad = async <S extends Source>(source: S): Promise<Stats[S] | null> => {
    try {
      return await load(source);
    } catch (error) {
      console.error(`[hauts-faits] statistiques ${source} indisponibles`, error);
      return null;
    }
  };
  return { load, tryLoad };
}
