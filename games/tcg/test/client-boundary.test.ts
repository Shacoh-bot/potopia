import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Frontière serveur / client des cartes. Un composant serveur (fichier sans « use client ») ne
 * peut qu'afficher les composants d'un module « use client » : côté serveur, une fonction de ce
 * module n'est qu'une référence client, et l'appeler fait planter le rendu serveur (React #441 :
 * /admin/cartes le 05/12, `artDrawnBelow` appelée depuis v5.tsx). Les tests jsdom ne le voient
 * pas : ils ne passent pas par le rendu serveur.
 */
const UI = resolve(dirname(fileURLToPath(import.meta.url)), "../ui");

const files = readdirSync(UI).filter((f) => /\.tsx?$/.test(f));
const isClient = (src: string) => /^\s*["']use client["']/.test(src);
const sources = new Map(files.map((f) => [f, readFileSync(join(UI, f), "utf8")]));

/** Module relatif de ui/ visé par `spec` (« ./visual-effects » : visual-effects.tsx). */
function target(spec: string) {
  const base = spec.replace(/^\.\//, "");
  return files.find((f) => f === `${base}.tsx` || f === `${base}.ts`);
}

/** Valeurs (pas types, pas composants) importées par `src` depuis un module « use client ». */
function clientValueImports(src: string) {
  const bad: string[] = [];
  for (const m of src.matchAll(/^import\s+(type\s+)?\{([^}]*)\}\s+from\s+"(\.\/[^"]+)";/gm)) {
    if (m[1]) continue;
    const file = target(m[3] ?? "");
    if (!file || !isClient(sources.get(file) ?? "")) continue;
    for (const raw of (m[2] ?? "").split(",")) {
      const name = raw.trim();
      if (!name || name.startsWith("type ")) continue;
      // Composant (Majuscule) : permis, le serveur le rend comme référence client.
      if (/^[A-Z]/.test(name)) continue;
      bad.push(`${name} (${file})`);
    }
  }
  return bad;
}

describe("frontière serveur / client des cartes", () => {
  it("un module serveur n'appelle aucune fonction d'un module « use client »", () => {
    const found = files
      .filter((f) => !isClient(sources.get(f) ?? ""))
      .flatMap((f) => clientValueImports(sources.get(f) ?? "").map((b) => `${f} : ${b}`));
    expect(found).toEqual([]);
  });

  it("v5.tsx prend artDrawnBelow dans un module ordinaire", () => {
    expect(clientValueImports('import { artDrawnBelow } from "./visual-effects";\n')).toEqual([
      "artDrawnBelow (visual-effects.tsx)",
    ]);
    expect(isClient(sources.get("effect-layering.ts") ?? "")).toBe(false);
  });
});
