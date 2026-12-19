import { db } from "@app/db";
import { presignGetStable } from "@app/storage";
import { z } from "zod";

const ideaIdsInput = z.array(z.string().min(1).max(100)).max(2000);

/**
 * Illustration empruntée par les cartes sans illustration propre (`TcgCard.imageKey` vide : la
 * carte montre l'image de son idée) : URL présignée stable de l'image de chacune de ces idées qui
 * en a une, par id d'idée. Sans contrôle de rôle : à n'appeler, côté serveur, qu'avec les `ideaId`
 * de cartes déjà montrées au membre (sets publiés, fonctions membres de @app/tcg). Ne renvoie que
 * l'image : ni titre, ni texte, ni auteur de l'idée (boîte noire).
 */
export async function listCardIdeaImageUrls(ideaIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(ideaIdsInput.parse(ideaIds))];
  if (ids.length === 0) return new Map();
  const rows = await db.idea.findMany({
    where: { id: { in: ids }, imageKey: { not: null } },
    select: { id: true, imageKey: true },
  });
  return new Map(
    await Promise.all(
      rows.map(async (r) => [r.id, await presignGetStable(r.imageKey ?? "")] as const),
    ),
  );
}
