"use client";

import { Button, Input } from "@app/ui";
import { useActionState, useState } from "react";
import { type AliasState, saveAuthorAliasAction } from "./actions";

/** Champ « nom affiché » d'un auteur : vide = son nom d'origine. */
export function AliasForm({
  userId,
  originalName,
  displayName,
  max,
}: {
  userId: string;
  originalName: string;
  displayName: string | null;
  max: number;
}) {
  // Champ contrôlé : React remet un formulaire à zéro après son action ; le nom tapé doit rester.
  const [value, setValue] = useState(displayName ?? "");
  const [state, action, pending] = useActionState<AliasState, FormData>(saveAuthorAliasAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <Input
        name="displayName"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={originalName}
        maxLength={max}
        aria-label={`Nom affiché de ${originalName}`}
        className="w-56"
      />
      <Button type="submit" size="sm" disabled={pending}>
        Enregistrer
      </Button>
      {state.error ? (
        <span role="alert" className="text-sm text-red-500">
          {state.error}
        </span>
      ) : state.saved ? (
        <span className="text-sm opacity-70">Enregistré.</span>
      ) : null}
    </form>
  );
}
