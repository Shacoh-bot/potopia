"use client";

import { Modal } from "@app/ui";
import { useState } from "react";
import { AchievementIcon } from "./AchievementIcon";
import { formatUnlockDate, type RecentUnlockModel } from "./progress";

/*
 * « Derniers déblocages » de la page « Mes hauts-faits » : chaque ligne est un bouton qui ouvre le
 * détail du haut-fait (nom, condition, palier, date) dans la fenêtre du site (`Modal` de @app/ui,
 * basée sur <dialog> : focus, Échap et clic dehors gérés par le navigateur). Un caché débloqué
 * montre son vrai nom.
 */

/** Palier « 2 / 5 · Nom du palier », null pour un haut-fait simple. */
export function tierText(unlock: RecentUnlockModel): string | null {
  if (unlock.tierCount <= 1) return null;
  return `${unlock.tier + 1} / ${unlock.tierCount}${unlock.tierName ? ` · ${unlock.tierName}` : ""}`;
}

/** Contenu du détail d'un déblocage (présentation pure). */
export function RecentUnlockDetail({ unlock }: { unlock: RecentUnlockModel }) {
  const tier = tierText(unlock);
  return (
    <div className="flex gap-3" data-testid="recent-unlock-detail">
      <AchievementIcon
        achievementId={unlock.achievementId}
        rank={unlock.rank}
        tier={unlock.tier}
        tierCount={unlock.tierCount}
        size={72}
      />
      <dl className="grid min-w-0 flex-1 gap-x-3 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="text-muted">Haut-fait</dt>
        <dd className="text-text font-semibold">{unlock.name}</dd>
        <dt className="text-muted">Condition</dt>
        <dd className="text-text">{unlock.condition ?? "Haut-fait retiré du catalogue."}</dd>
        {tier ? (
          <>
            <dt className="text-muted">Palier</dt>
            <dd className="text-text">
              {tier}
              {unlock.tierLabel ? <span className="text-muted"> ({unlock.tierLabel})</span> : null}
            </dd>
          </>
        ) : null}
        <dt className="text-muted">Débloqué le</dt>
        <dd className="text-text">{formatUnlockDate(unlock.unlockedAt)}</dd>
      </dl>
    </div>
  );
}

export function RecentUnlocks({ unlocks }: { unlocks: readonly RecentUnlockModel[] }) {
  const [selected, setSelected] = useState<RecentUnlockModel | null>(null);
  const [open, setOpen] = useState(false);
  if (unlocks.length === 0)
    return <p className="text-muted text-sm">Aucun haut-fait débloqué pour l&apos;instant.</p>;
  return (
    <>
      <ul className="flex flex-col gap-1">
        {unlocks.map((u) => {
          const tier = tierText(u);
          return (
            <li key={u.unlockId}>
              <button
                type="button"
                className="hover:bg-surface-hover rounded-theme flex w-full items-center gap-3 p-1 text-left"
                aria-haspopup="dialog"
                title="Voir le détail"
                onClick={() => {
                  setSelected(u);
                  setOpen(true);
                }}
              >
                <AchievementIcon
                  achievementId={u.achievementId}
                  rank={u.rank}
                  tier={u.tier}
                  tierCount={u.tierCount}
                  size={40}
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="text-text font-medium">{u.name}</span>
                  {tier ? <span className="text-muted"> · palier {tier}</span> : null}
                  {u.summary ? <span className="text-muted block text-xs">{u.summary}</span> : null}
                </span>
                <span className="text-muted text-xs">{formatUnlockDate(u.unlockedAt)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} title={selected?.name ?? "Haut-fait"}>
        {selected ? <RecentUnlockDetail unlock={selected} /> : null}
      </Modal>
    </>
  );
}
