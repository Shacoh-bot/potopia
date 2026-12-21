import { listUsers } from "@app/core";
import { db, type DbTx } from "@app/db";
import { getTransactionAmounts } from "@app/economy";
import { z } from "zod";
import { ACHIEVEMENTS } from "./catalog";
import { evaluate, loadStats, SERVER_ACHIEVEMENTS, toUnlockView, UNLOCK_SELECT } from "./evaluate";
import { RULES } from "./rules";
import { getTrackingStart } from "./start";
import type { AchievementProgressView, UnlockView } from "./types";

const userIdInput = z.string().min(1);

/**
 * Déblocages pas encore montrés au membre (toast), du plus ancien au plus récent. Hauts-faits
 * éteints : rien (aucun toast).
 */
export async function listUnseenUnlocks(
  userId: string,
  opts?: { tx?: DbTx },
): Promise<UnlockView[]> {
  const id = userIdInput.parse(userId);
  if (!(await getTrackingStart(opts))) return [];
  const rows = await (opts?.tx ?? db).achievementUnlock.findMany({
    where: { userId: id, seenAt: null },
    orderBy: [{ unlockedAt: "asc" }, { achievementId: "asc" }, { tier: "asc" }],
    select: UNLOCK_SELECT,
  });
  return rows.flatMap((row) => toUnlockView(row) ?? []);
}

const markInput = z.object({
  userId: userIdInput,
  unlockIds: z.array(z.uuid()).max(500),
});

/**
 * Marque des déblocages du membre comme vus (les autres membres ne sont jamais touchés).
 * Hauts-faits éteints : rien n'est écrit (0).
 */
export async function markUnlocksSeen(
  userId: string,
  unlockIds: readonly string[],
  opts?: { tx?: DbTx },
): Promise<number> {
  const input = markInput.parse({ userId, unlockIds: [...unlockIds] });
  if (input.unlockIds.length === 0) return 0;
  if (!(await getTrackingStart(opts))) return 0;
  const { count } = await (opts?.tx ?? db).achievementUnlock.updateMany({
    where: { userId: input.userId, id: { in: input.unlockIds }, seenAt: null },
    data: { seenAt: new Date() },
  });
  return count;
}

/** Les `n` derniers déblocages du membre (5 par défaut), du plus récent au plus ancien. */
export async function recentUnlocks(userId: string, n = 5): Promise<UnlockView[]> {
  const take = z.number().int().min(1).max(100).parse(n);
  const rows = await db.achievementUnlock.findMany({
    where: { userId: userIdInput.parse(userId) },
    orderBy: [{ unlockedAt: "desc" }, { achievementId: "asc" }, { tier: "desc" }],
    take,
    select: { ...UNLOCK_SELECT, rewardTxId: true },
  });
  // pièces réellement versées : montant de la transaction liée (ancien ou nouveau barème), pas
  // le barème actuel recalculé ; aucune transaction liée = 0
  const amounts = await getTransactionAmounts(rows.flatMap((row) => row.rewardTxId ?? []));
  return rows.flatMap((row) => {
    const view = toUnlockView(row);
    if (!view) return [];
    return [{ ...view, coins: row.rewardTxId ? (amounts.get(row.rewardTxId) ?? 0) : 0 }];
  });
}

/**
 * Page « Mes hauts-faits » : chaque haut-fait du catalogue, ses paliers débloqués, la valeur
 * actuelle de son compteur (null s'il n'est pas évalué côté serveur ou s'il est vrai/faux) et la
 * part des membres qui en ont au moins un palier.
 */
export async function getProgress(
  userId: string,
  opts?: { now?: Date },
): Promise<AchievementProgressView[]> {
  const id = userIdInput.parse(userId);
  const now = opts?.now ?? new Date();
  // éteints (sans date de départ) : aucune valeur, rien n'est compté avant le démarrage
  const since = (await getTrackingStart()) ?? now;
  const [unlocks, pairs, members, { stats, missing }] = await Promise.all([
    db.achievementUnlock.findMany({
      where: { userId: id },
      select: { achievementId: true, tier: true, unlockedAt: true },
      orderBy: { tier: "asc" },
    }),
    db.achievementUnlock.groupBy({ by: ["achievementId", "userId"] }),
    listUsers(),
    loadStats(
      id,
      SERVER_ACHIEVEMENTS.flatMap((a) => a.rule.sources),
      { now, since },
    ),
  ]);
  const holders = new Map<string, number>();
  for (const p of pairs) holders.set(p.achievementId, (holders.get(p.achievementId) ?? 0) + 1);

  return ACHIEVEMENTS.map((def) => {
    const rule = def.tracking === "server" ? RULES[def.id] : undefined;
    let value: number | null = null;
    if (rule && !rule.sources.some((s) => missing.has(s))) {
      try {
        const v = rule.value(stats, { now, since });
        value = typeof v === "number" ? v : null;
      } catch {
        value = null;
      }
    }
    return {
      def,
      unlocked: unlocks
        .filter((u) => u.achievementId === def.id)
        .map((u) => ({ tier: u.tier, unlockedAt: u.unlockedAt.toISOString() })),
      value,
      memberShare:
        members.length === 0
          ? 0
          : Math.min(100, Math.round(((holders.get(def.id) ?? 0) * 100) / members.length)),
    };
  });
}

/**
 * Rattrapage (bouton admin « Recalculer pour tous ») : rejoue l'évaluation complète pour chaque
 * membre, avec la même date de départ (aucun déblocage pour une action d'avant le déploiement).
 * Idempotent grâce à la clé unique : un second passage n'ajoute rien. Un membre en échec
 * n'arrête pas les autres. Hauts-faits éteints : ne fait rien (0 membre).
 */
export async function recomputeAll(opts?: {
  now?: Date;
}): Promise<{ members: number; unlocked: number; failed: number }> {
  if (!(await getTrackingStart())) return { members: 0, unlocked: 0, failed: 0 };
  const users = await listUsers();
  let unlocked = 0;
  let failed = 0;
  for (const user of users) {
    try {
      unlocked += (await evaluate(user.id, "all", { now: opts?.now })).length;
    } catch (error) {
      failed++;
      console.error("[hauts-faits] recalcul impossible pour un membre", error);
    }
  }
  return { members: users.length, unlocked, failed };
}
