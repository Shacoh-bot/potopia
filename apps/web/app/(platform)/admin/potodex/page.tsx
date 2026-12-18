import {
  ALL_CARDS_CODE,
  CARD_VERSION_LABELS,
  getAllCardsPotodex,
  getCompletePotodex,
  getPotodex,
  getVictorySoundsDex,
  listVisibleSets,
  showVictorySoundsTab,
} from "@app/tcg";
import { CARD_HEIGHT, CARD_WIDTH, GameCard, GameCardDefs, VictorySounds } from "@app/tcg/ui";
import { buttonClasses, Card, cx, EmptyState } from "@app/ui";
import type { Metadata } from "next";
import { HoverLink as Link } from "@/components/HoverLink";
import { getCurrentAdmin } from "@/lib/session";
import { designFonts } from "../../cartes/fonts";
import { Pagination } from "../cartes/Pagination";
import { cardFaces, imageId } from "../cartes/images";
import { paginate, POTODEX_PAGE_SIZE } from "./paginate";
import { PotodexCard } from "./PotodexCard";
import { PublishButton } from "./PublishButton";
import { ResetCollectionButton } from "./ResetCollectionButton";
import { Scaled } from "./Scaled";

export const metadata: Metadata = { title: "Potodex" };

/** Largeur d'une case (px) ; la carte (`CARD_WIDTH` à l'échelle 1) y est réduite. */
const SLOT = 220;
/**
 * Potodex de l'admin connecté (test) : toutes les cartes du set, dans l'ordre, chaque version à part
 * (la normale, puis l'Alt Art, « AA »). Une version trouvée s'affiche avec son nombre
 * d'exemplaires ; une version pas encore tirée reste noire, avec seulement son numéro et, pour
 * l'Alt Art, la mention AA (le serveur n'envoie rien d'autre). Une carte trouvée s'ouvre en grand au clic.
 * Paginé (`?page=`), `POTODEX_PAGE_SIZE` cases par page ; seules les illustrations de la page affichée
 * sont demandées au stockage. Les pages voisines sont préchargées (`prefetchNeighbours`) : le clic sur
 * « page suivante » n'attend plus le serveur.
 *
 * `?complet=1` : aperçu « tout débloqué » (lien « Potodex complet » de l'admin), le même Potodex
 * comme si chaque version était trouvée. Lecture seule (`getCompletePotodex`) : la vraie collection
 * n'est ni lue ni modifiée ; pas de remise à zéro. Admin seulement, comme toute la page.
 * `?complet=1&set=toutes` (onglet « Toutes les cartes », ouvert par défaut en mode complet) : toutes
 * les cartes du jeu, tous sets confondus, hors corbeille et doublons (`getAllCardsPotodex`).
 * `?onglet=sons` : les sons de victoire découverts, à réécouter, avec « N / total ». L'onglet
 * n'existe pas tant que le joueur n'en a découvert aucun (pas de divulgation) ; en mode complet,
 * tous les sons actifs (`getVictorySoundsDex`).
 *
 * Bouton de publication du set affiché (`setSetPublished`) : un set publié est visible et ouvrable
 * par tous les membres (/potodex, /boosters) ; les autres restent aux admins.
 */
export default async function AdminPotodexPage({
  searchParams,
}: {
  searchParams: Promise<{ set?: string; page?: string; complet?: string; onglet?: string }>;
}) {
  const admin = await getCurrentAdmin();
  const { set: code, page: pageParam, complet, onglet } = await searchParams;
  const complete = complet === "1";
  const [sets, sounds] = await Promise.all([
    listVisibleSets(admin),
    getVictorySoundsDex(admin, { all: complete }),
  ]);
  const soundsTab = showVictorySoundsTab(sounds);
  if (onglet === "sons" && soundsTab) {
    return (
      <Card
        title={`Potodex · Sons ${complete ? "(complet)" : "(test)"}`}
        action={
          <Link
            href={`/admin/potodex${complete ? "?complet=1" : ""}`}
            className={buttonClasses({ variant: "ghost", size: "sm" })}
          >
            Retour aux cartes
          </Link>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            <span className="text-text text-lg font-semibold tabular-nums">
              {complete ? sounds.total : sounds.sounds.length}/{sounds.total}
            </span>{" "}
            <span className="text-muted">
              {complete
                ? "sons de victoire (aperçu admin : tout débloqué)"
                : "sons de victoire découverts en retournant des SR et des SSR"}
            </span>
          </p>
          <VictorySounds sounds={sounds.sounds} />
        </div>
      </Card>
    );
  }
  // en mode complet, sans set choisi : toutes les cartes
  const all = complete && (code === undefined || code === ALL_CARDS_CODE);
  const current = sets.find((s) => s.code === code) ?? sets[0];
  if (!current && !all) {
    return (
      <Card title="Potodex">
        <EmptyState title="Aucun set" description="Crée un set et range-y des cartes d'abord." />
      </Card>
    );
  }
  const setCode = current?.code ?? "";
  const dex = all
    ? await getAllCardsPotodex(admin)
    : complete
      ? await getCompletePotodex(admin, { setCode })
      : await getPotodex(admin, { setCode });
  // le mode (vrai Potodex ou aperçu complet) suit les liens des sets et des pages
  const mode = complete ? "&complet=1" : "";
  const { page, pageCount, shown } = paginate(dex.entries, pageParam, POTODEX_PAGE_SIZE);
  const found = shown.flatMap((e) => (e.found ? [e.card] : []));
  // mêmes données que le menu « Cartes » : image, « idée de … », taille du set
  const faces = new Map((await cardFaces(admin, found)).map((f) => [imageId(f.card), f]));
  const pageHref = (p: number) =>
    `/admin/potodex?set=${dex.set.code}${mode}${p > 1 ? `&page=${p}` : ""}`;
  const pager = <Pagination page={page} count={pageCount} href={pageHref} prefetchNeighbours />;
  const pad = (n: number) => String(n).padStart(2, "0");
  const percent = dex.total ? Math.round((dex.found / dex.total) * 100) : 0;

  return (
    <Card
      title={`Potodex · ${all ? dex.set.name : dex.set.code} ${complete ? "(complet)" : "(test)"}`}
      action={
        <Link
          href={`/admin/boosters${current ? `?set=${current.code}` : ""}`}
          className={buttonClasses({ variant: "ghost", size: "sm" })}
        >
          Ouvrir des paquets
        </Link>
      }
    >
      <div className={`${designFonts} flex flex-col gap-4`}>
        {current && !all && !complete && (
          <PublishButton setCode={current.code} published={current.published} />
        )}
        {complete && (
          <p
            role="status"
            className="border-accent/40 bg-accent/10 text-accent rounded-lg border px-3 py-2 text-sm"
          >
            Aperçu admin : tout débloqué. Ta vraie collection n&apos;est pas touchée ·{" "}
            <Link
              href={`/admin/potodex${current ? `?set=${current.code}` : ""}`}
              className="underline"
            >
              revenir à mon Potodex
            </Link>
          </p>
        )}
        {(complete || sets.length > 1 || soundsTab) && (
          <nav className="flex flex-wrap gap-2" aria-label="Sets">
            {complete && (
              <Link
                href={`/admin/potodex?set=${ALL_CARDS_CODE}${mode}`}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm",
                  all ? "border-accent text-accent" : "border-border text-muted",
                )}
              >
                Toutes les cartes
              </Link>
            )}
            {sets.map((s) => (
              <Link
                key={s.id}
                href={`/admin/potodex?set=${s.code}${mode}`}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm",
                  !all && s.id === current?.id
                    ? "border-accent text-accent"
                    : "border-border text-muted",
                )}
              >
                {s.code} · {s.name}
                {s.published ? "" : " (brouillon)"}
              </Link>
            ))}
            {soundsTab && (
              <Link
                href={`/admin/potodex?onglet=sons${mode}`}
                className="border-border text-muted rounded-full border px-3 py-1 text-sm"
              >
                Sons · {complete ? sounds.total : sounds.sounds.length}/{sounds.total}
              </Link>
            )}
          </nav>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-60 flex-1 flex-col gap-1">
            <p className="text-sm">
              <span className="text-text text-lg font-semibold tabular-nums">
                {dex.found}/{dex.total}
              </span>{" "}
              <span className="text-muted">
                versions trouvées (Alt Art comprises) · {dex.boosters} paquet
                {dex.boosters > 1 ? "s" : ""} ouvert
                {dex.boosters > 1 ? "s" : ""}
              </span>
            </p>
            <div className="bg-surface h-2 overflow-hidden rounded-full" aria-hidden>
              <div className="bg-accent h-full rounded-full" style={{ width: `${percent}%` }} />
            </div>
          </div>
          {!complete && <ResetCollectionButton disabled={dex.boosters === 0 && dex.found === 0} />}
        </div>

        {dex.total === 0 ? (
          <EmptyState
            title={all ? "Aucune carte" : "Set vide"}
            description={
              all
                ? "Le jeu n'a aucune carte hors corbeille et doublons."
                : "Ce set n'a encore aucune carte numérotée."
            }
          />
        ) : (
          <>
            <GameCardDefs />
            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-muted text-sm tabular-nums">
                  Cartes {pad(shown[0]?.number ?? 0)} à {pad(shown.at(-1)?.number ?? 0)} sur{" "}
                  {dex.total}
                </span>
                {pager}
              </div>
            )}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] justify-items-center gap-5">
              {shown.map((entry) => (
                // `content-visibility: auto` rogne la case à ses bords (contention du dessin). La
                // carte survolée s'incline et Firefox avance ses calques en perspective : pastilles
                // de mana et de puissance (et halo) dépassent de la case et étaient coupées.
                // `overflowClipMargin` élargit la zone dessinée sans toucher à la mise en page.
                <li
                  key={`${entry.number}:${entry.version}`}
                  className="flex flex-col items-center gap-1"
                  style={{
                    contentVisibility: "auto",
                    containIntrinsicSize: "auto 330px",
                    overflowClipMargin: "40px",
                  }}
                >
                  {entry.found ? (
                    <PotodexCard
                      card={faces.get(imageId(entry.card))?.card ?? entry.card}
                      imageUrl={faces.get(imageId(entry.card))?.imageUrl ?? null}
                      setSize={faces.get(imageId(entry.card))?.setSize ?? dex.size}
                      fontClass={designFonts}
                    >
                      <Scaled scale={SLOT / CARD_WIDTH}>
                        <GameCard
                          card={faces.get(imageId(entry.card))?.card ?? entry.card}
                          imageUrl={faces.get(imageId(entry.card))?.imageUrl ?? null}
                          setSize={faces.get(imageId(entry.card))?.setSize ?? dex.size}
                          still
                        />
                      </Scaled>
                    </PotodexCard>
                  ) : (
                    <div
                      className="grid place-items-center rounded-[12px] border border-white/10 bg-black shadow-inner"
                      style={{ width: SLOT, aspectRatio: `${CARD_WIDTH} / ${CARD_HEIGHT}` }}
                      aria-label={`Carte ${pad(entry.number)}${entry.altArt ? " en Alt Art" : ""} : pas encore trouvée`}
                    >
                      <span className="flex flex-col items-center gap-1">
                        <span className="font-display text-2xl text-white/25">?</span>
                        {entry.altArt && (
                          <span className="rounded border border-amber-300/40 px-1.5 text-xs font-bold tracking-wider text-amber-200/60">
                            AA
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                  <span className="text-muted text-xs tabular-nums">
                    {pad(entry.number)}
                    {entry.altArt && (
                      <span
                        title={CARD_VERSION_LABELS.fullart}
                        className="font-semibold text-amber-300"
                      >
                        {" "}
                        AA
                      </span>
                    )}
                    {entry.found && entry.count > 1 ? ` · ×${entry.count}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            {pageCount > 1 && <div className="flex justify-center">{pager}</div>}
          </>
        )}
      </div>
    </Card>
  );
}
