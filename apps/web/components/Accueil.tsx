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

type App = Pick<AppEntry, "id" | "name" | "icon" | "route" | "art">;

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

function Tuiles({ apps }: { apps: App[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {apps.map((a) => {
        const Icon = ICONS[a.icon] ?? Grid3x3;
        return (
          <li key={a.id}>
            <Link
              href={a.route}
              aria-label={a.name}
              className="bg-surface/80 hover:border-accent/70 relative flex size-[176px] flex-none flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-(--frame) text-center text-sm transition-transform hover:-translate-y-1"
            >
              {a.art ? (
                // illustration fixe de l'app, comme AppGrid
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.art} alt="" className="absolute inset-0 size-full object-contain" />
              ) : (
                <>
                  <Icon size={30} className="text-accent" aria-hidden />
                  <span className="text-text line-clamp-2 px-1 font-semibold">{a.name}</span>
                </>
              )}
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
