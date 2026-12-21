/*
 * Retenue des révélations pendant l'ouverture d'un paquet (navigateur seulement).
 *
 * Un haut-fait débloqué par le contenu d'un paquet (Alt Art, SR, SSR, Potodex…) est écrit en base
 * dès le clic sur « Ouvrir », avec sa récompense en pièces. L'afficher aussitôt (toast, solde qui
 * monte) trahirait le contenu avant que les cartes soient retournées (demande du 21/12, même
 * logique que l'activité récente depuis #225). Tant qu'une retenue est posée :
 * - le toast des hauts-faits ne lit pas les déblocages (ils restent « pas vus » en base) ;
 * - le solde affiché reste celui d'avant l'ouverture.
 * Quand la dernière retenue est levée (écran d'ouverture fermé, page quittée), les abonnés aux
 * écritures du site relisent tout (`notifySiteWrite`) : le toast et le nouveau solde arrivent.
 * Onglet fermé pendant l'ouverture : rien n'a été marqué vu, le toast s'affiche à la visite suivante.
 * Seuls la lecture et l'affichage changent : déblocage et récompense en base sont inchangés.
 */

import { useSyncExternalStore } from "react";
import { notifySiteWrite } from "@/lib/site-writes";

type Listener = () => void;

let holds = 0;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of [...listeners]) listener();
}

/** Vrai tant qu'une ouverture de paquet est à l'écran : rien de ce qu'elle débloque ne s'affiche. */
export function revealsHeld(): boolean {
  return holds > 0;
}

/**
 * Pose une retenue ; renvoie la fonction qui la lève (sans effet au second appel). La dernière
 * levée prévient les abonnés aux écritures du site, qui relisent toast et solde.
 */
export function holdReveals(): () => void {
  holds++;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    emit();
    if (holds === 0) notifySiteWrite();
  };
}

/** Abonne `listener` aux poses et levées de retenue ; renvoie le désabonnement. */
export function onRevealHoldChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Retenue en cours (composants React), relu à chaque pose ou levée. */
export function useRevealsHeld(): boolean {
  return useSyncExternalStore(onRevealHoldChange, revealsHeld, () => false);
}
