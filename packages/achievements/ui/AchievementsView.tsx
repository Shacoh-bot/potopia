import { BRAND } from "@app/config/brand";
import { Badge, Card, cx } from "@app/ui";
import type { AchievementProgressView, UnlockView } from "../src/types";
import { AchievementIcon } from "./AchievementIcon";
import {
  type AchievementRowModel,
  achievementTotals,
  formatUnlockDate,
  groupByCategory,
} from "./progress";

/*
 * Page « Mes hauts-faits » (présentation pure) : résumé, 5 derniers déblocages, puis les hauts-faits
 * par catégorie. Les données viennent de `getProgress` et `recentUnlocks` (côté serveur).
 */

function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.round((value * 100) / max) : 0;
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="bg-surface-hover h-1.5 flex-1 overflow-hidden rounded-full"
      >
        <div className="bg-accent h-full rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-muted text-xs tabular-nums">
        {value} / {max}
      </span>
    </div>
  );
}

export function AchievementRow({ row }: { row: AchievementRowModel }) {
  return (
    <li
      className={cx(
        "border-border rounded-theme flex gap-3 border p-3",
        row.locked && "border-dashed",
      )}
      data-achievement={row.id}
      data-locked={row.locked ? "" : undefined}
    >
      <AchievementIcon
        achievementId={row.id}
        rank={row.rank}
        tier={row.tier}
        tierCount={row.tierCount}
        locked={row.locked}
        hiddenLocked={row.hiddenLocked}
        size={56}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cx("text-sm font-semibold", row.locked ? "text-muted" : "text-text")}>
            {row.name}
          </span>
          {row.status ? <Badge>{row.status}</Badge> : null}
          {row.reviewAtSetEnd ? <Badge tone="accent">À revoir à la fin du set</Badge> : null}
        </div>
        <p className="text-muted text-xs">
          {row.hiddenLocked ? (
            <span className="italic">Indice : {row.description}</span>
          ) : (
            row.description
          )}
        </p>
        {row.tierCount > 1 ? (
          <ProgressBar
            value={row.unlockedCount}
            max={row.tierCount}
            label={`Paliers de ${row.name}`}
          />
        ) : null}
        <p className="text-muted flex flex-wrap gap-x-3 text-xs">
          <span>
            {row.lastUnlockedAt
              ? `${row.tierCount > 1 ? "Dernier palier le" : "Débloqué le"} ${formatUnlockDate(row.lastUnlockedAt)}`
              : "Pas encore débloqué"}
          </span>
          {row.next ? <span>{row.next}</span> : null}
          <span>{row.memberShare} % des membres</span>
        </p>
      </div>
    </li>
  );
}

export function RecentUnlocks({ unlocks }: { unlocks: readonly UnlockView[] }) {
  if (unlocks.length === 0)
    return <p className="text-muted text-sm">Aucun haut-fait débloqué pour l&apos;instant.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {unlocks.map((u) => (
        <li key={u.unlockId} className="flex items-center gap-3">
          <AchievementIcon
            achievementId={u.achievementId}
            rank={u.rank}
            tier={u.tier}
            tierCount={u.tierCount}
            size={40}
          />
          <span className="min-w-0 flex-1 text-sm">
            <span className="text-text font-medium">{u.name}</span>
            {u.tierCount > 1 ? (
              <span className="text-muted">
                {" "}
                · palier {u.tier + 1} / {u.tierCount}
                {u.tierName ? ` · ${u.tierName}` : ""}
              </span>
            ) : null}
          </span>
          <span className="text-muted text-xs">{formatUnlockDate(u.unlockedAt)}</span>
        </li>
      ))}
    </ul>
  );
}

export interface AchievementsViewProps {
  progress: readonly AchievementProgressView[];
  recent: readonly UnlockView[];
  /** PotoCoins réellement gagnés par les hauts-faits (0 tant que les récompenses sont fermées). */
  coinsEarned: number;
  /** Date de départ du suivi (ISO), null si absente. */
  trackingStart: string | null;
}

export function AchievementsView({
  progress,
  recent,
  coinsEarned,
  trackingStart,
}: AchievementsViewProps) {
  const totals = achievementTotals(progress);
  const groups = groupByCategory(progress);
  return (
    <div className="flex flex-col gap-4">
      <Card title="Mes hauts-faits">
        <div className="flex flex-col gap-3">
          <p className="text-text text-sm" data-testid="achievements-total">
            <strong className="text-accent text-lg">{totals.achievements}</strong> /{" "}
            {totals.achievementsTotal} hauts-faits débloqués · {totals.tiers} / {totals.tiersTotal}{" "}
            paliers · {BRAND.currency.plural} gagnés : {coinsEarned}
          </p>
          <ProgressBar
            value={totals.tiers}
            max={totals.tiersTotal}
            label="Paliers débloqués, tous hauts-faits confondus"
          />
          <p className="text-muted text-xs">
            {trackingStart
              ? `Compté à partir du ${formatUnlockDate(trackingStart)} : rien d'avant n'est repris.`
              : "Le suivi n'a pas encore commencé."}
          </p>
          <h3 className="text-text mt-1 text-sm font-semibold">Derniers déblocages</h3>
          <RecentUnlocks unlocks={recent} />
        </div>
      </Card>
      {groups.map((group) => (
        <Card
          key={group.category}
          title={`${group.category} · ${group.unlocked} / ${group.rows.length}`}
        >
          <ul className="grid gap-2 lg:grid-cols-2">
            {group.rows.map((row) => (
              <AchievementRow key={row.id} row={row} />
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
