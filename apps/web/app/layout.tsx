import { BRAND } from "@app/config/brand";
import {
  ApothicaireDecor,
  Embers,
  JojoDecor,
  OnePieceDecor,
  resolveTheme,
  RgbFans,
  THEME_COOKIE,
} from "@app/ui";
import type { Metadata } from "next";
import {
  Abril_Fatface,
  Anton,
  Cinzel,
  Luckiest_Guy,
  Orbitron,
  Zen_Old_Mincho,
} from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Don } from "@/components/Don";
import { FxLight } from "@/components/FxLight";
import { NextNavigation } from "@/components/NextNavigation";
import { ApothicaireFx } from "@/components/ApothicaireFx";
import { ApothicaireOpening } from "@/components/ApothicaireOpening";
import { JojoFx } from "@/components/JojoFx";
import { MaoMao } from "@/components/MaoMao";
import { ToBeContinued } from "@/components/ToBeContinued";
import { ZaWarudo } from "@/components/ZaWarudo";
import "./globals.css";

// Polices des titres, exposées aux thèmes (voir packages/ui/theme.css) : Cinzel pour Fantasy,
// Orbitron pour RGB, Anton pour JoJo, Luckiest Guy pour One Piece (Abril Fatface : le nom et la
// prime de l'avis de recherche).
// Cinzel et Orbitron sont des polices variables : sans `weight`, un seul fichier couvre toutes les
// graisses. Avec une liste de graisses, Google renvoie le même fichier pour chacune et le build
// Turbopack échoue (« next/font/google queries have exactly one entry »).
// Perf P7 (05/12) : seule Cinzel (thème par défaut) est préchargée. Les autres restent déclarées,
// mais le navigateur ne télécharge leur fichier que lorsqu'un thème (ou un effet) s'en sert.
const display = Cinzel({ subsets: ["latin"], variable: "--font-display-face" });
const gaming = Orbitron({ subsets: ["latin"], variable: "--font-gaming-face", preload: false });
const jojo = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-jojo-face",
  preload: false,
});
const onePiece = Luckiest_Guy({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-onepiece-face",
  preload: false,
});
// Zen Old Mincho : un mincho élégant, comme les titres de l'anime, pour le thème Apothicaire.
const apothicaire = Zen_Old_Mincho({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-apothicaire-face",
  preload: false,
});
const wanted = Abril_Fatface({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-wanted-face",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  icons: { icon: { url: BRAND.favicon, type: "image/png" } },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Thème choisi sur cet appareil (cookie posé par ThemeSwitcher), appliqué dès le rendu serveur.
  const theme = resolveTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html
      lang="fr"
      data-theme={theme}
      className={`${display.variable} ${gaming.variable} ${jojo.variable} ${onePiece.variable} ${wanted.variable} ${apothicaire.variable}`}
    >
      <body className="min-h-dvh antialiased">
        <Embers />
        <RgbFans />
        <JojoDecor />
        <OnePieceDecor />
        <ApothicaireDecor />
        {/* PC faible : effets allégés (classe fx-light, mesure au démarrage ou réglage) */}
        <FxLight />
        {/* liens des packages branchés sur Next : pas de rechargement entre deux pages */}
        <NextNavigation>{children}</NextNavigation>
        {/* défaite dans un jeu : arrêt sur image façon JoJo (toBeContinued() de @app/ui) */}
        <ToBeContinued />
        {/* passage au thème JoJo : arrêt du temps (zaWarudo() de @app/ui) */}
        <ZaWarudo />
        <JojoFx />
        {/* 3 essais ratés de suite à TROIS : Mao Mao juge (maoMao() de @app/ui) */}
        <MaoMao />
        {/* passage au thème One Piece : « ドン!! » (don() de @app/ui) */}
        <Don />
        {/* passage au thème Apothicaire : rouleau du titre (apothicaire() de @app/ui) */}
        <ApothicaireOpening />
        {/* thème Apothicaire : Mao Mao, Jinshi et la lune répondent au clic */}
        <ApothicaireFx />
      </body>
    </html>
  );
}
