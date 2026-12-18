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
import { type ReactNode, useState, useTransition } from "react";
import { buyBoosterAction, openMemberBoosterAction } from "@/app/(platform)/boosters/actions";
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

/** Icône des boosters du jour : boîte cadeau en pixel art (couleurs du paquet et de la PotoCoin). */
const PIX: Record<string, string> = {
  o: "#1c0f3a",
  L: "#8f63f5",
  l: "#6f45d8",
  B: "#6b3fd4",
  b: "#4c2ba3",
  R: "#3fe0ef",
  r: "#1fa8c0",
  G: "#f7c948",
  W: "#ffffff",
};

/** Boîte cadeau, ruban cyan et nœud or : une ligne de caractères par rangée (`.` = vide). */
const BOITE = [
  "..ooo......ooo..",
  ".oRRRo....oRRRo.",
  ".oRrRRo..oRRrRo.",
  "..oRRRRooRRRRo..",
  "oooooooGGooooooo",
  "oLWLLLLRRLLLLLLo",
  "ollllllrrllllllo",
  "oooooooRRooooooo",
  ".oBBBBBRRBBBBbo.",
  ".oBWBBBRRBBBBbo.",
  ".oBBBBBRRBBBBbo.",
  ".oRRRRRRRRRRRro.",
  ".oBBBBBRRBBBBbo.",
  ".obbbbbrrbbbbbo.",
  ".oooooooooooooo.",
];

function IconeCadeau() {
  const largeur = BOITE[0]?.length ?? 0;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${largeur} ${BOITE.length}`}
      width={largeur * 2}
      height={BOITE.length * 2}
      shapeRendering="crispEdges"
      className="block shrink-0"
    >
      {BOITE.flatMap((rang, y) =>
        [...rang].map((c, x) =>
          PIX[c] ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={PIX[c]} /> : null,
        ),
      )}
    </svg>
  );
}

/** Où en sont les deux boosters gratuits du jour (lu par `getBoosterStatus`). */
export type BoostersDuJourEtat = {
  dailyClaimed: boolean;
  bonusEarned: boolean;
  bonusOpened: boolean;
};

/**
 * Les 2 boosters gratuits du jour, sous le compte, sur l'accueil seulement : le quotidien (donné
 * d'office) et le bonus (en finissant la journée de TROIS). À ouvrir : il brille et mène à /boosters.
 */
export function BoostersDuJour({ etat }: { etat: BoostersDuJourEtat }) {
  if (usePathname() !== "/") return null;
  const jour = etat.dailyClaimed ? "ouvert" : "dispo";
  const bonus = !etat.bonusEarned ? "verrou" : etat.bonusOpened ? "ouvert" : "dispo";
  const case_ = (nom: string, e: "dispo" | "ouvert" | "verrou", aide: string) => {
    const contenu = (
      <>
        <Paquet gris={e !== "dispo"} className="h-11 w-8 rounded-[3px]" />
        <span className="min-w-0">
          <b className="block">{nom}</b>
          <small className="text-muted block text-xs">
            {e === "dispo" ? "À ouvrir" : e === "ouvert" ? "Ouvert ✓" : "🔒 Finis TROIS"}
          </small>
        </span>
      </>
    );
    const classes =
      "text-text flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-(--frame) p-2 text-left text-sm";
    return e === "dispo" ? (
      <Link
        href="/boosters"
        title={aide}
        className={`${classes} booster-brille transition-transform hover:-translate-y-0.5`}
      >
        {contenu}
      </Link>
    ) : (
      <div title={aide} className={`${classes} opacity-60`}>
        {contenu}
      </div>
    );
  };
  return (
    <section className="theme-frame rounded-theme shrink-0 p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-bold">
        <IconeCadeau />
        Boosters du jour
      </div>
      <div className="flex gap-2">
        {case_("Du jour", jour, "Un booster gratuit chaque jour, à ouvrir dans Boosters")}
        {case_("Bonus", bonus, "Débloqué en finissant ta journée de TROIS")}
      </div>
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
