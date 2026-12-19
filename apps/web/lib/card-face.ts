import { presignGetStable } from "@app/storage";
import { type Card, imageKeyFor, revealSoundKeyFor, smallImageKeyFor } from "@app/tcg";

/*
 * Règle UNIQUE de l'affichage d'une carte : l'aperçu de Admin > Cartes (référence), le menu
 * « Cartes », le Potodex (petite carte et carte agrandie) et l'ouverture des boosters, admin comme
 * membre, préparent leurs cartes ici. Seule la façon de LIRE les données à côté de la carte change
 * (admin : fonctions réservées aux admins ; membre : fonctions sûres, sans le texte des idées) :
 * l'image (propre, sinon celle de l'idée), sa version réduite, le son de révélation, l'auteur
 * (renommé par un admin) et la taille du set sont choisis par le même code. Audit du 19/12 :
 * plus de deux copies de ces règles qui peuvent diverger (#191 : image de l'idée oubliée côté
 * membre).
 */

/** Une carte prête à afficher : ses données avec l'auteur de son idée, son image, la taille du set. */
export type CardFace = {
  /** `imageUrlLarge` : la grande illustration, quand `imageUrl` est sa version réduite. */
  card: Card & { author: string | null; imageUrlLarge: string | null };
  imageUrl: string | null;
  /** Son propre de la carte dans sa version, joué à son retournement ; null : bruitages de rareté. */
  revealSoundUrl: string | null;
  /** Nombre de cartes numérotées de son set (« 07/44 ») ; absent : carte hors set. */
  setSize?: number;
};

/** Ce qu'il faut lire à côté des cartes : seul ce qui dépend du lecteur (admin ou membre). */
export type FaceSources = {
  /** Image de chaque idée (par id d'idée) parmi celles demandées. */
  ideaImages: (ideaIds: string[]) => Promise<Map<string, string>>;
  /** Nom affiché de l'auteur de chaque idée (par id d'idée) : nom choisi par un admin, sinon le sien. */
  authorNames: (ideaIds: string[]) => Promise<Map<string, string>>;
  /** Nombre de cartes numérotées de chaque set (par id de set). */
  setSizes: (setIds: string[]) => Promise<Map<string, number>>;
};

/** Idées dont l'image est empruntée : cartes sans illustration propre dans leur version. */
export const borrowingIdeaIds = (cards: Card[]) =>
  cards.flatMap((c) => (!imageKeyFor(c, c.layout) && c.ideaId ? [c.ideaId] : []));

/**
 * Illustration d'une carte dans sa version (`layout`) : la sienne (la full art reprend celle de la
 * normale sans la sienne), sinon celle de son idée. Avec une version réduite, la petite carte la
 * charge et la grande attend l'agrandissement.
 */
async function imageOf(
  card: Card,
  borrowed: string | null,
): Promise<{ url: string | null; large: string | null }> {
  const key = imageKeyFor(card, card.layout);
  if (!key) return { url: borrowed, large: null };
  const small = smallImageKeyFor(card, card.layout);
  return small
    ? { url: await presignGetStable(small), large: await presignGetStable(key) }
    : { url: await presignGetStable(key), large: null };
}

/** Les cartes prêtes à afficher, chacune dans sa version (`layout`), dans l'ordre reçu. */
export async function buildCardFaces(cards: Card[], sources: FaceSources): Promise<CardFace[]> {
  const [borrowed, authors, sizes] = await Promise.all([
    sources.ideaImages(borrowingIdeaIds(cards)),
    sources.authorNames(cards.flatMap((c) => (c.ideaId ? [c.ideaId] : []))),
    sources.setSizes(cards.flatMap((c) => (c.setId ? [c.setId] : []))),
  ]);
  return Promise.all(
    cards.map(async (card) => {
      const soundKey = revealSoundKeyFor(card, card.layout);
      const [image, revealSoundUrl] = await Promise.all([
        imageOf(card, (card.ideaId && borrowed.get(card.ideaId)) ?? null),
        soundKey ? presignGetStable(soundKey) : null,
      ]);
      return {
        card: {
          ...card,
          author: (card.ideaId && authors.get(card.ideaId)) ?? null,
          imageUrlLarge: image.large,
        },
        imageUrl: image.url,
        revealSoundUrl,
        setSize: card.setId ? sizes.get(card.setId) : undefined,
      };
    }),
  );
}
