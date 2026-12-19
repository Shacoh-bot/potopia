import { getBalance } from "@app/economy";
import {
  getBoosterStatus,
  getPotodex,
  listVisibleSets,
  memberBoosterPity,
  peekMemberBooster,
  publicSetName,
} from "@app/tcg";
import { warmUpLooks } from "@app/tcg/ui";
import { cx } from "@app/ui";
import type { Metadata } from "next";
import { BoosterShop, BoostersOpening } from "@/components/Boosters";
import { HoverLink as Link } from "@/components/HoverLink";
import { memberPackOf } from "@/lib/member-cards";
import { getCurrentMember } from "@/lib/session";
import { designFonts } from "../cartes/fonts";

export const metadata: Metadata = { title: "Boosters" };

/**
 * Boosters du membre connecté (tout membre), ouverts par le bloc « Boosters » du cadre avatar :
 * l'achat en haut (10 000, 2 par semaine), l'ouverture dessous, à la taille de la fenêtre. Tout
 * vient du serveur : inventaire (`getBoosterStatus` ; les boosters gratuits du jour se prennent sur l'accueil),
 * solde, prochain paquet tiré d'avance (`peekMemberBooster`). Sets publiés seulement (le premier
 * par défaut, le Set de base ; `?set=` pour un autre). Compteurs : boosters ouverts au total, à
 * ouvrir, et paquets au plus avant la SR garantie dans ce set (`memberBoosterPity`). Seules les cartes que le membre connaît
 * (trouvées, ou du prochain paquet) servent au préchauffage : rien d'autre du set n'est envoyé.
 */
export default async function BoostersPage({
  searchParams,
}: {
  searchParams: Promise<{ set?: string }>;
}) {
  const user = await getCurrentMember();
  const { set: code } = await searchParams;
  const [status, balance, visible] = await Promise.all([
    getBoosterStatus(user),
    getBalance(user.id),
    listVisibleSets(user),
  ]);
  // un admin voit aussi les brouillons : ici, comme un membre, les sets publiés seulement
  const sets = visible.filter((s) => s.published);
  const set = sets.find((s) => s.code === code) ?? sets[0];
  const opening = set
    ? await Promise.all([
        getPotodex(user, { setCode: set.code }),
        peekMemberBooster(user, { setCode: set.code }),
        memberBoosterPity(user, { setCode: set.code }),
      ]).then(async ([dex, peek, pity]) => {
        const known = dex.entries.flatMap((e) => (e.found ? [e.card] : []));
        return {
          setCode: set.code,
          fonts: designFonts,
          looks: warmUpLooks([...known, ...peek.cards]),
          next: await memberPackOf(peek.cards, dex.size),
          untilSr: pity.untilSr,
        };
      })
    : null;

  return (
    // l'ouverture prend la largeur de la page et la hauteur qui reste sous l'achat (globals.css)
    <div className="boosters-page flex w-full min-w-0 flex-col gap-4">
      <h1 className="font-display text-text text-2xl font-semibold">Boosters</h1>
      <BoosterShop
        balance={balance}
        price={status.price}
        purchases={status.purchasesThisWeek}
        limit={status.purchaseLimit}
      />
      <section className="theme-frame rounded-theme p-4">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="font-display text-accent text-sm font-semibold tracking-wider uppercase">
            À ouvrir : {status.toOpen}
          </h2>
          <p className="text-muted text-sm tabular-nums">
            <span className="text-text font-semibold">{status.opened}</span> booster
            {status.opened > 1 ? "s" : ""} ouvert{status.opened > 1 ? "s" : ""}
            {opening && (
              <span className="text-xs">
                {" "}
                · SR garantie{" "}
                {opening.untilSr > 1 ? `dans ${opening.untilSr} paquets` : "au prochain paquet"}
              </span>
            )}
          </p>
        </div>
        {sets.length > 1 && (
          <nav className="mb-3 flex flex-wrap gap-2" aria-label="Sets">
            {sets.map((s) => (
              <Link
                key={s.id}
                href={`/boosters?set=${s.code}`}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm",
                  s.id === set?.id ? "border-accent text-accent" : "border-border text-muted",
                )}
              >
                {publicSetName(s)}
              </Link>
            ))}
          </nav>
        )}
        {opening ? (
          <BoostersOpening
            setCode={opening.setCode}
            fonts={opening.fonts}
            looks={opening.looks}
            next={opening.next}
            remaining={status.toOpen}
          />
        ) : (
          <p className="text-muted text-sm">Aucun set ouvert pour l&apos;instant.</p>
        )}
      </section>
    </div>
  );
}
