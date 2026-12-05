import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GameCard } from "../ui/GameCard";
import { CARTES_TEST } from "./rendu/cartes";

/**
 * Rendu serveur d'une carte à effets placés (plantage de /admin/cartes le 05/12, React #441).
 * Côté serveur (Server Components), un module « use client » n'est qu'un jeu de références
 * client : ses composants s'affichent plus tard dans le navigateur, mais appeler une de ses
 * fonctions lève une erreur. On remplace `visual-effects` (« use client ») par ce que voit le
 * serveur, puis on rend la carte comme le fait la liste des cartes admin.
 */
vi.mock("../ui/visual-effects", async (original) => {
  const real = await original<Record<string, unknown>>();
  return Object.fromEntries(
    Object.keys(real).map((name) => [
      name,
      /^[A-Z]/.test(name)
        ? () => null
        : () => {
            throw new Error(
              `Attempted to call ${name}() from the server but ${name} is on the client.`,
            );
          },
    ]),
  );
});

const carte = CARTES_TEST[0]?.card;
if (!carte) throw new Error("aucune carte de test");

describe("rendu serveur d'une carte (Server Components)", () => {
  it("une carte à deux effets placés se rend sans appeler le module client", () => {
    const card = {
      ...carte,
      visualEffectKeys: ["poussiere", "etincelles"],
      visualEffectKeysFull: ["poussiere", "etincelles"],
    };
    for (const layout of ["normal", "fullart"] as const)
      expect(() =>
        renderToStaticMarkup(<GameCard card={card} imageUrl="data:," layout={layout} />),
      ).not.toThrow();
  });
});
