import { getUsersByIds } from "@app/core";
import { AUTHOR_ALIAS_MAX, listIdeaAuthors } from "@app/ideas";
import { buttonClasses, Card } from "@app/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentAdmin } from "@/lib/session";
import { AliasForm } from "./AliasForm";

export const metadata: Metadata = { title: "Auteurs des idées" };

/**
 * Auteurs enregistrés de la boîte à idées : nom d'origine, nombre d'idées et nom affiché, modifiable,
 * qui remplace l'auteur dans « idée de … » sur toutes les cartes. Vider le champ rend le nom d'origine.
 */
export default async function IdeaAuthorsPage() {
  const admin = await getCurrentAdmin();
  const authors = await listIdeaAuthors(admin);
  const users = await getUsersByIds(authors.map((a) => a.userId));
  const names = new Map(users.map((u) => [u.id, u.name]));

  return (
    <Card
      title="Auteurs des idées"
      action={
        <Link href="/admin/ideas" className={buttonClasses({ variant: "secondary", size: "sm" })}>
          Boîte à idées
        </Link>
      }
    >
      <p className="mb-4 text-sm opacity-80">
        Le nom affiché remplace l&apos;auteur dans « idée de … » sur les cartes. Champ vide : nom
        d&apos;origine. Rien n&apos;est effacé.
      </p>
      {authors.length === 0 ? (
        <p className="text-sm opacity-70">Aucune idée envoyée pour l&apos;instant.</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Auteurs des idées">
          {authors.map((a) => {
            const name = names.get(a.userId) ?? "Membre inconnu";
            return (
              <li key={a.userId} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="w-48 font-medium">
                  {name}{" "}
                  <span className="text-sm font-normal opacity-70">
                    ({a.ideaCount} idée{a.ideaCount > 1 ? "s" : ""})
                  </span>
                </span>
                <AliasForm
                  userId={a.userId}
                  originalName={name}
                  displayName={a.displayName}
                  max={AUTHOR_ALIAS_MAX}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
