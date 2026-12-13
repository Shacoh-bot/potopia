"use client";

import type { UnlockView } from "@app/achievements";
import { pushAchievementToasts } from "@app/achievements/ui";
import { Button } from "@app/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { recomputeAchievementsForAll } from "@/app/actions/achievements";

/** « Recalculer pour tous » : rejoue l'évaluation de chaque membre (idempotent, rien n'est crédité). */
export function RecomputeButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<string | null>(null);

  function run() {
    setStatus(null);
    startTransition(async () => {
      try {
        const r = await recomputeAchievementsForAll();
        setStatus(
          `Recalcul fait : ${r.members} membre${r.members > 1 ? "s" : ""}, ${r.unlocked} nouveau${
            r.unlocked > 1 ? "x" : ""
          } déblocage${r.unlocked > 1 ? "s" : ""}${r.failed ? `, ${r.failed} en échec (voir les journaux)` : ""}.`,
        );
        router.refresh();
      } catch {
        setStatus("Recalcul impossible.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button onClick={run} disabled={pending}>
          {pending ? "Recalcul…" : "Recalculer pour tous"}
        </Button>
      </div>
      {status ? (
        <p role="status" className="text-muted text-sm">
          {status}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Rejoue des toasts de démonstration (rien en base : ni déblocage, ni « vu ») pour voir le toast
 * « Le coffre » : 1 succès, 4 empilés, ou 7 (4 + file d'attente).
 */
export function DemoToastButtons({ demo }: { demo: UnlockView[] }) {
  function play(n: number) {
    const stamp = Date.now();
    pushAchievementToasts(
      demo.slice(0, n).map((u, i) => ({ ...u, unlockId: `demo-${stamp}-${i}` })),
      { markSeen: false },
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => play(1)}>
        1 succès
      </Button>
      <Button variant="secondary" size="sm" onClick={() => play(4)}>
        4 d&apos;un coup
      </Button>
      <Button variant="secondary" size="sm" onClick={() => play(demo.length)}>
        {demo.length} d&apos;un coup (file d&apos;attente)
      </Button>
    </div>
  );
}
