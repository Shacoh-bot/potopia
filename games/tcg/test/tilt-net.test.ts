import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { enterNet, netFactor, type NetElement } from "../ui/tilt-net";

/**
 * Flou au survol (05/12) : incliné en 3D, le calque de la carte était rastérisé à 1 pixel par
 * pixel CSS (illustration floue sur écran à 125-150 %). Saut de netteté (12/12) : avec un ×2 fixe,
 * la carte graphique réduisait ce calque dans une planche réduite (crénelé au survol, lissé au
 * repos). Résolution exacte : contenu agrandi de --net = densité de l'écran (entière dans Firefox), réduit
 * d'autant dans la transformation, dès l'affichage (tilt-net.ts, tcg.css, Tilt.tsx).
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
      getPropertyValue: (k: string) => props.get(k) ?? "",
      removeProperty: (k: string) => {
        props.delete(k);
        journal.push(`-${k}`);
        return "";
      },
    },
  };
}

const tilt = readFileSync(new URL("../ui/Tilt.tsx", import.meta.url), "utf8");

describe("résolution exacte : même netteté au repos et au survol", () => {
  it("facteur = densité de l'écran (Chrome), entière dans Firefox, borné", () => {
    expect(netFactor(1, false)).toBe(1);
    expect(netFactor(1.5, false)).toBe(1.5);
    expect(netFactor(1.25, false)).toBe(1.25);
    expect(netFactor(1, true)).toBe(1);
    expect(netFactor(1.5, true)).toBe(2); // 1,5 non entier : flou au survol dans Firefox
    expect(netFactor(1.25, true)).toBe(2);
    expect(netFactor(2, true)).toBe(2);
    expect(netFactor(0.8, false)).toBe(1);
    expect(netFactor(8, false)).toBe(4);
    expect(netFactor(0, false)).toBe(0);
  });

  it("contenu agrandi de --net et réduit d'autant, même géométrie qu'en `.tcg-tilt`", () => {
    expect(regle(".tcg-tilt[data-net] > *")).toMatch(/zoom: var\(--net\);/);
    expect(regle(".tcg-tilt[data-net]")).toMatch(
      /display: inline-block;[\s\S]*vertical-align: top;/,
    );
    const t = regle(".tcg-tilt[data-net]").replace(/\s+/g, " ");
    expect(t).toMatch(/transform-origin: 0 0 !important/);
    expect(t).toContain(
      "translate(calc(50% / var(--net)), calc(50% / var(--net))) perspective(1000px) rotateX(var(--rx)) rotateY(var(--ry)) translate(calc(-50% / var(--net)), calc(-50% / var(--net))) scale(calc(1 / var(--net))) !important",
    );
    expect(regle(".tcg-tilt").replace(/\s+/g, " ")).toMatch(
      /transform: perspective\(1000px\) rotateX\(var\(--rx\)\) rotateY\(var\(--ry\)\)/,
    );
    expect(regle('.tcg-bench[data-sans~="incl"] .tcg-tilt[data-net]')).toMatch(
      /transform: scale\(calc\(1 \/ var\(--net\)\)\) !important;/,
    );
  });

  it("à l'entrée : boîte agrandie de --net, même place dans la page, bascule sans transition", () => {
    const el = faux();
    el.props.set("border-radius", "18px");
    enterNet(el, 0.73);
    expect("net" in el.dataset).toBe(true);
    expect(el.props.get("--net")).toBe("0.73");
    expect(el.props.get("width")).toBe(`${300 * 0.73}px`);
    expect(el.props.get("height")).toBe(`${420 * 0.73}px`);
    expect(el.props.get("margin-right")).toBe(`${300 - 300 * 0.73}px`);
    expect(el.props.get("margin-bottom")).toBe(`${420 - 420 * 0.73}px`);
    expect(el.props.get("border-radius")).toBe("calc(18px * 0.73)");
    expect(el.props.has("transition")).toBe(false);
    expect(el.journal.indexOf("transition=none")).toBeLessThan(el.journal.indexOf("-transition"));
  });

  it("jamais en mouvement réduit (facteur 0) ni pour une carte cachée (boîte nulle)", () => {
    const a = faux();
    enterNet(a, 0);
    expect("net" in a.dataset).toBe(false);
    const b = faux();
    b.offsetWidth = 0;
    enterNet(b, 1.5);
    expect("net" in b.dataset).toBe(false);
    expect(a.props.size + b.props.size).toBe(0);
  });

  it("<Tilt> y passe dès l'affichage (sauf mouvement réduit) et n'en sort plus", () => {
    expect(tilt).toMatch(/matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return;/);
    expect(tilt.split("enterNet(el, netFactor(devicePixelRatio, GECKO()));").length).toBe(3);
    expect(tilt).not.toMatch(/exitNet|NET_SETTLE_MS/);
  });
});
