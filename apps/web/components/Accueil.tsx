import type { AppEntry } from "@app/core";
import {
  Clock12,
  Grid3x3,
  Lightbulb,
  Palette,
  PersonStanding,
  Shield,
  Trophy,
  VenetianMask,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

/*
 * Apps de l'accueil : tuiles fixes de 176 × 176, rangées par catégorie (DAILY, VERSUS, puis le
 * reste), groupes côte à côte, sans titre. Une app qui n'est dans aucune catégorie rejoint le
 * dernier groupe : une nouvelle app ne disparaît jamais de l'accueil.
 */

const ICONS: Record<string, LucideIcon> = {
  clock: Clock12,
  grid: Grid3x3,
  lightbulb: Lightbulb,
  mask: VenetianMask,
  palette: Palette,
  person: PersonStanding,
  shield: Shield,
  trophy: Trophy,
};

/** Catégories de l'accueil, dans l'ordre : jeux du jour, jeux à deux, le reste. */
export const APP_CATEGORIES: readonly { id: string; apps: readonly string[] }[] = [
  { id: "daily", apps: ["trois", "douze", "pose"] },
  { id: "versus", apps: ["agents", "morpion"] },
  { id: "apps", apps: ["goty", "ideas", "admin"] },
];

/** Apps retirées de l'accueil (toujours ouvertes par leur adresse) : le vote des designs de cartes. */
export const HIDDEN_ON_HOME: readonly string[] = ["cards"];

type App = Pick<AppEntry, "id" | "name" | "icon" | "route" | "art" | "artLetters">;

/**
 * Range les apps visibles par catégorie, dans l'ordre des catégories puis de leur liste ; les apps
 * sans catégorie vont à la fin du dernier groupe, les apps retirées de l'accueil sont écartées.
 * Les groupes vides disparaissent.
 */
export function groupApps<T extends { id: string }>(apps: readonly T[]): T[][] {
  const shown = apps.filter((a) => !HIDDEN_ON_HOME.includes(a.id));
  const placed = new Set(APP_CATEGORIES.flatMap((c) => c.apps));
  const groups = APP_CATEGORIES.map((c) =>
    c.apps.flatMap((id) => shown.filter((a) => a.id === id)),
  );
  const rest = shown.filter((a) => !placed.has(a.id));
  groups[groups.length - 1]?.push(...rest);
  return groups.filter((g) => g.length > 0);
}

// Effets des tuiles repris d'AppGrid (accueil d'avant le 18/12), à la taille fixe de 176 px :
// reflet au survol (.shine), tuile qui bascule en perspective, et pour une tuile illustrée cadre
// tournant, lueur, zoom de l'image et lettres façon Wordle de TROIS (styles .app-art, theme.css).
// Pas de bordure sur les tuiles illustrées (thème JoJo : ni cadre jaune, ni bordure).
const TILE =
  "group shine relative flex size-[176px] flex-none rounded-xl [transform:perspective(600px)] transition-all duration-300";

function Tuiles({ apps }: { apps: App[] }) {
  return (
    <ul className="app-tiles stagger flex flex-wrap gap-3">
      {apps.map((a) => {
        if (a.art) {
          return (
            <li key={a.id} className="app-art-cell relative">
              <Link
                href={a.route}
                aria-label={a.name}
                className={`${TILE} app-art hover:[transform:perspective(600px)_rotateX(8deg)_translateY(-6px)_scale(1.04)]`}
              >
                {/* illustration fixe de l'app, comme AppGrid */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={a.art}
                  alt=""
                  draggable={false}
                  className="app-art-img size-full object-cover"
                />
              </Link>
              {a.artLetters && (
                <span className="app-art-pops" aria-hidden>
                  {[...a.artLetters].map((letter, i) => (
                    <span key={i}>{letter}</span>
                  ))}
                </span>
              )}
            </li>
          );
        }
        const Icon = ICONS[a.icon] ?? Grid3x3;
        return (
          <li key={a.id}>
            <Link
              href={a.route}
              aria-label={a.name}
              className={`${TILE} app-tile bg-surface/80 hover:border-accent/70 flex-col items-center justify-center gap-2.5 border border-(--frame) p-3 text-center text-sm hover:[transform:perspective(600px)_rotateX(8deg)_translateY(-4px)] hover:shadow-[0_14px_30px_-12px_var(--accent)]`}
            >
              <span className="bg-arcane/15 ring-accent/30 group-hover:ring-accent/70 grid size-14 place-items-center rounded-full ring-1 transition-shadow group-hover:shadow-[0_0_18px_var(--accent)]">
                <Icon
                  size={30}
                  className="text-accent group-hover:animate-float transition-transform duration-300 group-hover:scale-110"
                  aria-hidden
                />
              </span>
              <span className="font-display text-text line-clamp-2 px-1 text-base font-semibold tracking-wide">
                {a.name}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Les apps de l'accueil, groupées par catégorie, groupes côte à côte. */
export function AppsParCategorie({ apps }: { apps: App[] }) {
  return (
    <div className="flex flex-wrap gap-x-10 gap-y-5">
      {groupApps(apps).map((groupe) => (
        <Tuiles key={groupe[0]?.id} apps={groupe} />
      ))}
    </div>
  );
}
