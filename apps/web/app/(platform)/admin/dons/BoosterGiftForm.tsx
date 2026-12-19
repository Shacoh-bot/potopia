"use client";

import type { AdjustState } from "@app/economy/ui";
import { Button, Input, Label, Select } from "@app/ui";
import { useActionState } from "react";

type Props = {
  members: { id: string; name: string }[];
  defaultUserId?: string;
  max: number;
  /** Server action : userId, count, reason (facultatif). */
  action: (state: AdjustState, formData: FormData) => Promise<AdjustState>;
};

/** Formulaire « Donner des boosters » de la page admin Dons aux membres. */
export function BoosterGiftForm({ members, defaultUserId, max, action }: Props) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Label>
        Membre
        <Select name="userId" required defaultValue={defaultUserId ?? ""}>
          <option value="" disabled>
            Choisir un membre
          </option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </Label>
      <Label>
        Nombre de boosters
        <Input name="count" type="number" min={1} max={max} step={1} defaultValue={1} required />
      </Label>
      <Label>
        Motif (facultatif, visible par le membre)
        <Input name="reason" maxLength={200} />
      </Label>
      <Button type="submit" disabled={pending}>
        {pending ? "Envoi…" : "Donner"}
      </Button>
      {state.status !== "idle" && (
        <p
          role="status"
          className={`text-sm ${state.status === "ok" ? "text-success" : "text-danger"}`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
