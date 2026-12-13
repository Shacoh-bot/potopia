import { BRAND } from "@app/config/brand";
import { z } from "zod";
import type { AchievementDef } from "./types";

/**
 * Le catalogue ne contient jamais le nom de marque en dur (règle 3) : `{marque}`, `{monnaie}` et
 * `{monnaies}` sont remplacés au chargement par ceux de `BRAND`.
 */
function withBrand(value: unknown): unknown {
  if (typeof value === "string") {
    return value
      .replaceAll("{marque}", BRAND.name)
      .replaceAll("{monnaies}", BRAND.currency.plural)
      .replaceAll("{monnaie}", BRAND.currency.name);
  }
  if (Array.isArray(value)) return value.map(withBrand);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withBrand(v)]));
  }
  return value;
}

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const coins = z.number().int().nonnegative();

const tierSchema = z
  .object({
    id: slug,
    name: z.string().min(1),
    threshold: z.number().int().nonnegative(),
    label: z.string().min(1),
    proposedCoins: coins,
    dynamic: z.boolean().optional(),
  })
  .strict()
  .refine((t) => (t.dynamic ? t.threshold === 0 : t.threshold > 0), {
    message: "seuil : > 0, ou 0 pour un seuil dynamique",
  });

const defSchema = z
  .object({
    id: slug,
    category: z.string().min(1),
    name: z.string().min(1),
    condition: z.string().min(1),
    hidden: z.boolean(),
    hint: z.string().min(1).optional(),
    proposedCoins: coins,
    tiers: z.array(tierSchema),
    reviewAtSetEnd: z.boolean(),
    tracking: z.enum(["server", "client", "paused"]),
  })
  .strict();

/**
 * Valide le catalogue au chargement du module : forme de chaque haut-fait, identifiants uniques
 * (hauts-faits et paliers), seuils croissants. Remplace les jetons de marque.
 */
export function parseCatalog(raw: unknown): readonly AchievementDef[] {
  const defs = z.array(defSchema).parse(withBrand(raw));
  const ids = new Set<string>();
  for (const def of defs) {
    for (const id of [def.id, ...def.tiers.map((t) => t.id)]) {
      if (ids.has(id)) throw new Error(`Catalogue des hauts-faits : identifiant en double ${id}`);
      ids.add(id);
    }
    const fixed = def.tiers.filter((t) => !t.dynamic).map((t) => t.threshold);
    if (fixed.some((t, i) => i > 0 && t <= (fixed[i - 1] ?? 0))) {
      throw new Error(`Catalogue des hauts-faits : seuils non croissants pour ${def.id}`);
    }
  }
  return Object.freeze(defs.map((def) => Object.freeze(def)));
}
