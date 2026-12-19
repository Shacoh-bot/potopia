import type { ReactNode } from "react";
import { formatRelative, formatShort } from "./format";
import { Avatar } from "@app/ui";
import { VisibleRows } from "./VisibleRows";

const VISIBLE_ROWS = 10;
/** Mode compact (colonne de gauche) : plus de lignes visibles d'un coup. */
const COMPACT_ROWS = 16;

export type ActivityItem = {
  id: string;
  user: { name: string; image: string | null } | null;
  /** Phrase déjà rédigée par l'app (« a proposé une idée »), sans contenu privé. */
  text: string;
  /** Mise en avant dorée (exploit : 3 sur 3, record…). */
  highlight?: boolean;
  /** Lien de la phrase (la carte tirée dans le Potodex…), facultatif. */
  href?: string;
  /** Carte très rare tirée (SR, SSR, Full art) : ligne mise en scène avec badge, jamais le nom de la carte. */
  rare?: RareKind;
  createdAt: Date;
};

export type RareKind = "sr" | "ssr" | "fullart";

const RARE_LABEL: Record<RareKind, string> = { sr: "SR", ssr: "SSR", fullart: "Full art" };

type Props = {
  items: ActivityItem[];
  /** Remplit la hauteur du parent (flex) et défile, au lieu de montrer 10 lignes. */
  fill?: boolean;
  /** Lignes serrées, petit avatar, date courte (colonne de gauche). */
  compact?: boolean;
  /** Petit dos de carte affiché sur les lignes de carte très rare (fourni par l'app TCG). */
  rareCardBack?: ReactNode;
};

/**
 * Ligne d'une carte très rare (choix B du 19/12) : plus haute, fond sombre teinté, bord arc-en-ciel
 * qui tourne (couleur selon la rareté), petit dos de carte lumineux, gros badge de rareté, heure.
 * Les calques décoratifs ne captent pas la souris (CSS `.activity-rare`, globals.css).
 */
function RareRow({
  item,
  kind,
  compact,
  cardBack,
}: {
  item: ActivityItem;
  kind: RareKind;
  compact: boolean;
  cardBack?: ReactNode;
}) {
  const label = RARE_LABEL[kind];
  return (
    <li className={`activity-rare activity-rare--${kind}`} data-rarity={kind}>
      <span className="activity-rare__back" aria-hidden="true">
        {cardBack ?? <span className="activity-rare__back-fallback" />}
      </span>
      <p className="activity-rare__text min-w-0 flex-1">
        <span className="font-semibold">{item.user?.name ?? "Quelqu'un"}</span>{" "}
        {item.href ? (
          <a href={item.href} className="hover:underline">
            {item.text}
          </a>
        ) : (
          <span>{item.text}</span>
        )}
      </p>
      <span className="activity-rare__badge" title={`Carte ${label}`}>
        {label}
      </span>
      <time dateTime={item.createdAt.toISOString()} className="activity-rare__time shrink-0">
        {compact ? formatShort(item.createdAt) : formatRelative(item.createdAt)}
      </time>
    </li>
  );
}

export function ActivityFeed({ items, fill = false, compact = false, rareCardBack }: Props) {
  if (items.length === 0) {
    return (
      <p className={`text-muted text-center ${compact ? "py-1 text-xs" : "py-6 text-sm"}`}>
        Rien de neuf pour l'instant.
      </p>
    );
  }
  // Le padding horizontal compense le `-mx-2` des lignes mises en avant, sinon rogné par le
  // conteneur défilant.
  const listClass = "stagger divide-border -mx-2 divide-y px-2";
  const rows = items.map((item) =>
    item.rare ? (
      <RareRow
        key={item.id}
        item={item}
        kind={item.rare}
        compact={compact}
        cardBack={rareCardBack}
      />
    ) : (
      <li
        key={item.id}
        className={`flex items-center ${compact ? "gap-2 py-1.5" : "gap-3 py-3"} ${item.highlight ? "bg-accent/8 -mx-2 rounded-md px-2 shadow-[inset_2px_0_0_var(--accent)]" : ""}`}
      >
        <Avatar name={item.user?.name ?? "?"} src={item.user?.image} size={compact ? 20 : 28} />
        <p
          className={`text-text min-w-0 flex-1 ${compact ? "text-[13px] leading-snug" : "text-sm"}`}
        >
          <span className="font-medium">{item.user?.name ?? "Quelqu'un"}</span>{" "}
          {item.href ? (
            <a
              href={item.href}
              className={`hover:underline ${item.highlight ? "text-gradient font-semibold" : ""}`}
            >
              {item.text}
            </a>
          ) : (
            <span className={item.highlight ? "text-gradient font-semibold" : undefined}>
              {item.text}
            </span>
          )}
        </p>
        <time dateTime={item.createdAt.toISOString()} className="text-muted shrink-0 text-xs">
          {compact ? formatShort(item.createdAt) : formatRelative(item.createdAt)}
        </time>
      </li>
    ),
  );
  return fill ? (
    <ul className={`${listClass} min-h-0 flex-1 overflow-y-auto`}>{rows}</ul>
  ) : (
    // 10 lignes visibles, le reste défile.
    <VisibleRows rows={compact ? COMPACT_ROWS : VISIBLE_ROWS} className={listClass}>
      {rows}
    </VisibleRows>
  );
}
