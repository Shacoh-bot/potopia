import { formatCurrency } from "@app/config/brand";
import {
  CARD_VERSION_LABELS,
  disenchantValue,
  getDuplicatesSummary,
  getPotodex,
  getVictorySoundsDex,
  listCardOffers,
  listFavoriteCardIds,
  listVisibleSets,
  publicSetName,
  showVictorySoundsTab,
} from "@app/tcg";
import { CARD_HEIGHT, CARD_WIDTH, GameCard, GameCardDefs, VictorySounds } from "@app/tcg/ui";
import { buttonClasses, Card, cx, EmptyState } from "@app/ui";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { HoverLink as Link } from "@/components/HoverLink";
import { memberCardFaces, memberSafeCard } from "@/lib/member-cards";
import { getCurrentMember } from "@/lib/session";
import { Pagination } from "../admin/cartes/Pagination";
import { imageId } from "../admin/cartes/images";
import { PotodexCard } from "../admin/potodex/PotodexCard";
import { Scaled } from "../admin/potodex/Scaled";
import { designFonts } from "../cartes/fonts";
import { CardShopButton, DisenchantAllButton, FavoriteStar } from "./PotodexButtons";
import { PotodexControls } from "./PotodexControls";
import {
  MEMBER_POTODEX_PAGE_SIZE,
  pageOfDex,
  parseSort,
  POTODEX_SORT_COOKIE,
  potodexHref,
} from "./tri";

export const metadata: Metadata = { title: "Potodex" };

/** Largeur d'une case (px) ; la carte (`CARD_WIDTH` à l'échelle 1) y est réduite. */
const SLOT = 220;

/**
 * Potodex du membre connecté (tout membre) : les sets PUBLIÉS seulement (un admin y voit ce que
 * voit un membre ; ses brouillons restent sur /admin/potodex), sous leur nom public (S1 = « Set
 * de base »). Chaque version de chaque carte, dans l'ordre ; une version pas encore trouvée reste
 * noire (numéro et mention AA seulement). Sous une carte possédée : l'étoile des favorites (3 au
 * plus) et, pour une version en 2 exemplaires ou plus, « Désenchanter » avec le gain. Sous une
 * carte pas encore eue en normale : « Acheter » avec son prix (`listCardOffers`). En haut :
 * « Tout désenchanter » (tous les doublons des sets publiés, `getDuplicatesSummary`). Paginé par 16
 * (`MEMBER_POTODEX_PAGE_SIZE`, après la recherche et le tri ; `?page=`) ; seules les illustrations de la page sont présignées, et seulement celles des
 * cartes trouvées (`memberCardFaces`). `?onglet=sons` : les sons de victoire découverts.
 * `?q=` : recherche (cartes trouvées seulement) ; `?tri=` : tri (`tri.ts`), sinon celui gardé
 * dans le cookie de session, sinon le numéro.
 */
export default async function PotodexPage({
  searchParams,
}: {
  searchParams: Promise<{ set?: string; page?: string; onglet?: string; q?: string; tri?: string }>;
}) {
  const user = await getCurrentMember();
  const { set: code, page: pageParam, onglet, q = "", tri } = await searchParams;
  const [visible, sounds] = await Promise.all([listVisibleSets(user), getVictorySoundsDex(user)]);
  const sets = visible.filter((s) => s.published);
  const soundsTab = showVictorySoundsTab(sounds);
  if (onglet === "sons" && soundsTab) {
    return (
      <Card
        title="Potodex · Sons"
        action={
          <Link href="/potodex" className={buttonClasses({ variant: "ghost", size: "sm" })}>
            Retour aux cartes
          </Link>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            <span className="text-text text-lg font-semibold tabular-nums">
              {sounds.sounds.length}/{sounds.total}
            </span>{" "}
            <span className="text-muted">
              sons de victoire découverts en retournant des SR et des SSR
            </span>
          </p>
          <VictorySounds sounds={sounds.sounds} />
        </div>
      </Card>
    );
  }
  const current = sets.find((s) => s.code === code) ?? sets[0];
  if (!current) {
    return (
      <Card title="Potodex">
        <EmptyState title="Aucun set pour l'instant" description="Les premières cartes arrivent." />
      </Card>
    );
  }
  const [dex, offers, favoriteIds, duplicates] = await Promise.all([
    getPotodex(user, { setCode: current.code }),
    listCardOffers(user, { setCode: current.code }),
    listFavoriteCardIds(user),
    getDuplicatesSummary(user),
  ]);
  const favorites = new Set(favoriteIds);
  const offerOf = new Map(offers.map((o) => [o.number, o]));
  const sort = parseSort(tri, (await cookies()).get(POTODEX_SORT_COOKIE)?.value);
  const { list, page, pageCount, shown } = pageOfDex(dex.entries, q, sort, pageParam);
  const found = shown.flatMap((e) => (e.found ? [e.card] : []));
  const faces = new Map((await memberCardFaces(found, dex.size)).map((f) => [imageId(f.card), f]));
  const pageHref = (p: number) => potodexHref(current.code, { q, sort, page: p });
  const pager = <Pagination page={page} count={pageCount} href={pageHref} prefetchNeighbours />;
  const pad = (n: number) => String(n).padStart(2, "0");
  const percent = dex.total ? Math.round((dex.found / dex.total) * 100) : 0;
  // une seule étoile par carte (la normale et l'Alt Art sont la même carte)
  const starred = new Set<string>();

  return (
    <Card title={`Potodex · ${publicSetName(dex.set)}`}>
      <div className={`${designFonts} flex flex-col gap-4`}>
        {(sets.length > 1 || soundsTab) && (
          <nav className="flex flex-wrap gap-2" aria-label="Sets">
            {sets.map((s) => (
              <Link
                key={s.id}
                href={potodexHref(s.code, { q, sort })}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm",
                  s.id === current.id ? "border-accent text-accent" : "border-border text-muted",
                )}
              >
                {publicSetName(s)}
              </Link>
            ))}
            {soundsTab && (
              <Link
                href="/potodex?onglet=sons"
                className="border-border text-muted rounded-full border px-3 py-1 text-sm"
              >
                Sons · {sounds.sounds.length}/{sounds.total}
              </Link>
            )}
          </nav>
        )}

        <div className="flex min-w-60 flex-col gap-1">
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

        {/* tous les doublons des sets publiés, pas seulement ceux de ce set */}
        <DisenchantAllButton
          cards={duplicates.cards}
          total={duplicates.total}
          amount={formatCurrency(duplicates.total)}
        />

        {dex.total > 0 && (
          <PotodexControls
            key={current.code}
            set={current.code}
            q={q}
            sort={sort}
            shown={list.length}
          />
        )}

        {dex.total === 0 ? (
          <EmptyState title="Set vide" description="Ce set n'a encore aucune carte." />
        ) : list.length === 0 ? (
          <EmptyState
            title="Aucune carte trouvée"
            description="La recherche porte sur les cartes déjà trouvées : nom, type ou texte d'effet."
          />
        ) : (
          <>
            <GameCardDefs />
            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-muted text-sm tabular-nums">
                  {sort === "numero" && !q.trim()
                    ? `Cartes ${pad(shown[0]?.number ?? 0)} à ${pad(shown.at(-1)?.number ?? 0)} sur ${dex.total}`
                    : `${(page - 1) * MEMBER_POTODEX_PAGE_SIZE + 1} à ${(page - 1) * MEMBER_POTODEX_PAGE_SIZE + shown.length} sur ${list.length}`}
                </span>
                {pager}
              </div>
            )}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] justify-items-center gap-5">
              {shown.map((entry) => {
                const face = entry.found ? faces.get(imageId(entry.card)) : undefined;
                const offer =
                  !entry.found && entry.version === "normal"
                    ? offerOf.get(entry.number)
                    : undefined;
                const star = entry.found && !starred.has(entry.card.id);
                if (entry.found) starred.add(entry.card.id);
                return (
                  // `overflowClipMargin` : la carte inclinée au survol n'est pas rognée (voir
                  // /admin/potodex)
                  <li
                    key={`${entry.number}:${entry.version}`}
                    className="flex flex-col items-center gap-1"
                    style={{
                      contentVisibility: "auto",
                      containIntrinsicSize: "auto 360px",
                      overflowClipMargin: "40px",
                    }}
                  >
                    {entry.found ? (
                      <PotodexCard
                        card={face?.card ?? memberSafeCard(entry.card)}
                        imageUrl={face?.imageUrl ?? null}
                        setSize={dex.size}
                        fontClass={designFonts}
                      >
                        <Scaled scale={SLOT / CARD_WIDTH}>
                          <GameCard
                            card={face?.card ?? memberSafeCard(entry.card)}
                            imageUrl={face?.imageUrl ?? null}
                            setSize={dex.size}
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
                    {star && (
                      <FavoriteStar
                        cardId={entry.card.id}
                        favorite={favorites.has(entry.card.id)}
                      />
                    )}
                    {entry.found && entry.count > 1 && (
                      <CardShopButton
                        kind="disenchant"
                        cardId={entry.card.id}
                        version={entry.version}
                        number={pad(entry.number)}
                        amount={formatCurrency(disenchantValue(entry.card.rarity, entry.version))}
                      />
                    )}
                    {offer && (
                      <CardShopButton
                        kind="buy"
                        cardId={offer.cardId}
                        number={pad(entry.number)}
                        amount={formatCurrency(offer.price)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            {pageCount > 1 && <div className="flex justify-center">{pager}</div>}
          </>
        )}
      </div>
    </Card>
  );
}
