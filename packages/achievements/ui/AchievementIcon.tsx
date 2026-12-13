import { useId, useMemo } from "react";
import type { AchievementRank } from "../src/types";
import { ICON_SCENES, MYSTERY_SCENE, sceneIdPrefix } from "./icon-scenes.generated";

/**
 * Icône d'un haut-fait, style « vignette à l'encre » : une petite scène dessinée dans un rond,
 * cerclée d'un anneau à la couleur du rang (bronze, argent, or, platine ; clouté pour or et
 * platine), avec le numéro du palier en pastille quand le haut-fait en a plusieurs.
 * Les scènes viennent de `icon-scenes.generated.ts` (généré, ne pas éditer).
 */
export interface AchievementIconProps {
  achievementId: string;
  rank: AchievementRank;
  /** Rang du palier, 0-based (affiché « tier + 1 »). */
  tier?: number;
  tierCount?: number;
  /** Pas encore débloqué : icône grisée. */
  locked?: boolean;
  /** Caché et pas encore débloqué : icône mystère (ni scène, ni rang, ni palier). */
  hiddenLocked?: boolean;
  /** Côté en px (défaut 64). */
  size?: number;
  /** Texte accessible ; sans titre, l'icône est décorative (aria-hidden). */
  title?: string;
}

const INK = "#2b1e16";

/** Couleurs de l'anneau par rang : [foncé, clair] (mêmes valeurs que le générateur). */
const RING: Record<Exclude<AchievementRank, "platine">, readonly [string, string]> = {
  bronze: ["#c47a3a", "#e0a46a"],
  argent: ["#9aa3ad", "#dfe6ee"],
  or: ["#d9a320", "#ffe08a"],
};
const PLATINUM = ["#ff6fae", "#ffd84d", "#5dffa8", "#5ab8ff", "#b46bff"] as const;

/** 12 clous de l'anneau (or et platine). */
const STUDS = Array.from({ length: 12 }, (_, k) => {
  const t = (Math.PI / 6) * k;
  return [+(32 + 27.3 * Math.cos(t)).toFixed(1), +(32 + 27.3 * Math.sin(t)).toFixed(1)] as const;
});

const LOCKED_STYLE = { filter: "grayscale(1) brightness(.75)", opacity: 0.5 } as const;

function RingGradient({
  id,
  rank,
  mystery,
}: {
  id: string;
  rank: AchievementRank;
  mystery: boolean;
}) {
  if (mystery)
    return (
      <linearGradient id={id} x1="0" y1="0" x2=".3" y2="1">
        <stop offset="0" stopColor="#9a94b4" />
        <stop offset="1" stopColor="#4a4560" />
      </linearGradient>
    );
  if (rank === "platine")
    return (
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        {PLATINUM.map((c, k) => (
          <stop key={c} offset={k / (PLATINUM.length - 1)} stopColor={c} />
        ))}
      </linearGradient>
    );
  const [dark, light] = RING[rank];
  return (
    <linearGradient id={id} x1="0" y1="0" x2=".35" y2="1">
      <stop offset="0" stopColor={light} />
      <stop offset=".55" stopColor={dark} />
      <stop offset="1" stopColor={light} />
    </linearGradient>
  );
}

export function AchievementIcon({
  achievementId,
  rank,
  tier = 0,
  tierCount = 1,
  locked = false,
  hiddenLocked = false,
  size = 64,
  title,
}: AchievementIconProps) {
  // Ids SVG uniques par instance (la même icône peut figurer plusieurs fois dans la page).
  const uid = "hf" + useId().replace(/[^A-Za-z0-9_-]/g, "");
  const ring = `${uid}-r`;
  const clip = `${uid}-c`;
  const shade = `${uid}-v`;

  const scene = useMemo(() => {
    const own = hiddenLocked ? undefined : ICON_SCENES[achievementId];
    // Id inconnu (icône pas encore dessinée) : scène mystère, comme le générateur.
    if (own === undefined) return MYSTERY_SCENE;
    return own.replaceAll(sceneIdPrefix(achievementId), `${uid}-s`);
  }, [achievementId, hiddenLocked, uid]);

  const studded = !hiddenLocked && (rank === "or" || rank === "platine");
  const tierLabel =
    !hiddenLocked && tierCount > 1 ? String(Math.max(0, Math.floor(tier)) + 1) : null;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={locked && !hiddenLocked ? LOCKED_STYLE : undefined}
      data-rank={hiddenLocked ? "mystere" : rank}
    >
      {title ? <title>{title}</title> : null}
      <defs>
        <RingGradient id={ring} rank={rank} mystery={hiddenLocked} />
        <clipPath id={clip}>
          <circle cx="32" cy="32" r="24" />
        </clipPath>
        <radialGradient id={shade} cx=".5" cy=".45" r=".6">
          <stop offset=".65" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#3a2410" stopOpacity=".35" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="31" fill={`url(#${ring})`} stroke={INK} strokeWidth="2" />
      {studded
        ? STUDS.map(([cx, cy]) => (
            <circle key={`${cx},${cy}`} cx={cx} cy={cy} r="1.15" fill="#fff" opacity=".8" />
          ))
        : null}
      <g clipPath={`url(#${clip})`}>
        {/* Scène : chaîne SVG STATIQUE générée au build (icon-scenes.generated.ts), jamais une entrée
            utilisateur ni une donnée de la base ; seul l'id d'instance (useId) y est substitué. */}
        <g dangerouslySetInnerHTML={{ __html: scene }} />
        <circle cx="32" cy="32" r="24" fill={`url(#${shade})`} />
      </g>
      <circle cx="32" cy="32" r="24.5" fill="none" stroke={INK} strokeWidth="2.4" />
      {tierLabel ? (
        <g data-tier={tierLabel}>
          <circle
            cx="52.5"
            cy="52.5"
            r="9.5"
            fill="#1b1d2a"
            stroke={`url(#${ring})`}
            strokeWidth="2.2"
          />
          <text
            x="52.5"
            y={tierLabel.length > 1 ? 56.3 : 57}
            fontSize={tierLabel.length > 1 ? 10.5 : 13}
            textAnchor="middle"
            fontWeight="900"
            fontFamily="system-ui,Arial,sans-serif"
            fill="#fff"
          >
            {tierLabel}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
