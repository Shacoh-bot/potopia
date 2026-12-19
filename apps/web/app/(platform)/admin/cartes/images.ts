import { getUsersByIds } from "@app/core";
import { getAuthorAliases, getIdeaAuthorIds, listIdeaImageUrls } from "@app/ideas";
import { presignGetStable } from "@app/storage";
import { type Card, countSetCards, imageKeyFor, smallImageKeyFor } from "@app/tcg";
import { buildCardFaces, type CardFace } from "@/lib/card-face";

import type { DuplicateCandidate } from "./forms";

type Admin = { discordId: string | null };

/** Clé des URL d'illustration : la carte et sa version (`layout`), qui a son illustration. */
export const imageId = (card: Pick<Card, "id" | "layout">) => `${card.id}:${card.layout}`;

/**
 * URL d'illustration de chaque carte dans sa version (`layout`), par `imageId` : celle de la
 * version (la full art reprend celle de la normale sans la sienne), ou celle de son idée quand
 * l'idée a une image. URLs présignées directement (pas de redirection par carte) et stables 5 min, pour que le
 * navigateur garde les images en cache ; une nouvelle illustration a une nouvelle clé, donc une
 * nouvelle URL.
 */
async function cardImageUrls(
  admin: Admin,
  cards: Card[],
): Promise<Map<string, { url: string | null; large: string | null }>> {
  const borrowed = await listIdeaImageUrls(
    admin,
    cards.flatMap((c) => (!imageKeyFor(c, c.layout) && c.ideaId ? [c.ideaId] : [])),
  );
  return new Map(
    await Promise.all(
      cards.map(async (c) => {
        const key = imageKeyFor(c, c.layout);
        const small = key ? smallImageKeyFor(c, c.layout) : null;
        // Avec une version réduite, la petite carte la charge ; la grande attend l'agrandissement.
        const image = !key
          ? { url: (c.ideaId && borrowed.get(c.ideaId)) ?? null, large: null }
          : small
            ? { url: await presignGetStable(small), large: await presignGetStable(key) }
            : { url: await presignGetStable(key), large: null };
        return [imageId(c), image] as const;
      }),
    ),
  );
}

/**
 * Nom affiché de l'auteur de chaque idée (par id d'idée), pour « idée de … » : le nom choisi par un
 * admin, sinon son nom d'origine.
 */
async function ideaAuthorNames(admin: Admin, ideaIds: string[]): Promise<Map<string, string>> {
  const ideaAuthors = await getIdeaAuthorIds(admin, ideaIds);
  const authorIds = [...new Set(ideaAuthors.values())];
  // Le nom affiché choisi par un admin (/admin/ideas/auteurs) remplace le nom d'origine.
  const [users, aliases] = await Promise.all([
    getUsersByIds(authorIds),
    getAuthorAliases(admin, authorIds),
  ]);
  const names = new Map(users.map((u) => [u.id, aliases.get(u.id) ?? u.name]));
  return new Map(
    [...ideaAuthors].flatMap(([ideaId, authorId]) => {
      const name = names.get(authorId);
      return name ? [[ideaId, name] as const] : [];
    }),
  );
}

export type { CardFace };

/**
 * Source unique de l'affichage d'une carte pour un admin : tous les écrans admin (menu « Cartes »,
 * fiche, booster, Potodex) préparent leurs cartes ici, avec la MÊME règle que les membres
 * (`buildCardFaces`, lib/card-face.ts) ; seules les lectures sont celles d'un admin. Ce qui entoure
 * la carte (aura, ×N, légendes, case à cocher) reste à chaque écran ; `GameCard` dessine la carte,
 * la même partout.
 */
export function cardFaces(admin: Admin, cards: Card[]): Promise<CardFace[]> {
  return buildCardFaces(cards, {
    ideaImages: (ids) => listIdeaImageUrls(admin, ids),
    authorNames: (ids) => ideaAuthorNames(admin, ids),
    setSizes: (ids) => countSetCards(admin, ids),
  });
}

/** Familles déjà utilisées, proposées dans l'éditeur. */
export function familiesOf(cards: Card[]): string[] {
  return [...new Set(cards.flatMap((c) => (c.family ? [c.family] : [])))].sort((a, b) =>
    a.localeCompare(b),
  );
}

/**
 * Cartes qu'on peut choisir comme original d'un doublon (`DuplicateOfPicker`), par nom : leur
 * place (code du set, sinon « Réserve ») et leur miniature.
 */
export async function duplicateCandidates(
  admin: Admin,
  cards: Card[],
): Promise<DuplicateCandidate[]> {
  const urls = await cardImageUrls(admin, cards);
  return [...cards]
    .sort((a, b) => a.name.localeCompare(b.name, "fr"))
    .map((c) => ({
      id: c.id,
      name: c.name,
      place: c.setCode ?? "Réserve",
      thumb: urls.get(imageId(c))?.url ?? null,
    }));
}
