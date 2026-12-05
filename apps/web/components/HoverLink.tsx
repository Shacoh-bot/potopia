import Link, { type LinkProps } from "next/link";
import type { AnchorHTMLAttributes, ReactNode, Ref } from "react";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> &
  LinkProps & { children?: ReactNode; ref?: Ref<HTMLAnchorElement> };

/**
 * Lien de Next qui précharge la page ENTIÈRE (données comprises) dès que la souris le survole
 * (perf P3, 05/12) : au clic, la page s'ouvre presque tout de suite. Sans survol, rien de plus que
 * le lien normal (préchargement partiel jusqu'à l'écran de chargement quand il est visible).
 * Pour le menu, les tuiles des apps et jeux, le Potodex et les boosters.
 */
export function HoverLink(props: Props) {
  return <Link {...props} {...HOVER} />;
}

// Option bien lue par le Link de Next 16.4 (client/app-dir/link.js), mais absente des types générés
// pour les routes typées : passée à part.
const HOVER: object = { unstable_dynamicOnHover: true };
