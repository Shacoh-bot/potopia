import { getTraineauState, TRAINEAU_NAME } from "@app/traineau";
import { TraineauGame } from "@app/traineau/ui";
import type { Metadata } from "next";
import { Breadcrumb } from "@/components/Breadcrumb";
import { getCurrentMember } from "@/lib/session";

export const metadata: Metadata = { title: TRAINEAU_NAME };

/** Traîneau express (event de Noël 2026) : le jeu, l'état de l'event et les meilleurs scores. */
export default async function TraineauPage() {
  const user = await getCurrentMember();
  const state = await getTraineauState({ userId: user.id });
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb />
      <TraineauGame initial={state} />
    </div>
  );
}
