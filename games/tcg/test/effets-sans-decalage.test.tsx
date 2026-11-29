import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardEditor, TUNING_BOX_HEIGHT } from "../ui/CardEditor";

/**
 * Fiche carte admin : cocher ou décocher un effet ne doit rien décaler (demande du 24/11, revenue
 * le 29/11 : les réglages qui s'ouvraient sous la liste agrandissaient la page, et en bas de page
 * décocher faisait remonter tout l'écran). Le bloc des réglages est toujours là, de hauteur fixe,
 * et défile en dedans : le reste de la fiche est identique quel que soit le nombre d'effets cochés.
 */
const EFFETS = [
  { key: "boum", name: "Boum" },
  { key: "parallaxe", name: "Parallaxe" },
  { key: "lenticulaire", name: "Lenticulaire" },
];

function fiche(coches: string[]) {
  return renderToStaticMarkup(
    <CardEditor
      card={null}
      sets={[]}
      families={[]}
      visualEffects={EFFETS}
      imageUrl={null}
      fromIdea={{ id: "idee", initial: { visualEffectKeys: coches }, hasCards: false }}
      save={async (s) => s}
    />,
  );
}

/** Le bloc des réglages : sa balise d'ouverture (classes comprises). */
const boite = (html: string) => /<div[^>]*data-effect-tuning-box[^>]*>/.exec(html)?.[0] ?? "";

/** La fiche sans le contenu du bloc des réglages ni l'état des cases et de l'aperçu. */
function sansReglages(html: string) {
  const debut = html.indexOf("data-effect-tuning-box");
  return (
    html
      .slice(0, debut)
      .replace(/ checked=""/g, "")
      // le lien « Reprendre ceux de l'autre version » garde sa place : seule sa visibilité change
      .replace(/ invisible"/g, ' "')
      .replace(/ disabled=""/g, "")
      .replace(/ aria-hidden="(true|false)"/g, "")
      .replace(/<div class="tcg-vfx[\s\S]*$/, "")
  );
}

describe("fiche carte admin : cocher un effet ne décale rien", () => {
  it("le bloc des réglages est là même sans effet coché, à hauteur fixe qui défile", () => {
    for (const coches of [[], ["boum"], ["boum", "parallaxe", "lenticulaire"]]) {
      const b = boite(fiche(coches));
      expect(b, `cochés : ${coches.join(",")}`).toContain(TUNING_BOX_HEIGHT);
      expect(b).toContain("overflow-y-auto");
    }
  });

  it("chaque effet coché a ses réglages dans le bloc, et nulle part ailleurs", () => {
    const html = fiche(["boum", "lenticulaire"]);
    const dedans = html.slice(html.indexOf("data-effect-tuning-box"));
    expect(dedans).toContain('data-effect-tuning="boum"');
    expect(dedans).toContain('data-effect-tuning="lenticulaire"');
    expect(html.match(/data-effect-tuning="/g)).toHaveLength(2);
  });

  it("au-dessus du bloc, la liste des effets ne change pas en cochant (haut ou bas de liste)", () => {
    const vide = fiche([]);
    expect(vide).toContain("Coche un effet");
    // seule la liste et son en-tête sont comparés : l'aperçu de la carte montre l'effet coché
    const liste = (html: string) => {
      const i = html.indexOf('aria-labelledby="tcg-visual-effects"');
      return sansReglages(html.slice(i));
    };
    expect(liste(fiche(["lenticulaire"]))).toBe(liste(vide));
    expect(liste(fiche(["boum"]))).toBe(liste(vide));
  });
});
