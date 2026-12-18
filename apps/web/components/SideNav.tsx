"use client";

import { cx } from "@app/ui";
import { Backpack, BookOpen, House, Medal, Shield, Shirt, type LucideIcon } from "lucide-react";
import { HoverLink as Link } from "@/components/HoverLink";
import { usePathname } from "next/navigation";

type Item = {
  href: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  /** Visible seulement si les hauts-faits le sont pour ce membre (drapeau décidé côté serveur). */
  achievements?: boolean;
};

const ITEMS: Item[] = [
  { href: "/", label: "Accueil", icon: House },
  { href: "/avatar", label: "Mon avatar", icon: Shirt },
  // le Potodex des membres (sets publiés)
  { href: "/potodex", label: "Potodex", icon: BookOpen },
  { href: "/hauts-faits", label: "Hauts-faits", icon: Medal, achievements: true },
  { href: "/inventaire", label: "Mon inventaire", icon: Backpack },
  // pas d'entrée « Ma monnaie » : le solde de la colonne de gauche ouvre /wallet
  { href: "/admin", label: "Administration", icon: Shield, adminOnly: true },
];

/** Menu de la colonne de gauche (et du menu mobile). La page courante est mise en avant. */
export function SideNav({
  isAdmin,
  showAchievements = false,
}: {
  isAdmin: boolean;
  showAchievements?: boolean;
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="Menu principal">
      <ul className="flex flex-col gap-0.5">
        {ITEMS.filter(
          (item) => (!item.adminOnly || isAdmin) && (!item.achievements || showAchievements),
        ).map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cx(
                "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-all duration-200",
                isActive(href)
                  ? "bg-accent/10 text-accent font-semibold shadow-[inset_2px_0_0_var(--accent)]"
                  : "text-muted hover:bg-surface-hover hover:text-text hover:translate-x-0.5",
              )}
            >
              <Icon size={16} aria-hidden className="transition-transform group-hover:scale-110" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
