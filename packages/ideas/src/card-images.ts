import { getUsersByIds } from "@app/core";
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

/**
 * Nom affiché dans « Idée de … » en pied des cartes tirées d'une idée, par id d'idée : le nom
 * choisi par un admin pour cet auteur (/admin/ideas/auteurs, toutes ses cartes), sinon son nom
 * d'origine. Comme `listCardIdeaImageUrls`, sans contrôle de rôle : à n'appeler, côté serveur,
 * qu'avec les `ideaId` de cartes déjà montrées au membre. Ne renvoie que ce nom : ni l'id de
 * l'auteur, ni le titre ou le texte de l'idée.
 */
export async function listCardIdeaAuthorNames(ideaIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(ideaIdsInput.parse(ideaIds))];
  if (ids.length === 0) return new Map();
  const ideas = await db.idea.findMany({
    where: { id: { in: ids } },
    select: { id: true, authorId: true },
  });
  const authorIds = [...new Set(ideas.map((i) => i.authorId))];
  const [users, aliases] = await Promise.all([
    getUsersByIds(authorIds),
    db.ideaAuthorAlias.findMany({
      where: { userId: { in: authorIds }, displayName: { not: null } },
      select: { userId: true, displayName: true },
    }),
  ]);
  const alias = new Map(aliases.map((a) => [a.userId, a.displayName]));
  const names = new Map(users.map((u) => [u.id, alias.get(u.id) ?? u.name]));
  return new Map(
    ideas.flatMap((i) => {
      const name = names.get(i.authorId);
      return name ? [[i.id, name] as const] : [];
    }),
  );
}
