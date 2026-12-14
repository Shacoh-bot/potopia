import {
  ACHIEVEMENTS,
  achievementAdminStats,
  rankOf,
  type AchievementTracking,
  type UnlockView,
} from "@app/achievements";
import { BRAND } from "@app/config/brand";
import { Card } from "@app/ui";
import type { Metadata } from "next";
import { getCurrentAdmin } from "@/lib/session";
import { AchievementTable } from "./AchievementTable";
import { DemoToastButtons, RecomputeButton, StartTrackingButton } from "./AchievementTools";
import { TRACKING_LABELS } from "./labels";

export const metadata: Metadata = { title: "Hauts-faits" };

/** Toasts de démo : quelques hauts-faits du catalogue (palier, caché, rangs variés), rien en base. */
const DEMO: [id: string, tier: number][] = [
  ["douze-parfait", 3],
  ["tcg-ssr", 5],
  ["anim-sonic", 2],
  ["douze-jours", 1],
  ["meta-platine", 0],
  ["emeraude-rouge", 0],
  ["theme-jojo", 0],
];

function demoUnlocks(): UnlockView[] {
  return DEMO.flatMap(([id, wanted]) => {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return [];
    const tier = def.tiers.length > 0 ? Math.min(wanted, def.tiers.length - 1) : 0;
    const step = def.tiers[tier];
    return [
      {
        unlockId: `demo-${id}`,
        achievementId: def.id,
        tier,
        tierCount: Math.max(1, def.tiers.length),
        name: def.name,
        ...(step ? { tierName: step.name } : {}),
        rank: rankOf(step?.proposedCoins ?? def.proposedCoins),
        hidden: def.hidden,
        unlockedAt: new Date(0).toISOString(),
        coins: 0,
      },
    ];
  });
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const dateTime = new Intl.DateTimeFormat(BRAND.locale, {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: BRAND.timeZone,
});

/**
 * Admin des hauts-faits : interrupteur (démarrage), ouverture, déblocages par haut-fait (avec
 * recherche et filtre), recalcul pour tous (seulement une fois démarrés) et toasts de démonstration.
 */
export default async function AdminAchievementsPage() {
  await getCurrentAdmin();
  const stats = await achievementAdminStats();
  const unlocked = stats.rows.filter((r) => r.unlocks > 0).length;
  return (
    <div className="flex flex-col gap-4">
      <Card title="Interrupteur">
        <div className="flex flex-col gap-3 text-sm">
          <p data-testid="achievements-switch">
            {stats.trackingStart ? (
              <>
                <strong className="text-text">
                  Allumé depuis le {dateTime.format(stats.trackingStart)}
                </strong>{" "}
                <span className="text-muted">(rien d&apos;avant n&apos;est compté)</span>
              </>
            ) : (
              <>
                <strong className="text-text">Éteint (pas commencé)</strong>{" "}
                <span className="text-muted">
                  : aucun déblocage, compteur ni toast n&apos;est enregistré.
                </span>
              </>
            )}
          </p>
          {stats.trackingStart ? null : <StartTrackingButton />}
        </div>
      </Card>
      <Card title="Hauts-faits">
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
          <dt className="text-muted">État</dt>
          <dd data-testid="achievements-state">
            {stats.open ? "Ouverts à tous les membres" : "Fermés : visibles des admins seulement"}
          </dd>
          <dt className="text-muted">{BRAND.currency.plural}</dt>
          <dd>
            {stats.coinsEnabled ? "Récompenses ouvertes" : "Pas encore attribués (0 crédité)"}
          </dd>
          <dt className="text-muted">Catalogue</dt>
          <dd>
            {ACHIEVEMENTS.length} hauts-faits :{" "}
            {(Object.keys(TRACKING_LABELS) as AchievementTracking[])
              .map((t) => `${stats.byTracking[t]} ${TRACKING_LABELS[t]}`)
              .join(", ")}
          </dd>
          <dt className="text-muted">Déblocages</dt>
          <dd>
            {[
              plural(stats.totalUnlocks, "palier débloqué", "paliers débloqués"),
              plural(
                unlocked,
                "haut-fait obtenu au moins une fois",
                "hauts-faits obtenus au moins une fois",
              ),
              plural(stats.members, "membre concerné", "membres concernés"),
            ].join(", ")}
          </dd>
        </dl>
      </Card>
      <Card title="Recalcul">
        {stats.trackingStart ? (
          <>
            <p className="text-muted mb-3 text-sm">
              Rejoue l&apos;évaluation de tous les hauts-faits pour chaque membre, sur les actions
              faites depuis la date de départ. Sans risque : un second passage n&apos;ajoute rien.
            </p>
            <RecomputeButton />
          </>
        ) : (
          <p className="text-muted text-sm">
            Disponible une fois les hauts-faits démarrés (rien n&apos;est compté avant).
          </p>
        )}
      </Card>
      <Card title="Toast de démonstration">
        <p className="text-muted mb-3 text-sm">
          Affiche le toast « Le coffre » avec le son, sans rien écrire en base.
        </p>
        <DemoToastButtons demo={demoUnlocks()} />
      </Card>
      <Card title="Par haut-fait">
        <AchievementTable rows={stats.rows} />
      </Card>
    </div>
  );
}
