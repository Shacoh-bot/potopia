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
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import {
  boostersDuJourAction,
  buyBoosterAction,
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
 * Cadre avatar : le bloc Boosters, étroit (dos de carte + nombre à ouvrir, lien vers /boosters), et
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
        <span className="relative">
          <Paquet className="h-7 w-5 rounded-[2px]" />
          <span className="bg-accent text-bg absolute -top-1.5 -right-2 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-black">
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
 * Les 2 boosters gratuits du jour, dans la colonne de gauche sous le compte, sur toutes les pages
 * qui l'ont (ajout 10, 19/12 ; avant : accueil seulement) : « Du jour » et
 * « Bonus » (débloqué en finissant un jeu du jour : DOUZE, TROIS ou Pose JoJo). Un clic sur une
 * tuile disponible ajoute le booster au stock (bloc Boosters du cadre avatar, +1) sans l'ouvrir ni
 * changer de page ; la tuile reste, grisée, « Déjà pris ». Le lendemain, elles reviennent.
 */
export function BoostersDuJour({ etat }: { etat: BoostersDuJourEtat }) {
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  // pris à l'instant : grisé sans attendre le rafraîchissement du serveur
  const [prisIci, setPrisIci] = useState<FreeBoosterKind[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  // Relu à chaque changement de page : le layout (et donc `etat`) n'est pas re-rendu par une
  // navigation dans le site ; sans ça, le bonus débloqué par un jeu fini restait verrouillé
  // jusqu'au rechargement de la page (ajout 9, 19/12). Un nouvel `etat` du serveur reprend la main.
  const [frais, setFrais] = useState<{ pour: BoostersDuJourEtat; etat: BoostersDuJourEtat } | null>(
    null,
  );
  useEffect(() => {
    let annule = false;
    boostersDuJourAction()
      .then((e) => !annule && setFrais({ pour: etat, etat: e }))
      .catch(() => undefined);
    return () => {
      annule = true;
    };
  }, [pathname, etat]);
  const actuel = frais?.pour === etat ? frais.etat : etat;
  const pris = (k: FreeBoosterKind, serveur: boolean) => serveur || prisIci.includes(k);
  const jour = pris("DAILY", actuel.dailyTaken) ? "pris" : "dispo";
  const bonus = pris("BONUS", actuel.bonusTaken)
    ? "pris"
    : actuel.bonusUnlocked
      ? "dispo"
      : "verrou";
  const prendre = (k: FreeBoosterKind) =>
    startTransition(async () => {
      setErreur(null);
      const r = await claimFreeBoosterAction(k);
      if (r.ok) setPrisIci((l) => [...l, k]);
      else setErreur(r.error);
    });
  const case_ = (nom: string, k: FreeBoosterKind, e: "dispo" | "pris" | "verrou", aide: string) => {
    const contenu = (
      <>
        <Paquet gris={e !== "dispo"} className="h-11 w-8 rounded-[3px]" />
        <span className="min-w-0">
          <b className="block">{nom}</b>
          <small className="text-muted block text-xs">
            {e === "dispo" ? "À prendre" : e === "pris" ? "Déjà pris ✓" : "🔒 Finis un jeu du jour"}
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
      <div className="mb-2 text-sm font-bold">Boosters du jour</div>
      <div className="flex gap-2">
        {case_(
          "Du jour",
          "DAILY",
          jour,
          "Un booster gratuit chaque jour : un clic l'ajoute à tes boosters",
        )}
        {case_(
          "Bonus",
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
