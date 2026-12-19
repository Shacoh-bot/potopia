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

// Raisons écrites par le code (packages/achievements, games/tcg) : à garder en phase.
const ACHIEVEMENT_REASON = "achievement";
const KNOWN: Record<string, TransactionLabel> = {
  "Achat d'un booster": { label: "Achat d'un booster", href: "/boosters" },
  "Achat d'une carte manquante": { label: "Fabrication d'une carte manquante", href: "/potodex" },
  "Désenchantement d'une carte": { label: "Désenchantement d'une carte", href: "/potodex" },
};

/** `ach:<membre>:<haut-fait>:<palier>` (packages/achievements/src/rewards.ts). */
function parseAchievementKey(key: string): { id: string; tier: number } | null {
  const parts = key.split(":");
  if (parts[0] !== "ach" || parts.length < 4) return null;
  const tier = Number(parts.at(-1));
  const id = parts.at(-2);
  return id && Number.isInteger(tier) ? { id, tier } : null;
}

export function describeTransaction(
  t: LedgerLine,
  achievements: readonly AchievementDef[],
): TransactionLabel {
  if (t.reason === ACHIEVEMENT_REASON) {
    const parsed = parseAchievementKey(t.idempotencyKey);
    const def = parsed && achievements.find((a) => a.id === parsed.id);
    if (!parsed || !def) return { label: "Haut-fait débloqué", href: "/hauts-faits" };
    const tier = def.tiers.length > 0 ? def.tiers[parsed.tier] : undefined;
    return {
      label: `Haut-fait : ${def.name}${tier ? ` — ${tier.name}` : ""}`,
      href: `/hauts-faits#${achievementAnchor(def.id)}`,
    };
  }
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
