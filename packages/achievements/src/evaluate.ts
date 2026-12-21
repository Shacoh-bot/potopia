import { db, type DbTx, withTx } from "@app/db";
import { conditionText } from "./describe";
import { z } from "zod";
import { ACHIEVEMENTS } from "./catalog";
import { payReward, rewardCoins } from "./rewards";
import { RULES, type Rule, type RuleContext } from "./rules";
import {
  type Source,
  type Stats,
  statsLoader,
  TRIGGER_SOURCES,
  TRIGGERS,
  type Trigger,
} from "./sources";
import { getTrackingStart } from "./start";
import { type AchievementDef, rankOf, type UnlockView } from "./types";

const BY_ID = new Map(ACHIEVEMENTS.map((def) => [def.id, def]));

/** Un haut-fait du catalogue, ou undefined s'il n'existe pas (ou plus). */
export function getAchievement(id: string): AchievementDef | undefined {
  return BY_ID.get(id);
}

/** Hauts-faits évalués côté serveur, avec leur règle. */
export const SERVER_ACHIEVEMENTS: readonly { def: AchievementDef; rule: Rule }[] =
  ACHIEVEMENTS.flatMap((def) => {
    const rule = RULES[def.id];
    return def.tracking === "server" && rule ? [{ def, rule }] : [];
  });

/** Ligne de `unlocks` telle que lue pour l'affichage. */
export type UnlockRow = { id: string; achievementId: string; tier: number; unlockedAt: Date };
export const UNLOCK_SELECT = {
  id: true,
  achievementId: true,
  tier: true,
  unlockedAt: true,
} as const;

/** Vue d'un déblocage pour l'UI ; null si le haut-fait n'est plus au catalogue. */
export function toUnlockView(row: UnlockRow): UnlockView | null {
  const def = BY_ID.get(row.achievementId);
  if (!def) return null;
  const tier = def.tiers[row.tier];
  if (def.tiers.length > 0 && !tier) return null;
  return {
    unlockId: row.id,
    achievementId: def.id,
    tier: row.tier,
    tierCount: Math.max(1, def.tiers.length),
    name: def.name,
    ...(tier ? { tierName: tier.name } : {}),
    rank: rankOf(tier?.proposedCoins ?? def.proposedCoins),
    hidden: def.hidden,
    unlockedAt: row.unlockedAt.toISOString(),
    coins: rewardCoins(def, row.tier),
    description: conditionText(def, row.tier),
  };
}

/** Valeur numérique d'une règle (vrai = 1, faux = 0). */
const asNumber = (value: number | boolean) => (typeof value === "number" ? value : value ? 1 : 0);

/**
 * Paliers atteints (rangs) d'un haut-fait d'après les statistiques : tier 0 pour un haut-fait
 * simple réussi, sinon chaque palier dont le seuil est atteint (ou la règle dynamique).
 */
export function reachedTiers(
  def: AchievementDef,
  rule: Rule,
  stats: Stats,
  ctx: RuleContext,
): number[] {
  const value = asNumber(rule.value(stats, ctx));
  if (def.tiers.length === 0) return value >= 1 ? [0] : [];
  return def.tiers.flatMap((tier, i) => {
    const reached = tier.dynamic ? (rule.dynamic?.(stats) ?? false) : value >= tier.threshold;
    return reached ? [i] : [];
  });
}

/** Charge les sources demandées ; une source en échec vaut null. */
export async function loadStats(
  userId: string,
  sources: readonly Source[],
  opts: { tx?: DbTx; now: Date; since: Date },
): Promise<{ stats: Stats; missing: Set<Source> }> {
  const { tryLoad } = statsLoader(userId, opts);
  const entries = await Promise.all(
    [...new Set(sources)].map(async (source) => [source, await tryLoad(source)] as const),
  );
  const missing = new Set(entries.filter(([, value]) => value === null).map(([s]) => s));
  return { stats: Object.fromEntries(entries) as Stats, missing };
}

const evaluateInput = z.object({
  userId: z.string().min(1),
  trigger: z.enum([...TRIGGERS, "all"]),
});

/**
 * Évalue les hauts-faits d'un membre liés au déclencheur (`trigger` : module de l'action qui
 * vient d'avoir lieu ; `all` : tous, pour le recalcul). Lit les statistiques des modules par
 * leurs fonctions `statsFor`, insère les paliers atteints qui manquent (clé unique : rejouer ne
 * change rien), verse leurs PotoCoins dans la même transaction (rewards.ts) et renvoie les
 * nouveaux déblocages. Rien n'est
 * rétroactif : seules les actions postérieures à la date de départ (`getTrackingStart`)
 * comptent ; hauts-faits éteints (sans elle), rien n'est lu ni écrit.
 */
export async function evaluate(
  userId: string,
  trigger: Trigger | "all",
  opts?: { tx?: DbTx; now?: Date },
): Promise<UnlockView[]> {
  const input = evaluateInput.parse({ userId, trigger });
  const now = opts?.now ?? new Date();
  const touched = input.trigger === "all" ? null : new Set(TRIGGER_SOURCES[input.trigger]);
  const candidates = SERVER_ACHIEVEMENTS.filter(
    ({ rule }) => touched === null || rule.anyTrigger || rule.sources.some((s) => touched.has(s)),
  );
  if (candidates.length === 0) return [];
  // interrupteur éteint (pas de date de départ) : état normal avant le démarrage, rien à faire
  const since = await getTrackingStart(opts);
  if (!since) return [];

  const { stats, missing } = await loadStats(
    input.userId,
    candidates.flatMap((c) => c.rule.sources),
    { tx: opts?.tx, now, since },
  );
  const client = opts?.tx ?? db;
  const existing = await client.achievementUnlock.findMany({
    where: { userId: input.userId, achievementId: { in: candidates.map((c) => c.def.id) } },
    select: { achievementId: true, tier: true },
  });
  const have = new Set(existing.map((e) => `${e.achievementId}:${e.tier}`));

  const data: { userId: string; achievementId: string; tier: number; unlockedAt: Date }[] = [];
  for (const { def, rule } of candidates) {
    if (rule.sources.some((s) => missing.has(s))) continue;
    let tiers: number[];
    try {
      tiers = reachedTiers(def, rule, stats, { now, since });
    } catch (error) {
      console.error(`[hauts-faits] règle ${def.id} en échec`, error);
      continue;
    }
    for (const tier of tiers) {
      if (!have.has(`${def.id}:${tier}`)) {
        data.push({ userId: input.userId, achievementId: def.id, tier, unlockedAt: now });
      }
    }
  }
  if (data.length === 0) return [];
  // Déblocage et versement des PotoCoins dans la même transaction : seules les lignes vraiment
  // insérées (skipDuplicates) sont payées, et la clé d'idempotence du ledger empêche tout doublon.
  const rows = await withTx(
    async (tx) => {
      const inserted = await tx.achievementUnlock.createManyAndReturn({
        data,
        skipDuplicates: true,
        select: UNLOCK_SELECT,
      });
      let paid = false;
      for (const row of inserted) {
        const def = BY_ID.get(row.achievementId);
        if (def && (await payReward(tx, { ...row, userId: input.userId }, def))) paid = true;
      }
      // Les PotoCoins versés sont des crédits : ils peuvent débloquer des hauts-faits de monnaie
      // (« premier crédit », « Tirelire », « gagnés par les hauts-faits »…). Réévaluation dans la
      // même transaction jusqu'à ce que rien ne bouge (fini : chaque passage ajoute des lignes
      // uniques ou s'arrête), pour qu'un second appel n'ajoute rien.
      const cascade = paid ? await evaluate(input.userId, "economy", { tx, now }) : [];
      return [...inserted.flatMap((row) => toUnlockView(row) ?? []), ...cascade];
    },
    { tx: opts?.tx },
  );
  return rows.sort((a, b) => a.achievementId.localeCompare(b.achievementId) || a.tier - b.tier);
}

/**
 * `evaluate` qui ne lève jamais : pour les actions serveur, qu'une évaluation en échec ne doit
 * pas faire échouer. L'erreur est journalisée, et rien n'est renvoyé.
 */
export async function evaluateSafely(
  userId: string,
  trigger: Trigger | "all",
  opts?: { tx?: DbTx; now?: Date },
): Promise<UnlockView[]> {
  try {
    return await evaluate(userId, trigger, opts);
  } catch (error) {
    console.error(`[hauts-faits] évaluation ${trigger} impossible`, error);
    return [];
  }
}
