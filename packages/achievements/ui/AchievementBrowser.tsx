"use client";

import { Card, EmptyState } from "@app/ui";
import { useId, useMemo, useState } from "react";
import { AchievementFilterBar } from "./AchievementFilterBar";
import { AchievementRow } from "./AchievementRow";
import { ALL_CATEGORIES, achievementCategories, filterAchievements } from "./filter";
import type { AchievementRowModel } from "./progress";

/*
 * Page « Mes hauts-faits » : hauts-faits par catégorie avec recherche et filtre de catégorie
 * (état côté client). Les lignes arrivent déjà mises en forme par le serveur (`achievementRow`) :
 * un caché pas encore débloqué n'y est que « ??? » et son indice, son vrai nom ne part pas vers
 * le navigateur et ne peut donc pas être trouvé.
 */

export function AchievementBrowser({ rows }: { rows: readonly AchievementRowModel[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const listId = useId();
  const categories = useMemo(() => achievementCategories(rows), [rows]);
  const filtered = useMemo(
    () => filterAchievements(rows, { query, category }),
    [rows, query, category],
  );

  const groups = categories.flatMap((name) => {
    const shown = filtered.filter((r) => r.category === name);
    if (shown.length === 0) return [];
    const all = rows.filter((r) => r.category === name);
    return [{ name, shown, total: all.length, unlocked: all.filter((r) => !r.locked).length }];
  });

  return (
    <>
      <Card>
        <AchievementFilterBar
          query={query}
          category={category}
          categories={categories}
          count={filtered.length}
          onQueryChange={setQuery}
          onCategoryChange={setCategory}
          controls={listId}
        />
      </Card>
      <div id={listId} className="flex flex-col gap-4">
        {groups.length === 0 ? (
          <Card>
            <EmptyState
              title="Aucun haut-fait ne correspond à la recherche."
              description="Essaie un autre mot, ou la catégorie « Toutes »."
            />
          </Card>
        ) : (
          groups.map((group) => (
            <Card key={group.name} title={`${group.name} · ${group.unlocked} / ${group.total}`}>
              <ul className="grid gap-2 lg:grid-cols-2">
                {group.shown.map((row) => (
                  <AchievementRow key={row.id} row={row} />
                ))}
              </ul>
            </Card>
          ))
        )}
      </div>
    </>
  );
}
