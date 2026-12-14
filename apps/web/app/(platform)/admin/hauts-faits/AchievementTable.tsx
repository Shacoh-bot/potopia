"use client";

import type { AchievementAdminRow } from "@app/achievements";
import {
  ALL_CATEGORIES,
  AchievementFilterBar,
  achievementCategories,
  filterAchievements,
} from "@app/achievements/ui";
import { Badge, cx, EmptyState } from "@app/ui";
import { useId, useMemo, useState } from "react";
import { TRACKING_LABELS } from "./labels";

/**
 * Tableau « Par haut-fait » de l'admin, avec recherche (nom, condition, catégorie, paliers, sans
 * casse ni accents) et filtre de catégorie, côté client. L'admin voit les cachés en clair.
 */
export function AchievementTable({ rows }: { rows: readonly AchievementAdminRow[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const tableId = useId();
  const searchable = useMemo(() => rows.map((r) => ({ ...r, description: r.condition })), [rows]);
  const categories = useMemo(() => achievementCategories(rows), [rows]);
  const shown = useMemo(
    () => filterAchievements(searchable, { query, category }),
    [searchable, query, category],
  );

  return (
    <div className="flex flex-col gap-3">
      <AchievementFilterBar
        query={query}
        category={category}
        categories={categories}
        count={shown.length}
        onQueryChange={setQuery}
        onCategoryChange={setCategory}
        controls={tableId}
      />
      {shown.length === 0 ? (
        <EmptyState
          title="Aucun haut-fait ne correspond à la recherche."
          description="Essaie un autre mot, ou la catégorie « Toutes »."
        />
      ) : (
        <div className="overflow-x-auto">
          <table id={tableId} className="w-full text-sm">
            <thead className="text-muted text-left text-xs">
              <tr>
                <th className="py-1 pr-3 font-medium">Haut-fait</th>
                <th className="py-1 pr-3 font-medium">Catégorie</th>
                <th className="py-1 pr-3 font-medium">Suivi</th>
                <th className="py-1 pr-3 text-right font-medium">Paliers</th>
                <th className="py-1 pr-3 text-right font-medium">Déblocages</th>
                <th className="py-1 text-right font-medium">Membres</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={cx("border-border border-t", !r.unlocks && "text-muted")}>
                  <td className="py-1 pr-3">
                    {r.name} <span className="text-muted text-xs">({r.id})</span>
                    {r.hidden ? <span className="text-muted text-xs"> · caché</span> : null}
                  </td>
                  <td className="py-1 pr-3">{r.category}</td>
                  <td className="py-1 pr-3">
                    {r.tracking === "server" ? (
                      "serveur"
                    ) : (
                      <Badge>{TRACKING_LABELS[r.tracking]}</Badge>
                    )}
                  </td>
                  <td className="py-1 pr-3 text-right tabular-nums">{r.tierCount}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{r.unlocks}</td>
                  <td className="py-1 text-right tabular-nums">{r.members}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
