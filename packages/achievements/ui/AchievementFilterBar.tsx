import { Input, Label, Select } from "@app/ui";
import { ALL_CATEGORIES, resultCountLabel } from "./filter";

/*
 * Barre de recherche des hauts-faits (champ texte, menu des catégories, nombre de résultats),
 * contrôlée par son parent (état côté client, aucune requête serveur). Page « Mes hauts-faits »
 * et page admin.
 */

export interface AchievementFilterBarProps {
  query: string;
  category: string;
  categories: readonly string[];
  /** Nombre de lignes qui passent le filtre. */
  count: number;
  onQueryChange: (query: string) => void;
  onCategoryChange: (category: string) => void;
  /** id de la liste filtrée (`aria-controls`). */
  controls?: string;
}

export function AchievementFilterBar({
  query,
  category,
  categories,
  count,
  onQueryChange,
  onCategoryChange,
  controls,
}: AchievementFilterBarProps) {
  return (
    <div
      role="search"
      aria-label="Chercher un haut-fait"
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
    >
      <Label className="min-w-0 flex-1">
        Rechercher
        <Input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Nom, condition, catégorie, palier…"
          autoComplete="off"
          aria-controls={controls}
        />
      </Label>
      <Label className="sm:w-56">
        Catégorie
        <Select
          value={category}
          onChange={(e) => onCategoryChange(e.target.value)}
          aria-controls={controls}
        >
          <option value={ALL_CATEGORIES}>Toutes</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </Label>
      <p
        role="status"
        aria-live="polite"
        className="text-muted pb-2 text-sm whitespace-nowrap tabular-nums"
        data-testid="achievements-count"
      >
        {resultCountLabel(count)}
      </p>
    </div>
  );
}
