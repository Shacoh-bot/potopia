import { ensureMissingAvatars, getVisibleApps } from "@app/core";
import { Place } from "@app/avatar/ui";
import { Card, EmptyState } from "@app/ui";
import { HiddenEmerald } from "@app/inventory/ui";
import Link from "next/link";
import { after } from "next/server";
import { AppsParCategorie } from "@/components/Accueil";
import { avatarLayout, getOwnAvatar, getPlaceSnapshot, sprites } from "@/lib/avatar";
import { getCurrentMember } from "@/lib/session";

/**
 * Accueil (proposition K, retenue le 18/12/2026) : les apps en tuiles de 176 px, groupées par
 * catégorie sans titre (DAILY et VERSUS côte à côte, puis le reste), puis la place entière à sa
 * taille normale. Les boosters du jour et l'activité compacte sont dans la colonne de gauche
 * (layout).
 */
export default async function DashboardPage() {
  const user = await getCurrentMember();
  const apps = getVisibleApps(user);
  // Son propre avatar d'abord, pour apparaître sur la place dès la première visite.
  await getOwnAvatar(user.id);
  const place = await getPlaceSnapshot();
  // Les membres sans avatar en reçoivent un après la réponse : ils rejoignent la place au rafraîchissement.
  after(() =>
    ensureMissingAvatars({ sprites }).catch((error) => console.error("Avatars :", error)),
  );

  return (
    // la page prend au moins la hauteur de la fenêtre, la place prend le reste
    <div className="flex min-h-[calc(100dvh-6.5rem)] w-full flex-col gap-4">
      <Card aria-label="Apps">
        {apps.length > 0 ? (
          <AppsParCategorie apps={apps} />
        ) : (
          <EmptyState title="Aucune app pour l'instant" description="Les jeux arrivent bientôt." />
        )}
      </Card>
      {/* la place garde un plancher : la scène dessine ses arbres du bas à partir de 400 px */}
      <Card
        title="La place"
        className="flex min-h-[31rem] flex-1 flex-col"
        action={
          <span className="flex items-center gap-2">
            <HiddenEmerald color="green" />
            <Link href="/credits" className="text-muted hover:text-text text-xs">
              Crédits des graphismes
            </Link>
          </span>
        }
      >
        <Place initial={place} layout={avatarLayout} className="flex-1" />
      </Card>
    </div>
  );
}
