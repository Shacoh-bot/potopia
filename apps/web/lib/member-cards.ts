import { listCardIdeaAuthorNames, listCardIdeaImageUrls } from "@app/ideas";
import { presignGetStable } from "@app/storage";
import { type Card, imageKeyFor, revealSoundKeyFor, smallImageKeyFor } from "@app/tcg";
import type { Pack } from "@/app/(platform)/admin/boosters/pack";
import type { CardFace } from "@/app/(platform)/admin/cartes/images";

/*
 * Affichage des cartes pour un MEMBRE (Potodex, boosters) : l'équivalent sûr de `cardFaces` (qui
 * lit les idées et les noms d'auteur, réservé aux admins). À n'appeler qu'avec des cartes reçues
 * des fonctions membres de @app/tcg (`getPotodex`, `openMemberBooster`, `peekMemberBooster`) : elles
 * ne renvoient que des cartes des sets publiés. Seules les clés de ces cartes sont présignées
 * (URLs courtes, `presignGetStable`). Une carte sans illustration propre montre l'image de son idée,
 * comme chez les admins (`cardFaces`), et le pied « Idée de … » avec le nom affiché de son auteur
 * (nom choisi par un admin, sinon le sien) : seuls cette image et ce nom, jamais le texte de l'idée.
 */

/** Une carte telle qu'un membre la reçoit : sans note d'admin, sans lien vers son idée. */
export function memberSafeCard<T extends Card>(card: T): T {
  return { ...card, adminNote: null, ideaId: null };
}

/** Illustration (petite et grande) d'une carte dans sa version, présignée pour un membre. */
async function memberImage(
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

/** Cartes prêtes à afficher pour un membre ; `setSize` : cartes numérotées du set (« 07/44 »). */
export async function memberCardFaces(cards: Card[], setSize?: number): Promise<CardFace[]> {
  // sans illustration propre, la carte emprunte celle de son idée (avant que l'id ne soit retiré)
  const [borrowed, authors] = await Promise.all([
    listCardIdeaImageUrls(
      cards.flatMap((c) => (!imageKeyFor(c, c.layout) && c.ideaId ? [c.ideaId] : [])),
    ),
    // « Idée de … » comme sur la carte agrandie de l'admin (ajout 9, 19/12)
    listCardIdeaAuthorNames(cards.flatMap((c) => (c.ideaId ? [c.ideaId] : []))),
  ]);
  return Promise.all(
    cards.map(async (raw) => {
      const card = memberSafeCard(raw);
      const soundKey = revealSoundKeyFor(card, card.layout);
      const [image, revealSoundUrl] = await Promise.all([
        memberImage(card, (raw.ideaId && borrowed.get(raw.ideaId)) ?? null),
        soundKey ? presignGetStable(soundKey) : null,
      ]);
      return {
        card: {
          ...card,
          author: (raw.ideaId && authors.get(raw.ideaId)) ?? null,
          imageUrlLarge: image.large,
        },
        imageUrl: image.url,
        revealSoundUrl,
        setSize,
      };
    }),
  );
}

/** Paquet d'un membre prêt à afficher (même forme que celui des admins, `packOf`). */
export async function memberPackOf(cards: Card[], setSize: number): Promise<Pack> {
  const faces = await memberCardFaces(cards, setSize);
  return {
    setSize,
    cards: faces.map(({ card, imageUrl, revealSoundUrl }) => ({
      id: card.id,
      card,
      imageUrl,
      revealSoundUrl,
    })),
  };
}
