import { isAdmin } from "@app/core";
import { getTraineauState, TRAINEAU_NAME } from "@app/traineau";
import { TraineauGame } from "@app/traineau/ui";
import type { Metadata } from "next";
import { Breadcrumb } from "@/components/Breadcrumb";
import { getCurrentMember } from "@/lib/session";
import { getTraineauMusicUrl } from "@/lib/traineau-music";

export const metadata: Metadata = { title: TRAINEAU_NAME };

/**
 * Traîneau express (event de Noël 2026) : le jeu, sa musique (si envoyée), l'état de l'event et les
 * meilleurs scores. Les admins y envoient la musique.
 */
export default async function TraineauPage() {
  const user = await getCurrentMember();
  const [state, musicUrl] = await Promise.all([
    getTraineauState({ userId: user.id }),
    getTraineauMusicUrl(),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb />
      <TraineauGame initial={state} musicUrl={musicUrl} canUploadMusic={isAdmin(user.discordId)} />
    </div>
  );
}
