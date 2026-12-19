"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  POTODEX_SORT_COOKIE,
  POTODEX_SORT_LABELS,
  POTODEX_SORTS,
  type PotodexSort,
  potodexHref,
} from "./tri-options";

/** Attente après la dernière touche avant de relire le Potodex (ms). */
const SEARCH_DELAY = 250;

/**
 * Barre du Potodex membre : recherche instantanée (nom, type, famille, texte d'effet des cartes
 * trouvées) et tri. La page se relit côté serveur (adresse remplacée, retour à la page 1) ; le tri
 * est aussi gardé dans un cookie de session, donc retrouvé en revenant au Potodex pendant la visite.
 */
export function PotodexControls({
  set,
  q,
  sort,
  shown,
}: {
  set: string;
  q: string;
  sort: PotodexSort;
  /** Cases qui passent la recherche (affiché seulement pendant une recherche). */
  shown: number;
}) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const go = (next: { q: string; sort: PotodexSort }) =>
    start(() => router.replace(potodexHref(set, next), { scroll: false }));

  return (
    <div className="flex flex-wrap items-center gap-3" aria-busy={pending}>
      <label className="flex min-w-56 flex-1 items-center gap-2">
        <span className="sr-only">Chercher une carte</span>
        <input
          type="search"
          value={text}
          placeholder="Chercher une carte (nom, type, effet)…"
          className="border-border bg-surface text-text focus:border-accent w-full rounded-full border px-4 py-1.5 text-sm outline-none"
          onChange={(e) => {
            const value = e.target.value;
            setText(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => go({ q: value, sort }), SEARCH_DELAY);
          }}
        />
      </label>
      <label className="text-muted flex items-center gap-2 text-sm">
        Trier par
        <select
          value={sort}
          className="border-border bg-surface text-text rounded-full border px-3 py-1.5 text-sm"
          onChange={(e) => {
            const next = e.target.value as PotodexSort;
            // cookie de session : gardé jusqu'à la fermeture du navigateur
            document.cookie = `${POTODEX_SORT_COOKIE}=${next}; path=/; SameSite=Lax`;
            clearTimeout(timer.current);
            go({ q: text, sort: next });
          }}
        >
          {POTODEX_SORTS.map((s) => (
            <option key={s} value={s}>
              {POTODEX_SORT_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      {q.trim() && (
        <span className="text-muted text-sm tabular-nums" role="status">
          {shown === 0 ? "Aucune carte trouvée" : `${shown} carte${shown > 1 ? "s" : ""}`}
        </span>
      )}
    </div>
  );
}
