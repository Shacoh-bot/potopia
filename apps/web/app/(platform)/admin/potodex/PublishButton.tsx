"use client";

import { buttonClasses } from "@app/ui";
import { useState, useTransition } from "react";
import { setPublishedAction } from "./actions";

/** Publie le set (visible et ouvrable par les membres) ou le retire, après confirmation. */
export function PublishButton({ setCode, published }: { setCode: string; published: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        className={buttonClasses({ variant: "ghost", size: "sm" })}
        disabled={pending}
        onClick={() => {
          const question = published
            ? `Retirer ${setCode} des membres ? Ils ne le verront plus dans le Potodex et ne pourront plus l'ouvrir.`
            : `Publier ${setCode} ? Tous les membres le verront dans le Potodex et pourront l'ouvrir.`;
          if (!confirm(question)) return;
          start(async () => {
            setError(null);
            const result = await setPublishedAction(setCode, !published);
            if (!result.ok) setError(result.error);
          });
        }}
      >
        {published
          ? "Publié (visible des membres) · retirer"
          : "Non publié (admins seulement) · publier"}
      </button>
      {error && <p className="text-danger text-sm">{error}</p>}
    </div>
  );
}
