import { listCardIdeaAuthorNames, listCardIdeaImageUrls } from "@app/ideas";
import type { Card } from "@app/tcg";
import type { Pack } from "@/app/(platform)/admin/boosters/pack";
import { buildCardFaces, type CardFace } from "@/lib/card-face";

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

/**
 * Cartes prêtes à afficher pour un membre ; `setSize` : cartes numérotées du set (« 07/44 »). Même
 * règle que l'aperçu admin (`buildCardFaces`) ; seules les lectures sont celles sûres pour un membre.
 */
export async function memberCardFaces(cards: Card[], setSize?: number): Promise<CardFace[]> {
  const faces = await buildCardFaces(cards, {
    ideaImages: listCardIdeaImageUrls,
    authorNames: listCardIdeaAuthorNames,
    setSizes: async (ids) =>
      new Map(setSize === undefined ? [] : ids.map((id) => [id, setSize] as const)),
  });
  // sans note d'admin ni lien vers l'idée, une fois l'image et l'auteur de l'idée trouvés
  return faces.map((face) => ({ ...face, card: memberSafeCard(face.card) }));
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
