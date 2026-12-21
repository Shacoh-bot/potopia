"use client";

import { formatCurrency } from "@app/config/brand";
import { BalanceCard } from "@app/economy/ui";
import { PalaceRecord, type PalaceStats, WantedPoster } from "@app/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { z } from "zod";
import { useRevealsHeld } from "@/lib/reveal-hold";
import { onSiteWrite } from "@/lib/site-writes";

/** Lecture du solde du membre connecté (GET, jamais comptée comme une écriture). */
export const SOLDE_URL = "/api/economy/balance";
/**
 * Événement à envoyer sur `window` pour pousser un solde : `detail` = nouveau solde (nombre
 * entier) l'affiche aussitôt ; sans `detail`, le solde est relu au serveur.
 */
export const SOLDE_EVENT = "potopia:solde";
/** Délai après une écriture avant de relire le solde (regroupe les actions rapprochées). */
export const SOLDE_DELAI_MS = 250;

const SoldeReponse = z.object({ balance: z.number().int() });
const SoldePousse = z.number().int();

const SoldeContext = createContext<number | null>(null);

/**
 * Solde de PotoCoins affiché dans le cadre avatar (toutes les pages), tenu à jour sans recharger
 * ni changer de page. Le layout le lit au serveur (`initial`), puis il est relu :
 * - juste après chaque écriture du site (`onSiteWrite`) : fin de partie (jeu du jour compris),
 *   haut-fait débloqué, booster, craft, désenchantement, don admin… ;
 * - à chaque navigation (le layout n'est pas re-rendu d'une page à l'autre) ;
 * - au retour sur l'onglet (un don admin fait ailleurs) ;
 * - sur l'événement `potopia:solde` (`SOLDE_EVENT`).
 * Un nouveau rendu serveur du layout (revalidation) fait foi : `initial` remplace l'affichage.
 * Pendant l'ouverture d'un paquet (`holdReveals`), l'affichage reste figé sur le solde d'avant :
 * la récompense d'un haut-fait débloqué par le paquet ne doit pas le trahir (21/12). Le solde
 * reste relu en coulisse ; le dernier s'affiche à la sortie de l'écran d'ouverture.
 */
export function SoldeProvider({ initial, children }: { initial: number; children: ReactNode }) {
  const [solde, setSolde] = useState(initial);
  const pathname = usePathname();
  const relire = useRef<() => void>(() => undefined);

  // nouveau rendu serveur du layout : son solde remplace l'affichage (ajusté pendant le rendu)
  const [initialVu, setInitialVu] = useState(initial);
  if (initialVu !== initial) {
    setInitialVu(initial);
    setSolde(initial);
  }

  useEffect(() => {
    let vivant = true;
    let demande = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lire = async () => {
      const n = ++demande;
      try {
        const res = await fetch(SOLDE_URL, { cache: "no-store" });
        if (!res.ok) return;
        const lu = SoldeReponse.safeParse(await res.json());
        // seule la dernière lecture compte (deux actions rapprochées)
        if (lu.success && vivant && n === demande) setSolde(lu.data.balance);
      } catch {
        // réseau ou session : on relira à la prochaine action ou navigation
      }
    };
    const plusTard = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void lire(), SOLDE_DELAI_MS);
    };
    relire.current = plusTard;
    const surPousse = (e: Event) => {
      const pousse = SoldePousse.safeParse((e as CustomEvent<unknown>).detail);
      if (pousse.success) {
        demande++; // une lecture en vol, plus ancienne, ne l'écrase pas
        setSolde(pousse.data);
      } else plusTard();
    };
    const surVisible = () => {
      if (document.visibilityState === "visible") plusTard();
    };
    const desabonner = onSiteWrite(plusTard);
    window.addEventListener(SOLDE_EVENT, surPousse);
    document.addEventListener("visibilitychange", surVisible);
    return () => {
      vivant = false;
      clearTimeout(timer);
      relire.current = () => undefined;
      desabonner();
      window.removeEventListener(SOLDE_EVENT, surPousse);
      document.removeEventListener("visibilitychange", surVisible);
    };
  }, []);

  // navigation : relu à chaque changement de page (pas au premier rendu, `initial` est frais)
  const premiere = useRef(true);
  useEffect(() => {
    if (premiere.current) {
      premiere.current = false;
      return;
    }
    relire.current();
  }, [pathname]);

  // ouverture de paquet : affichage figé sur le solde du moment (ajusté pendant le rendu)
  const retenu = useRevealsHeld();
  const [fige, setFige] = useState<number | null>(null);
  if (retenu && fige === null) setFige(solde);
  if (!retenu && fige !== null) setFige(null);
  const affiche = retenu ? (fige ?? solde) : solde;

  return <SoldeContext.Provider value={affiche}>{children}</SoldeContext.Provider>;
}

/** Solde tenu à jour par `SoldeProvider` ; `repli` hors fournisseur. */
export function useSolde(repli = 0): number {
  return useContext(SoldeContext) ?? repli;
}

/** PotoCoin + montant du cadre avatar : ouvre « Ma monnaie » (/wallet). */
export function SoldeLien() {
  const solde = useSolde();
  return (
    <Link
      href="/wallet"
      aria-label={`Ma monnaie : ${formatCurrency(solde)}`}
      className="theme-balance block rounded-full transition-transform hover:scale-[1.03]"
    >
      <BalanceCard balance={solde} />
    </Link>
  );
}

/** Thème One Piece : l'avis de recherche, prime = solde à jour. */
export function SoldeWanted(props: Omit<ComponentProps<typeof WantedPoster>, "bounty">) {
  return <WantedPoster {...props} bounty={useSolde()} />;
}

/** Thème Apothicaire : le registre du Palais intérieur, solde à jour. */
export function SoldePalace({
  stats,
  ...props
}: Omit<ComponentProps<typeof PalaceRecord>, "stats"> & { stats: Omit<PalaceStats, "balance"> }) {
  return <PalaceRecord {...props} stats={{ ...stats, balance: useSolde() }} />;
}
