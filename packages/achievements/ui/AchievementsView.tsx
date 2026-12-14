import { BRAND } from "@app/config/brand";
import { Card } from "@app/ui";
import type { AchievementProgressView, UnlockView } from "../src/types";
import { AchievementBrowser } from "./AchievementBrowser";
import { ProgressBar } from "./AchievementRow";
import {
  achievementRow,
  achievementTotals,
  formatUnlockDate,
  recentUnlockModels,
} from "./progress";
import { RecentUnlocks } from "./RecentUnlocks";

/*
 * Page « Mes hauts-faits » : résumé, 5 derniers déblocages (cliquables pour leur détail), puis les
 * hauts-faits par catégorie avec recherche et filtre. Les données viennent de `getProgress` et
 * `recentUnlocks` (côté serveur) ; ce composant, rendu côté serveur, met les lignes en forme
 * avant de les passer aux composants client : rien d'un caché pas encore débloqué n'en sort.
 */

export interface AchievementsViewProps {
  progress: readonly AchievementProgressView[];
  recent: readonly UnlockView[];
  /** PotoCoins réellement gagnés par les hauts-faits (0 tant que les récompenses sont fermées). */
  coinsEarned: number;
  /** Date de départ du suivi (ISO), null tant que les hauts-faits ne sont pas démarrés. */
  trackingStart: string | null;
}

export function AchievementsView({
  progress,
  recent,
  coinsEarned,
  trackingStart,
}: AchievementsViewProps) {
  const totals = achievementTotals(progress);
  const rows = progress.map(achievementRow);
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
          {trackingStart ? (
            <p className="text-muted text-xs">
              Compté à partir du {formatUnlockDate(trackingStart)} : rien d&apos;avant n&apos;est
              repris.
            </p>
          ) : (
            <p
              role="status"
              className="border-border rounded-theme border border-dashed px-3 py-2 text-sm"
              data-testid="achievements-off"
            >
              Hauts-faits pas encore démarrés : rien n&apos;est compté pour l&apos;instant.
            </p>
          )}
          <h3 className="text-text mt-1 text-sm font-semibold">Derniers déblocages</h3>
          <RecentUnlocks unlocks={recentUnlockModels(recent, progress)} />
        </div>
      </Card>
      <AchievementBrowser rows={rows} />
    </div>
  );
}
