import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { enterNet, exitNet, type NetElement } from "../ui/tilt-net";

/**
 * Flou au survol (05/12) : incliné en 3D, le calque de la carte était rastérisé à 1 pixel par
 * pixel CSS (illustration floue sur écran à 125-150 %). Pendant le survol, double résolution :
 * contenu agrandi deux fois, réduit de moitié dans la transformation (tilt-net.ts, tcg.css).
 */
const css = readFileSync(new URL("../ui/tcg.css", import.meta.url), "utf8");
const regle = (sel: string) => css.split(`${sel} {`)[1]?.split("}")[0] ?? "";

function faux(): NetElement & { props: Map<string, string>; journal: string[] } {
  const props = new Map<string, string>();
  const journal: string[] = [];
  return {
    props,
    journal,
    dataset: {},
    offsetWidth: 300,
    offsetHeight: 420,
    style: {
      setProperty: (k: string, v: string | null) => {
        props.set(k, v ?? "");
        journal.push(`${k}=${v}`);
      },
      removeProperty: (k: string) => {
        props.delete(k);
        journal.push(`-${k}`);
        return "";
      },
    },
  };
}

describe("survol net : double résolution pendant l'inclinaison", () => {
  it("le contenu est agrandi deux fois et réduit de moitié dans l'inclinaison", () => {
    expect(regle(".tcg-tilt[data-net] > *")).toMatch(/zoom: 2;/);
    const t = regle(".tcg-tilt[data-net]").replace(/\s+/g, " ");
    expect(t).toMatch(/transform-origin: 0 0 !important/);
    // Même géométrie que `.tcg-tilt` : rotation autour du centre de la boîte, perspective 1000px.
    expect(t).toMatch(
      /translate\(50%, 50%\) perspective\(1000px\) rotateX\(var\(--rx\)\) rotateY\(var\(--ry\)\) translate\(-50%, -50%\) scale\(0\.5\) !important/,
    );
    expect(regle(".tcg-tilt").replace(/\s+/g, " ")).toMatch(
      /transform: perspective\(1000px\) rotateX\(var\(--rx\)\) rotateY\(var\(--ry\)\)/,
    );
  });

  it("à l'entrée : boîte figée à sa taille (la page ne bouge pas), bascule sans transition", () => {
    const el = faux();
    enterNet(el, "matrix(1, 0, 0, 1, 0, 0)");
    expect("net" in el.dataset).toBe(true);
    expect(el.props.get("width")).toBe("300px");
    expect(el.props.get("height")).toBe("420px");
    expect(el.props.has("transition")).toBe(false);
    expect(el.journal.indexOf("transition=none")).toBeLessThan(el.journal.indexOf("-transition"));
  });

  it("jamais sans inclinaison réelle (mouvement réduit, planche figée, banc)", () => {
    const el = faux();
    enterNet(el, "none");
    expect("net" in el.dataset).toBe(false);
    expect(el.props.size).toBe(0);
  });

  it("à la sortie : taille libérée, mode quitté", () => {
    const el = faux();
    enterNet(el, "matrix(1, 0, 0, 1, 0, 0)");
    exitNet(el);
    expect("net" in el.dataset).toBe(false);
    expect(el.props.size).toBe(0);
  });
});
