import { HoverLink as Link } from "@/components/HoverLink";
import { BRAND } from "@app/config/brand";
import { isGotyEnabled } from "@app/config/features";
import { Card } from "@app/ui";
import { countIdeas } from "@app/ideas";
import {
  BookOpen,
  BookOpenCheck,
  Coins,
  FlaskConical,
  Gift,
  Layers,
  Lightbulb,
  Medal,
  Music,
  Package,
  Smile,
  Trophy,
} from "lucide-react";
import type { Metadata } from "next";
import { getCurrentAdmin } from "@/lib/session";
import { PreloadBoostersOnIdle } from "./boosters/PreloadBoostersOnIdle";

export const metadata: Metadata = { title: "Administration" };

const SECTIONS = (ideasCount: number) => [
  {
    href: "/admin/goty",
    title: "GOTY Party",
    description: "Éditions annuelles, participants et organisation de la soirée.",
    icon: Trophy,
  },
  {
    href: "/admin/economy",
    title: "Monnaie",
    description: `Soldes des membres, crédits et débits de ${BRAND.currency.plural}.`,
    icon: Coins,
  },
  {
    href: "/admin/dons",
    title: "Dons aux membres",
    description: `Donner des boosters, donner ou reprendre des ${BRAND.currency.plural}, journal des dons.`,
    icon: Gift,
  },
  {
    href: "/admin/ideas",
    title: "Boîte à idées",
    description: `${ideasCount} idée${ideasCount > 1 ? "s" : ""} reçue${ideasCount > 1 ? "s" : ""}.`,
    icon: Lightbulb,
  },
  {
    href: "/admin/cartes",
    title: "Cartes",
    description: "Cartes du jeu : créer, modifier, importer.",
    icon: Layers,
  },
  {
    href: "/admin/boosters",
    title: "Boosters (test)",
    description: "Ouvrir des paquets de cartes, gratuits et illimités.",
    icon: Package,
  },
  {
    href: "/admin/potodex",
    title: "Potodex (test)",
    description: "Les cartes trouvées dans tes paquets, set par set.",
    icon: BookOpen,
  },
  {
    href: "/admin/potodex?complet=1",
    title: "Potodex complet",
    description: "Aperçu du Potodex avec toutes les cartes débloquées (lecture seule).",
    icon: BookOpenCheck,
  },
  {
    href: "/admin/sons-victoire",
    title: "Sons de victoire",
    description: "Sons joués au retournement des SR et SSR : synchroniser le dossier de la liste.",
    icon: Music,
  },
  {
    href: "/admin/banc-cartes",
    title: "Banc d'essai des cartes",
    description:
      "Une carte, une rangée de booster ou une planche : couper les strates, compter les images.",
    icon: FlaskConical,
  },
  {
    href: "/admin/hauts-faits",
    title: "Hauts-faits",
    description: "État, déblocages par haut-fait, recalcul pour tous et toast de démonstration.",
    icon: Medal,
  },
  {
    href: "/admin/mascotte",
    title: "Mascotte",
    description: "Images de la mascotte (stockage privé).",
    icon: Smile,
  },
];

export default async function AdminPage() {
  // Le layout vérifie déjà, mais une page peut être rendue sans lui : on revérifie.
  await getCurrentAdmin();
  const sections = SECTIONS(await countIdeas()).filter(
    (section) => section.href !== "/admin/goty" || isGotyEnabled(),
  );
  return (
    <Card title="Administration">
      <ul className="grid gap-3 sm:grid-cols-2">
        {sections.map(({ href, title, description, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="border-border hover:border-accent rounded-theme flex gap-3 border p-4 transition-colors"
            >
              <Icon size={24} className="text-accent shrink-0" aria-hidden />
              <span>
                <span className="text-text block text-sm font-medium">{title}</span>
                <span className="text-muted text-sm">{description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <PreloadBoostersOnIdle />
    </Card>
  );
}
