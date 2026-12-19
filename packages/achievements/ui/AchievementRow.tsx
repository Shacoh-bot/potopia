import { Badge, cx } from "@app/ui";
import { AchievementIcon } from "./AchievementIcon";
import { type AchievementRowModel, formatUnlockDate } from "./progress";

/* Ligne d'un haut-fait et barre de progression (présentation pure, rendu serveur ou client). */

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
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
        "border-border rounded-theme target:ring-accent flex scroll-mt-24 gap-3 border p-3 target:ring-2",
        row.locked && "border-dashed",
      )}
      // Ancre visée par l'historique de /wallet (apps/web/lib/transaction-label.ts).
      id={`hf-${row.id}`}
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
