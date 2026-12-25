import { achievementsVisible } from "@app/achievements";
import { countGames } from "@app/agents";
import { countUnread, listNotifications } from "@app/core";
import { AccountPanel, ActivityFeed, Header, NotificationBell } from "@app/core/ui";
import { getBalance } from "@app/economy";
import { hasAllEmeralds, listItems } from "@app/inventory";
import { EmeraldsProvider } from "@app/inventory/ui";
import { CardBack } from "@app/tcg/ui";
import { Card, resolveTheme, THEME_COOKIE, ThemeSwitcher, StandCard, VolumeControl } from "@app/ui";
import { getStats } from "@app/trois";
import { getBoosterStatus } from "@app/tcg";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import { collectEmerald } from "@/app/actions/inventory";
import {
  markAllNotificationsAsRead,
  markNotificationAsRead,
  sendTestNotification,
} from "@/app/actions/notifications";
import { AchievementToasterHost } from "@/components/AchievementToasterHost";
import { BanniereNoel } from "@/components/BanniereNoel";
import { BoostersDuJour, LigneCompte } from "@/components/Boosters";
import { LuffyRun } from "@/components/LuffyRun";
import { MobileMenu } from "@/components/MobileMenu";
import { PatchNotes } from "@/components/PatchNotes";
import { SideNav } from "@/components/SideNav";
import { SoldeLien, SoldePalace, SoldeProvider, SoldeWanted } from "@/components/Solde";
import { SonicRun } from "@/components/SonicRun";
import { SpinOrb } from "@/components/SpinOrb";
import { SpyroRun } from "@/components/SpyroRun";
import { Ocarina } from "@/components/Ocarina";
import { latestPatchNote, notesFor, PATCH_NOTES } from "@/content/patch-notes";
import { getActivityFeed } from "@/lib/activity";
import { BANNIERE_NOEL_COOKIE, BANNIERE_NOEL_FIN, banniereNoelVisible } from "@/lib/banniere-noel";
import { canSendTestNotification } from "@/lib/notifications";
import { getCurrentMember } from "@/lib/session";
import { NavPending } from "./NavPending";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentMember();
  // Seuls le nom, l'image et le rôle partent vers les composants (ProfileMenu est un composant
  // client : pas d'email ni d'identifiant Discord dans le HTML ni le bundle).
  const profile = { name: user.name, image: user.image };
  // Nouveautés filtrées ici, côté serveur : les lignes admin ne partent pas vers un non-admin.
  const patchNotes = notesFor(PATCH_NOTES, user.role === "admin");
  // Hauts-faits : lien, page et toast seulement s'ils sont visibles pour ce membre (admins tant
  // qu'ils sont fermés), décidé ici côté serveur.
  const showAchievements = achievementsVisible({ isAdmin: user.role === "admin" });
  const cookieStore = await cookies();
  const theme = resolveTheme(cookieStore.get(THEME_COOKIE)?.value);
  // Bannière de Noël : jusqu'à la fin de l'event HO! HO! HOP!, sauf si le membre l'a fermée.
  const banniereNoel = banniereNoelVisible(
    new Date(),
    cookieStore.get(BANNIERE_NOEL_COOKIE)?.value,
  );
  const [notifications, unreadCount, balance, feed, items, trois, agentsGames, boosters] =
    await Promise.all([
      listNotifications(user.id, 15),
      countUnread(user.id),
      getBalance(user.id),
      getActivityFeed(),
      listItems(user.id),
      getStats(user.id),
      countGames(user.id),
      // inventaire des boosters, en lecture seule (les gratuits du jour se prennent d'un clic).
      // Une panne ne casse pas le site : le bloc affiche alors 0.
      getBoosterStatus(user).catch((error: unknown) => {
        console.error("Boosters :", error);
        return null;
      }),
    ]);
  // Solde : la PotoCoin et le montant ouvrent « Ma monnaie » (/wallet, plus d'entrée de menu).
  // Tenu à jour sans recharger après chaque action (SoldeProvider, components/Solde.tsx).
  const monnaie = <SoldeLien />;

  // Colonne de gauche (compte, boosters du jour sur toutes les pages, puis activité compacte) : fixe sur
  // grand écran, où l'activité prend la hauteur restante de l'écran ; dans le menu latéral sur
  // mobile, où elle garde ses lignes.
  const sidePanels = (fill: boolean) => (
    <div className={fill ? "flex h-full flex-col gap-4" : "flex flex-col gap-4"}>
      <AccountPanel user={{ ...profile, role: user.role }}>
        {/* thème One Piece : l'avis de recherche du membre, sa prime = son solde (il remplace
            alors la ligne du profil et le solde, theme-identity / theme-balance) */}
        <SoldeWanted name={profile.name} image={profile.image} />
        {/* thème JoJo : la fiche de Stand du membre (elle remplace la ligne du profil) */}
        <StandCard
          userId={user.id}
          name={profile.name}
          image={profile.image}
          requiem={hasAllEmeralds(items)}
        />
        {/* thème Apothicaire : le registre du Palais intérieur (il remplace le profil et le solde) */}
        <SoldePalace
          name={profile.name}
          image={profile.image}
          stats={{ wordsFound: trois.wordsFound, agentsGames }}
        />
        {/* bloc Boosters étroit (nombre à ouvrir) et monnaie sur la même ligne */}
        <LigneCompte toOpen={boosters?.toOpen ?? 0} monnaie={monnaie} />
        <SideNav isAdmin={user.role === "admin"} showAchievements={showAchievements} />
      </AccountPanel>
      {boosters && <BoostersDuJour etat={boosters} />}
      <Card
        title="Activité récente"
        // sans activité, pas de grande hauteur réservée
        className={
          fill && feed.length > 0 ? "flex min-h-40 flex-1 flex-col overflow-hidden" : undefined
        }
      >
        <ActivityFeed
          items={feed}
          fill={fill && feed.length > 0}
          compact
          rareCardBack={<CardBack animated={false} />}
        />
      </Card>
    </div>
  );

  // Émeraudes du Chaos déjà trouvées : les pages cachent les autres (`HiddenEmerald`), et les 7
  // transforment Sonic en Super Sonic.
  return (
    <SoldeProvider initial={balance}>
      <EmeraldsProvider found={items} collect={collectEmerald}>
        {showAchievements ? <AchievementToasterHost /> : null}
        {/* tout en haut, au-dessus de l'en-tête : le reste du site est décalé d'autant */}
        {banniereNoel ? (
          <BanniereNoel fin={BANNIERE_NOEL_FIN.toISOString()} cookie={BANNIERE_NOEL_COOKIE} />
        ) : null}
        <Header
          user={profile}
          signOut={signOut}
          menuButton={<MobileMenu>{sidePanels(false)}</MobileMenu>}
          actions={
            <>
              <SonicRun superSonic={hasAllEmeralds(items)} />
              <SpyroRun />
              <Ocarina />
              <LuffyRun />
              <SpinOrb />
              {/* nouveautés du site, juste à gauche du thème */}
              <PatchNotes notes={patchNotes} latest={latestPatchNote(patchNotes)} />
              <ThemeSwitcher current={theme} />
              <NotificationBell
                notifications={notifications}
                unreadCount={unreadCount}
                markAsRead={markNotificationAsRead}
                markAllAsRead={markAllNotificationsAsRead}
                sendTest={canSendTestNotification(user.role) ? sendTestNotification : undefined}
              />
              <VolumeControl />
            </>
          }
        />
        {/* Plein écran : la colonne de gauche reste en place au défilement, le reste pour les apps.
          Elle a 6 px de marge intérieure de chaque côté (rattrapés par une marge négative) : ses
          cases ont la place de trembler sous la rafale du thème JoJo sans être coupées. */}
        <div className="flex gap-6 px-4 py-6 lg:px-6">
          {/* data-fx-side : la flèche « To Be Continued » pointe contre cette colonne */}
          <aside
            data-fx-side
            className="animate-rise sticky top-20 -mx-1.5 hidden h-[calc(100dvh-6.5rem)] w-[calc(20rem+0.75rem)] shrink-0 self-start overflow-y-auto px-1.5 lg:block"
          >
            {sidePanels(true)}
          </aside>
          <main className="min-w-0 flex-1">
            <NavPending>{children}</NavPending>
          </main>
        </div>
      </EmeraldsProvider>
    </SoldeProvider>
  );
}
