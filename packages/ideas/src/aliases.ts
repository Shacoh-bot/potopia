import { ForbiddenError, isAdmin } from "@app/core";
import { db } from "@app/db";
import { z } from "zod";

/** Utilisateur qui agit : seuls les admins (ADMIN_DISCORD_IDS) y ont droit. */
type Reader = { discordId: string | null };

function assertAdmin(reader: Reader): void {
  if (!isAdmin(reader.discordId)) throw new ForbiddenError("Réservé aux admins.");
}

/** Longueur maximale d'un nom affiché (le pied « idée de … » des cartes est étroit). */
export const AUTHOR_ALIAS_MAX = 40;

/** Nom affiché saisi par l'admin : espaces retirés aux bords ; vide = retour au nom d'origine (null). */
export const authorAliasInput = z.object({
  userId: z.string().min(1),
  displayName: z
    .string()
    .trim()
    .max(AUTHOR_ALIAS_MAX)
    .nullable()
    .transform((s) => (s ? s : null)),
});

export class UnknownIdeaAuthorError extends Error {
  constructor() {
    super("Cet utilisateur n'a envoyé aucune idée.");
    this.name = "UnknownIdeaAuthorError";
  }
}

/** Un auteur enregistré : quelqu'un qui a envoyé au moins une idée. */
export type IdeaAuthor = { userId: string; ideaCount: number; displayName: string | null };

/**
 * Auteurs ayant envoyé au moins une idée, avec leur nombre d'idées et le nom affiché choisi
 * (null : nom d'origine). Lève ForbiddenError pour un non-admin.
 */
export async function listIdeaAuthors(reader: Reader): Promise<IdeaAuthor[]> {
  assertAdmin(reader);
  const [counts, aliases] = await Promise.all([
    db.idea.groupBy({ by: ["authorId"], _count: { _all: true } }),
    db.ideaAuthorAlias.findMany({ where: { displayName: { not: null } } }),
  ]);
  const names = new Map(aliases.map((a) => [a.userId, a.displayName]));
  return counts
    .map((c) => ({
      userId: c.authorId,
      ideaCount: c._count._all,
      displayName: names.get(c.authorId) ?? null,
    }))
    .sort((a, b) => b.ideaCount - a.ideaCount || a.userId.localeCompare(b.userId));
}

/**
 * Nom affiché choisi pour chacun de ces auteurs, par id d'utilisateur (absents : nom d'origine).
 * Lève ForbiddenError pour un non-admin.
 */
export async function getAuthorAliases(
  reader: Reader,
  userIds: string[],
): Promise<Map<string, string>> {
  assertAdmin(reader);
  if (userIds.length === 0) return new Map();
  const rows = await db.ideaAuthorAlias.findMany({
    where: { userId: { in: userIds }, displayName: { not: null } },
  });
  return new Map(rows.flatMap((r) => (r.displayName ? [[r.userId, r.displayName] as const] : [])));
}

/**
 * Choisit le nom affiché d'un auteur d'idées (`displayName` vide ou null : son nom d'origine).
 * Rien n'est effacé : la ligne garde le choix, null compris. Lève ForbiddenError pour un non-admin,
 * ZodError pour une saisie invalide, UnknownIdeaAuthorError si l'utilisateur n'a envoyé aucune idée.
 */
export async function setAuthorAlias(
  reader: Reader,
  input: { userId: string; displayName: string | null },
): Promise<void> {
  assertAdmin(reader);
  const { userId, displayName } = authorAliasInput.parse(input);
  const hasIdea = await db.idea.findFirst({ where: { authorId: userId }, select: { id: true } });
  if (!hasIdea) throw new UnknownIdeaAuthorError();
  await db.ideaAuthorAlias.upsert({
    where: { userId },
    create: { userId, displayName },
    update: { displayName },
  });
}
