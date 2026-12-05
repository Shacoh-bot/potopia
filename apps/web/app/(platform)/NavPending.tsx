"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import Loading from "./loading";

/** Délai avant l'écran : une page déjà préchargée s'ouvre sans clignotement de la mascotte. */
const SHOW_AFTER_MS = 120;
/** Garde-fou : une navigation annulée ou en erreur ne laisse jamais l'écran affiché. */
const GIVE_UP_MS = 15000;

/** Lien interne vers une autre page, ouvert dans cet onglet par un clic simple. */
function internalTarget(e: MouseEvent): URL | null {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
    return null;
  }
  const a = (e.target as Element | null)?.closest?.("a[href]");
  if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== "_self") || a.download) {
    return null;
  }
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return null;
  // même page (autre filtre, autre ancre) : souvent instantané, pas d'écran
  if (url.pathname === location.pathname) return null;
  return url;
}

/**
 * Écran de chargement (la mascotte de `loading.tsx`) montré DÈS le clic sur un lien interne (perf
 * P5, 05/12) : sans lui, Next attend la réponse du serveur (session, notifications du layout)
 * avant d'afficher quoi que ce soit, et le clic semble « ne rien faire ». Le contenu reste monté
 * (caché) et revient tel quel si la navigation n'aboutit pas.
 */
export function NavPending({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let show = 0;
    let giveUp = 0;
    const onClick = (e: MouseEvent) => {
      if (!internalTarget(e)) return;
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      show = window.setTimeout(() => setPending(true), SHOW_AFTER_MS);
      giveUp = window.setTimeout(() => setPending(false), GIVE_UP_MS);
    };
    // Phase de CAPTURE : le <Link> de Next annule toujours le clic (preventDefault) pour naviguer
    // lui-même ; écouté après lui, NavPending ne voyait jamais rien (vu au navigateur le 05/12). Un
    // lien dont le clic est annulé sans navigation est rattrapé par GIVE_UP_MS.
    document.addEventListener("click", onClick, true);
    const reset = () => {
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      setPending(false);
    };
    window.addEventListener("popstate", reset);
    window.addEventListener("potopia:nav-done", reset);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", reset);
      window.removeEventListener("potopia:nav-done", reset);
      reset();
    };
  }, []);

  // nouvelle page affichée : l'écran s'efface (et un délai encore en attente est annulé)
  useEffect(() => {
    window.dispatchEvent(new Event("potopia:nav-done"));
  }, [pathname]);

  return (
    <>
      {/* .page-stagger (apparition en cascade des blocs de la page) : porté ici, juste au-dessus */}
      <div className="page-stagger" hidden={pending}>
        {children}
      </div>
      {pending && <Loading />}
    </>
  );
}
