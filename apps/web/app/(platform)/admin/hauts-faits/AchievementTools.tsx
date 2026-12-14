"use client";

import type { UnlockView } from "@app/achievements";
import { pushAchievementToasts } from "@app/achievements/ui";
import { Button, Modal } from "@app/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { recomputeAchievementsForAll, startAchievements } from "@/app/actions/achievements";

/**
 * « Démarrer les hauts-faits » (interrupteur) : confirmation explicite dans une fenêtre, puis la
 * server action vide l'historique des cartes obtenues et pose la date de départ. Pas d'extinction
 * ici (voir docs/ARCHITECTURE.md).
 */
export function StartTrackingButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<string | null>(null);

  function confirm() {
    setStatus(null);
    startTransition(async () => {
      try {
        const r = await startAchievements({ confirm: true });
        setStatus(r.started ? "Hauts-faits démarrés." : "Les hauts-faits étaient déjà démarrés.");
        setOpen(false);
        router.refresh();
      } catch {
        setStatus("Démarrage impossible.");
        setOpen(false);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button onClick={() => setOpen(true)} disabled={pending}>
          Démarrer les hauts-faits
        </Button>
      </div>
      {status ? (
        <p role="status" className="text-muted text-sm">
          {status}
        </p>
      ) : null}
      <Modal
        open={open}
        title="Démarrer les hauts-faits ?"
        onClose={() => {
          if (!pending) setOpen(false);
        }}
      >
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-text">Les déblocages compteront à partir de maintenant.</p>
          <p className="text-muted">
            L&apos;historique des cartes obtenues est vidé : une carte obtenue avant ne comptera
            jamais. Pas de retour en arrière depuis le site.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Annuler
            </Button>
            <Button onClick={confirm} disabled={pending}>
              {pending ? "Démarrage…" : "Démarrer"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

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
