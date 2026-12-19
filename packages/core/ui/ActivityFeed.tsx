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
  createdAt: Date;
};

type Props = {
  items: ActivityItem[];
  /** Remplit la hauteur du parent (flex) et défile, au lieu de montrer 10 lignes. */
  fill?: boolean;
  /** Lignes serrées, petit avatar, date courte (colonne de gauche). */
  compact?: boolean;
};

export function ActivityFeed({ items, fill = false, compact = false }: Props) {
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
  const rows = items.map((item) => (
    <li
      key={item.id}
      className={`flex items-center ${compact ? "gap-2 py-1.5" : "gap-3 py-3"} ${item.highlight ? "bg-accent/8 -mx-2 rounded-md px-2 shadow-[inset_2px_0_0_var(--accent)]" : ""}`}
    >
      <Avatar name={item.user?.name ?? "?"} src={item.user?.image} size={compact ? 20 : 28} />
      <p className={`text-text min-w-0 flex-1 ${compact ? "text-[13px] leading-snug" : "text-sm"}`}>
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
  ));
  return fill ? (
    <ul className={`${listClass} min-h-0 flex-1 overflow-y-auto`}>{rows}</ul>
  ) : (
    // 10 lignes visibles, le reste défile.
    <VisibleRows rows={compact ? COMPACT_ROWS : VISIBLE_ROWS} className={listClass}>
      {rows}
    </VisibleRows>
  );
}
