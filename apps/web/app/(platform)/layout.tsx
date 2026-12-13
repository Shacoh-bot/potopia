import { achievementsVisible } from "@app/achievements";
import { countGames } from "@app/agents";
import { countUnread, listNotifications } from "@app/core";
import { AccountPanel, ActivityFeed, Header, NotificationBell } from "@app/core/ui";
import { getBalance } from "@app/economy";
import { BalanceCard } from "@app/economy/ui";
import { countEmeralds, hasAllEmeralds, listItems } from "@app/inventory";
import { EmeraldsProvider } from "@app/inventory/ui";
import {
  Card,
  resolveTheme,
  THEME_COOKIE,
  ThemeSwitcher,
  PalaceRecord,
  StandCard,
  VolumeControl,
  WantedPoster,
} from "@app/ui";
import { getStats } from "@app/trois";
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
import { LuffyRun } from "@/components/LuffyRun";
import { MobileMenu } from "@/components/MobileMenu";
import { PatchNotes } from "@/components/PatchNotes";
import { SideNav } from "@/components/SideNav";
import { SonicRun } from "@/components/SonicRun";
import { SpinOrb } from "@/components/SpinOrb";
import { SpyroRun } from "@/components/SpyroRun";
import { Ocarina } from "@/components/Ocarina";
import { latestPatchNote, notesFor, PATCH_NOTES } from "@/content/patch-notes";
import { getActivityFeed } from "@/lib/activity";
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
  const theme = resolveTheme((await cookies()).get(THEME_COOKIE)?.value);
  const [notifications, unreadCount, balance, feed, items, trois, agentsGames] = await Promise.all([
    listNotifications(user.id, 15),
    countUnread(user.id),
    getBalance(user.id),
    getActivityFeed(),
    listItems(user.id),
    getStats(user.id),
    countGames(user.id),
  ]);
  // Fiche de Stand (thème JoJo) : ses six notes viennent des vraies données du membre.
  const standStats = {
    balance,
    avgTries: trois.wordsFound
      ? trois.dist.reduce((sum: number, n: number, i: number) => sum + n * (i + 1), 0) /
        trois.wordsFound
      : null,
    agentsGames,
    maxStreak: trois.maxStreak,
    perfectDays: trois.perfectDays,
    emeralds: countEmeralds(items),
  };

  // Colonne de gauche (compte puis activité) : fixe sur grand écran, où l'activité prend la hauteur
  // restante de l'écran ; dans le menu latéral sur mobile, où elle garde ses 10 lignes.
  const sidePanels = (fill: boolean) => (
    <div className={fill ? "flex h-full flex-col gap-4" : "flex flex-col gap-4"}>
      <AccountPanel user={{ ...profile, role: user.role }}>
        {/* thème One Piece : l'avis de recherche du membre, sa prime = son solde (il remplace
            alors la ligne du profil et le solde, theme-identity / theme-balance) */}
        <WantedPoster name={profile.name} image={profile.image} bounty={balance} />
        {/* thème JoJo : la fiche de Stand du membre (elle remplace la ligne du profil) */}
        <StandCard userId={user.id} name={profile.name} image={profile.image} stats={standStats} />
        {/* thème Apothicaire : le registre du Palais intérieur (il remplace le profil et le solde) */}
        <PalaceRecord
          name={profile.name}
          image={profile.image}
          stats={{ wordsFound: trois.wordsFound, agentsGames, balance }}
        />
        <div className="theme-balance">
          <BalanceCard balance={balance} />
        </div>
        <SideNav isAdmin={user.role === "admin"} showAchievements={showAchievements} />
      </AccountPanel>
      <Card
        title="Activité récente"
        className={fill ? "flex min-h-40 flex-1 flex-col overflow-hidden" : undefined}
      >
        <ActivityFeed items={feed} fill={fill} />
      </Card>
    </div>
  );

  // Émeraudes du Chaos déjà trouvées : les pages cachent les autres (`HiddenEmerald`), et les 7
  // transforment Sonic en Super Sonic.
  return (
    <EmeraldsProvider found={items} collect={collectEmerald}>
      {showAchievements ? <AchievementToasterHost /> : null}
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
  );
}
