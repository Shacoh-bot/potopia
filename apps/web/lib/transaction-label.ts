import type { AchievementDef } from "@app/achievements";
import { BRAND } from "@app/config/brand";

/**
 * Libellé lisible d'une ligne d'historique de la monnaie (/wallet, admin) : la colonne `reason`
 * du grand livre est un code (« achievement ») ou une phrase écrite par le jeu ; jamais affichée
 * telle quelle quand c'est un code. Fonction pure : aucun import serveur, le catalogue des
 * hauts-faits est passé en paramètre.
 */
export type LedgerLine = {
  amount: number;
  reason: string;
  idempotencyKey: string;
  actorId: string | null;
};

export type TransactionLabel = { label: string; href?: string };

/** Ancre d'un haut-fait sur /hauts-faits (même format que AchievementRow). */
export const achievementAnchor = (achievementId: string) => `hf-${achievementId}`;

// Raisons écrites par le code (packages/achievements, packages/economy, games/tcg) : à garder en phase.
const ACHIEVEMENT_REASON = "achievement";
const DAILY_GAME_REASON = "daily_game";
const DAILY_GAME_NAMES: Record<string, string> = {
  douze: "DOUZE",
  trois: "TROIS",
  pose: "Pose JoJo",
};
const ACHIEVEMENT_REBALANCE_REASON = "achievement_rebalance";
const KNOWN: Record<string, TransactionLabel> = {
  "Achat d'un booster": { label: "Achat d'un booster", href: "/boosters" },
  "Achat d'une carte manquante": { label: "Fabrication d'une carte manquante", href: "/potodex" },
  "Désenchantement d'une carte": { label: "Désenchantement d'une carte", href: "/potodex" },
};

const DISENCHANT_ALL = /^Désenchantement (de \d+ doublons|d'un doublon)$/;

/** `ach:v2:<membre>:<haut-fait>:<palier>` (packages/achievements/src/rewards.ts), ou `ach:<membre>:…` (ancien barème). */
function parseAchievementKey(key: string): { id: string; tier: number; current: boolean } | null {
  const parts = key.split(":");
  if (parts[0] !== "ach" || parts.length < 4) return null;
  const tier = Number(parts.at(-1));
  const id = parts.at(-2);
  return id && Number.isInteger(tier) ? { id, tier, current: parts[1] === "v2" } : null;
}

/** `daily:<jeu>:<membre>:<AAAA-MM-JJ>` (packages/economy/src/daily.ts). */
function parseDailyKey(key: string): { game: string; date: string } | null {
  const parts = key.split(":");
  const game = parts[1];
  const date = parts.at(-1);
  if (parts[0] !== "daily" || parts.length < 4 || !game || !date) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { game, date } : null;
}

export function describeTransaction(
  t: LedgerLine,
  achievements: readonly AchievementDef[],
): TransactionLabel {
  if (t.reason === ACHIEVEMENT_REASON) {
    const parsed = parseAchievementKey(t.idempotencyKey);
    const def = parsed && achievements.find((a) => a.id === parsed.id);
    if (!parsed || !def) return { label: "Haut-fait débloqué", href: "/hauts-faits" };
    // ancien barème (avant le 19/12) : les rangs ont changé, le nom du palier serait faux
    const tier = parsed.current && def.tiers.length > 0 ? def.tiers[parsed.tier] : undefined;
    return {
      label: `Haut-fait : ${def.name}${tier ? ` — ${tier.name}` : ""}`,
      href: `/hauts-faits#${achievementAnchor(def.id)}`,
    };
  }
  if (t.reason === DAILY_GAME_REASON) {
    const parsed = parseDailyKey(t.idempotencyKey);
    const name = parsed && DAILY_GAME_NAMES[parsed.game];
    if (!parsed || !name) return { label: "Jeu du jour terminé" };
    return { label: `Jeu du jour terminé : ${name}`, href: `/${parsed.game}` };
  }
  // Reprise (ou complément) du rééquilibrage des hauts-faits du 19/12 (packages/achievements/sql).
  if (t.reason === ACHIEVEMENT_REBALANCE_REASON) {
    return { label: "Rééquilibrage des hauts-faits", href: "/hauts-faits" };
  }
  // « Tout désenchanter » du Potodex (games/tcg/src/card-shop.ts, disenchantAllReason)
  if (DISENCHANT_ALL.test(t.reason)) return { label: t.reason, href: "/potodex" };
  const known = KNOWN[t.reason];
  if (known) return known;
  // Ajustement d'un admin (packages/economy/src/admin.ts) : le motif est une phrase écrite par l'admin.
  if (t.actorId !== null || t.idempotencyKey.startsWith("admin:")) {
    return {
      label: `${t.amount > 0 ? "Cadeau d'un admin" : "Reprise par un admin"} : ${t.reason}`,
    };
  }
  return {
    label: `${t.amount > 0 ? "Gain" : "Dépense"} de ${BRAND.currency.plural}`,
  };
}
