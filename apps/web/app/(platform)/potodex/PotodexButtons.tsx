"use client";

import { useState, useTransition } from "react";
import {
  buyCardAction,
  disenchantAction,
  disenchantAllAction,
  type PotodexResult,
  toggleFavoriteAction,
} from "./actions";

/** Message d'erreur sous un bouton du Potodex (refus du serveur, en français). */
function Refus({ message }: { message: string | null }) {
  return message ? (
    <span role="alert" className="max-w-52 text-center text-[11px] text-amber-400">
      {message}
    </span>
  ) : null;
}

/**
 * Petite étoile sous une carte possédée : favorite (3 au plus, refus expliqué à la 4e). L'état
 * vient du serveur (la page est rafraîchie après chaque bascule).
 */
export function FavoriteStar({ cardId, favorite }: { cardId: string; favorite: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const label = favorite ? "Retirer des favorites" : "Ajouter aux favorites (3 au plus)";
  return (
    <span className="flex flex-col items-center">
      <button
        type="button"
        disabled={pending}
        aria-pressed={favorite}
        aria-label={label}
        title={label}
        onClick={() =>
          start(async () => {
            const result = await toggleFavoriteAction(cardId);
            setError(result.ok ? null : result.error);
          })
        }
        className={`text-xl leading-none transition-transform hover:scale-125 ${favorite ? "text-amber-400" : "text-muted"}`}
      >
        {favorite ? "★" : "☆"}
      </button>
      <Refus message={error} />
    </span>
  );
}

/**
 * Bouton d'achat d'une carte manquante (sa version normale) ou de désenchantement d'un doublon,
 * après confirmation. Montant affiché d'avance ; refus du serveur affiché dessous.
 */
export function CardShopButton({
  kind,
  cardId,
  version = "normal",
  number,
  amount,
}: {
  kind: "buy" | "disenchant";
  cardId: string;
  version?: "normal" | "fullart";
  /** Numéro de la carte, pour la question de confirmation (« carte 07 »). */
  number: string;
  /** Montant déjà formaté (« 1 000 PotoCoins »). */
  amount: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const buy = kind === "buy";
  return (
    <span className="flex flex-col items-center gap-0.5">
      <button
        type="button"
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() => {
          const question = buy
            ? `Acheter la carte ${number} pour ${amount} ?`
            : `Désenchanter un doublon de la carte ${number} pour ${amount} ? Tu gardes au moins un exemplaire.`;
          if (!confirm(question)) return;
          start(async () => {
            const result: PotodexResult = buy
              ? await buyCardAction(cardId)
              : await disenchantAction(cardId, version);
            setError(result.ok ? null : result.error);
          });
        }}
        className="border-accent/50 text-accent hover:bg-accent/10 rounded-full border px-2.5 py-0.5 text-xs font-semibold disabled:opacity-50"
      >
        {buy ? `Acheter · ${amount}` : `Désenchanter · +${amount}`}
      </button>
      <Refus message={error} />
    </span>
  );
}

/** Question de confirmation de « Tout désenchanter » (montant déjà formaté). */
export function disenchantAllQuestion(cards: number, amount: string): string {
  const what = cards === 1 ? "1 doublon" : `${cards} doublons`;
  return `Désenchanter ${what} pour ${amount} ? Tu gardes un exemplaire de chaque carte et de chaque version (normale et Alt Art).`;
}

/**
 * « Tout désenchanter » : tous les doublons du membre (sets publiés) en une fois, après
 * confirmation du nombre et du gain total. Désactivé, avec son texte, sans aucun doublon.
 */
export function DisenchantAllButton({
  cards,
  total,
  amount,
}: {
  /** Exemplaires en trop (tout sauf un de chaque version). */
  cards: number;
  /** Gain total en PotoCoins. */
  total: number;
  /** `total` déjà formaté (« 1 540 PotoCoins »). */
  amount: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const none = cards === 0;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <button
        type="button"
        disabled={none || pending}
        aria-busy={pending || undefined}
        title={none ? "Aucun doublon : tu as un seul exemplaire de chaque version." : undefined}
        onClick={() => {
          if (!confirm(disenchantAllQuestion(cards, amount))) return;
          start(async () => {
            const result = await disenchantAllAction({ cards, total });
            setError(result.ok ? null : result.error);
          });
        }}
        className="border-accent/50 text-accent hover:bg-accent/10 rounded-full border px-3 py-1 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
      >
        {none
          ? "Tout désenchanter · aucun doublon"
          : `Tout désenchanter · ${cards} doublon${cards > 1 ? "s" : ""} · +${amount}`}
      </button>
      <Refus message={error} />
    </span>
  );
}
