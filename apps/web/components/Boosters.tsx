"use client";

/**
 * Boosters des membres, côté navigateur : bloc étroit du cadre avatar (dos de carte + nombre à
 * ouvrir, à côté du solde), boosters du jour sous le compte (accueil), achat et ouverture de la
 * page /boosters. Rien n'est gardé dans le navigateur : chiffres reçus du serveur, achats et
 * ouvertures par server actions (`app/(platform)/boosters/actions.ts`), qui rafraîchissent la page.
 */
import { formatCurrency } from "@app/config/brand";
import { CardBack, type WarmUpLook } from "@app/tcg/ui";
import Link from "next/link";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import {
  buyBoosterAction,
  bonusDebloqueAction,
  claimFreeBoosterAction,
  openMemberBoosterAction,
} from "@/app/(platform)/boosters/actions";
import type { FreeBoosterKind } from "@app/tcg";
import { BoosterOpener } from "@/app/(platform)/admin/boosters/BoosterOpener";
import type { Pack } from "@/app/(platform)/admin/boosters/pack";

/** Miniature du vrai dos des cartes du TCG (`CardBack`), figée. */
function Paquet({ gris, className }: { gris?: boolean; className: string }) {
  return (
    <span
      aria-hidden
      className={`block shrink-0 overflow-hidden [&>svg]:h-full [&>svg]:w-full ${className} ${
        gris ? "brightness-75 grayscale" : ""
      }`}
    >
      <CardBack animated={false} />
    </span>
  );
}

// ---------------------------------------------------------------- cadre avatar

/**
 * Cadre avatar : le bloc Boosters, étroit (nombre à ouvrir écrit sur le dos de carte, lien vers /boosters), et
 * la monnaie (PotoCoin cliquable vers /wallet + montant) sur la même ligne.
 */
export function LigneCompte({ toOpen, monnaie }: { toOpen: number; monnaie: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href="/boosters"
        aria-label={`Boosters : ${toOpen} à ouvrir`}
        title={
          toOpen > 0
            ? `${toOpen} booster${toOpen > 1 ? "s" : ""} à ouvrir`
            : "Aucun booster à ouvrir"
        }
        className="hover:border-accent/70 flex flex-none items-center gap-2 rounded-full border border-(--frame) py-1 pr-3 pl-1.5"
      >
        {/* nombre à ouvrir au milieu du dos de carte (atténué pour que le chiffre ressorte) :
            16 px demi-gras, chiffres à chasse fixe ; 13 px puis 10 px resserrés à 10 et 100 */}
        <span className="relative">
          <Paquet className="h-7 w-5 rounded-[2px] brightness-[0.65]" />
          <span
            className={`absolute inset-0 grid place-items-center leading-none font-semibold text-white tabular-nums [text-shadow:0_1px_2px_rgb(0_0_0/0.85)] ${
              toOpen >= 100
                ? "text-[10px] tracking-tighter"
                : toOpen >= 10
                  ? "text-[13px] tracking-tighter"
                  : "text-base"
            }`}
          >
            {toOpen}
          </span>
        </span>
        <span className="ml-1 text-sm font-bold">Boosters</span>
      </Link>
      {monnaie}
    </div>
  );
}

// ---------------------------------------------------------------- boosters du jour (accueil)

/** Où en sont les deux boosters gratuits du jour (lu par `getBoosterStatus`). */
export type BoostersDuJourEtat = {
  dailyTaken: boolean;
  bonusUnlocked: boolean;
  bonusTaken: boolean;
};

/**
 * Les 2 boosters gratuits, dans la colonne de gauche entre le compte et l'activité, sur toutes les
 * pages : « Daily » et « Défi » (débloqué en finissant un jeu du jour : DOUZE, TROIS
 * ou Pose JoJo, relu après chaque coup joué, événement `potopia:partie-jouee`). Un clic sur une
 * tuile disponible ajoute le booster au stock (bloc Boosters du cadre avatar, +1) sans l'ouvrir ni
 * changer de page ; la tuile reste, grisée, « Déjà pris ». Le lendemain, elles reviennent.
 */
export function BoostersDuJour({ etat }: { etat: BoostersDuJourEtat }) {
  const [pending, startTransition] = useTransition();
  // pris à l'instant : grisé sans attendre le rafraîchissement du serveur
  const [prisIci, setPrisIci] = useState<FreeBoosterKind[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  // débloqué à l'instant (partie du jour finie sur cette page) : la colonne de gauche n'est pas
  // rechargée par un coup joué, on relit le bonus après chaque coup tant qu'il est verrouillé
  const [debloqueIci, setDebloqueIci] = useState(false);
  const verrouille = !etat.bonusUnlocked && !etat.bonusTaken && !debloqueIci;
  useEffect(() => {
    if (!verrouille) return;
    const relire = () => {
      void bonusDebloqueAction()
        .then((ok) => ok && setDebloqueIci(true))
        .catch(() => {});
    };
    window.addEventListener("potopia:partie-jouee", relire);
    return () => window.removeEventListener("potopia:partie-jouee", relire);
  }, [verrouille]);
  const pris = (k: FreeBoosterKind, serveur: boolean) => serveur || prisIci.includes(k);
  const jour = pris("DAILY", etat.dailyTaken) ? "pris" : "dispo";
  const bonus = pris("BONUS", etat.bonusTaken)
    ? "pris"
    : etat.bonusUnlocked || debloqueIci
      ? "dispo"
      : "verrou";
  const prendre = (k: FreeBoosterKind) =>
    startTransition(async () => {
      setErreur(null);
      const r = await claimFreeBoosterAction(k);
      if (r.ok) setPrisIci((l) => [...l, k]);
      else setErreur(r.error);
    });
  const case_ = (
    nom: string,
    sous: string,
    k: FreeBoosterKind,
    e: "dispo" | "pris" | "verrou",
    aide: string,
  ) => {
    const contenu = (
      <>
        <Paquet gris={e !== "dispo"} className="h-11 w-8 rounded-[3px]" />
        <span className="min-w-0">
          <b className="block">{nom}</b>
          <small className="text-muted block text-xs">
            {e === "pris" ? "Déjà pris ✓" : e === "verrou" ? `🔒 ${sous}` : sous}
          </small>
        </span>
      </>
    );
    const classes =
      "text-text flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-(--frame) p-2 text-left text-sm";
    return e === "dispo" ? (
      <button
        type="button"
        title={aide}
        disabled={pending}
        onClick={() => prendre(k)}
        className={`${classes} booster-brille cursor-pointer transition-transform hover:-translate-y-0.5 disabled:cursor-wait`}
      >
        {contenu}
      </button>
    ) : (
      <div title={aide} className={`${classes} opacity-60`}>
        {contenu}
      </div>
    );
  };
  return (
    <section className="theme-frame rounded-theme shrink-0 p-4">
      {/* titre seul, sans icône (choix de l'utilisateur) */}
      <div className="mb-2 text-sm font-bold">Boosters gratuits</div>
      <div className="flex gap-2">
        {case_(
          "Daily",
          "Offert chaque jour",
          "DAILY",
          jour,
          "Un booster gratuit chaque jour : un clic l'ajoute à tes boosters",
        )}
        {case_(
          "Défi",
          "Finis DOUZE, TROIS ou Pose JoJo",
          "BONUS",
          bonus,
          "Débloqué en finissant la partie du jour de DOUZE, TROIS ou Pose JoJo",
        )}
      </div>
      {erreur && <p className="mt-2 text-xs text-red-400">{erreur}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- page /boosters

/** Achat d'un booster : bouton, prix, achats de la semaine ; refus du serveur affichés tels quels. */
export function BoosterShop({
  balance,
  price,
  purchases,
  limit,
}: {
  balance: number;
  price: number;
  purchases: number;
  limit: number;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const plein = purchases >= limit;
  const assez = balance >= price;
  return (
    <section className="theme-frame rounded-theme flex flex-col items-start gap-1 p-4">
      <button
        type="button"
        disabled={plein || !assez || pending}
        aria-busy={pending || undefined}
        title={
          plein
            ? "Limite de la semaine atteinte : reviens lundi"
            : !assez
              ? "Solde insuffisant"
              : undefined
        }
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await buyBoosterAction();
            if (!result.ok) setError(result.error);
          })
        }
        className="bg-accent text-bg rounded-lg px-5 py-2 text-sm font-bold disabled:cursor-default disabled:opacity-50"
      >
        Acheter
      </button>
      <span className="text-sm font-semibold">{formatCurrency(price)}</span>
      <small className="text-muted text-[11px]">
        {purchases}/{limit} cette semaine
      </small>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
    </section>
  );
}

/** La vraie ouverture (animation, sons, effets) des boosters de l'inventaire du membre. */
export function BoostersOpening(props: {
  setCode: string;
  fonts: string;
  looks: WarmUpLook[];
  next: Pack | null;
  remaining: number;
}) {
  return <BoosterOpener {...props} openAction={openMemberBoosterAction} />;
}
