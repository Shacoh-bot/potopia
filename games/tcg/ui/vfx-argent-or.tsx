/**
 * Effets « argent / or » du catalogue (choisis par l'utilisateur le 06/12 après trois tours de propositions) :
 * `paillettes` (Paillettes d'or), `billets` (Pluie de billets en euros), `piecesv2` (Jetons de casino). Même
 * mécanique que Pétales et Confettis (case d'effet, calque par-dessus l'illustration, superposable) :
 *  - chaque élément tombe (translation linéaire) en partant hors champ au-dessus et en finissant hors
 *    champ au-dessous : le recommencement ne se voit jamais ;
 *  - il se balance (va-et-vient adouci, inclinaison liée) : trajectoire courbe, jamais de ligne droite ;
 *  - il culbute en 3D (rotation continue d'un tour complet : fin = début, sans raccord), ou bascule en
 *    va-et-vient synchronisé avec le balancement (vol plané des billets).
 * Sans 3D réelle (ni preserve-3d ni backface-visibility, règle des cartes) : jetons et billets basculent « à plat »
 * (échelle verticale = cosinus de l'angle, recto et verso échangés de profil, tranche du jeton dessinée en 2D).
 * Carte figée ou glissée : animations en pause par les règles communes (`.tcg-still[data-repos]`, banc `data-glisse`).
 */
import type { CSSProperties, ReactNode } from "react";

/** Hauteur du calque en largeurs de carte (carte 5 × 7). */
const H = 1.4;

/** Tirage pseudo-aléatoire figé (même rendu serveur et client). */
const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
};

type Range = [number, number];
type Spec = {
  seed: number;
  count: number;
  /** largeur, en % de la largeur de la carte */
  w: Range;
  /** largeur / hauteur de l'élément */
  aspect: Range;
  /** durée de la chute (s) */
  fall: Range;
  /** demi-période du balancement (s) */
  sway: Range;
  /** amplitude du balancement, en % de la largeur de l'élément */
  sx: Range;
  /** inclinaison au bout du balancement (deg) */
  st: Range;
  /** durée d'une culbute complète (s) */
  tumble: Range;
  /** rotation dans le plan pendant toute la chute (deg, signe tiré) */
  spin: Range;
  /** axe de culbute : 0 = quelconque, 1 = presque vertical (torsion) */
  twist?: number;
  /** part d'éléments en argent (le reste en or) */
  silver: number;
  /** taille imposée par élément : [largeur en %, largeur / hauteur] */
  fixed?: (i: number) => [number, number];
  /**
   * Variation par élément, SANS tirage de plus (faux aléatoire figé par l'indice) : facteurs sur la chute, la
   * culbute, le balancement ; `cls` ajouté à la culbute ; `sync` = la bascule suit le balancement (vol plané).
   */
  mod?: (i: number) => {
    fall?: number;
    tumble?: number;
    sx?: number;
    sway?: number;
    cls?: string;
    sync?: boolean;
  };
};

type Item = {
  idx: number;
  cls: string;
  c: CSSProperties;
  s: CSSProperties;
  p: CSSProperties;
  silver: boolean;
  shape: number;
};

const fmt = (n: number, d = 2) => Number(n.toFixed(d));

function build(o: Spec): Item[] {
  const r = rng(o.seed);
  const pick = ([a, b]: Range) => a + r() * (b - a);
  return Array.from({ length: o.count }, (_, i) => {
    const [w, aspect] = o.fixed ? o.fixed(i) : [pick(o.w), pick(o.aspect)];
    const wRel = w / 100;
    const hRel = wRel / aspect;
    // marge hors champ : la diagonale de l'élément, quelle que soit sa rotation
    const ext = Math.hypot(wRel, hRel) * 1.1;
    const m = o.mod?.(i) ?? {};
    const fall = pick(o.fall) * (m.fall ?? 1);
    let tumble = pick(o.tumble) * (m.tumble ?? 1);
    const theta = o.twist ? Math.PI / 2 + (r() - 0.5) * 0.5 : r() * Math.PI;
    const left = ((i + 0.15 + r() * 0.7) / o.count) * 100 - w / 2;
    return {
      silver: r() < o.silver,
      idx: i,
      cls: m.cls ?? "",
      shape: Math.floor(r() * 3),
      c: {
        left: `${fmt(left)}%`,
        top: `${fmt((-ext / H) * 100)}%`,
        width: `${fmt(w)}%`,
        aspectRatio: `${fmt(aspect, 3)}`,
        "--cy": `${fmt(((H + 2 * ext) / hRel) * 100, 0)}%`,
        "--f0": fmt(0.15 + r() * 0.7),
        "--spin": `${fmt((r() < 0.5 ? -1 : 1) * pick(o.spin), 0)}deg`,
        "--d": `${fmt(fall)}s`,
        // départs étalés (nombre d'or) : la densité reste égale tout le long de la boucle
        "--l": `${fmt(-((i * 0.618034) % 1) * fall)}s`,
      } as CSSProperties,
      ...(() => {
        const sx = pick(o.sx) * (m.sx ?? 1);
        const st = pick(o.st);
        const sd = pick(o.sway) * (m.sway ?? 1);
        const sl = -r() * 3;
        if (m.sync) tumble = sd;
        const tl = m.sync ? sl : -r() * tumble;
        return {
          s: {
            "--sx": `${fmt(sx, 0)}%`,
            "--st": `${fmt(st, 1)}deg`,
            "--sd": `${fmt(sd)}s`,
            "--sl": `${fmt(sl)}s`,
          } as CSSProperties,
          p: {
            "--phi": `${fmt((theta * 180) / Math.PI, 1)}deg`,
            "--ax": fmt(Math.cos(theta), 3),
            "--ay": fmt(Math.sin(theta), 3),
            "--td": `${fmt(tumble)}s`,
            "--tl": `${fmt(tl)}s`,
          } as CSSProperties,
        };
      })(),
    };
  });
}

/** Trois éléments emboîtés : chute (+ rotation lente), balancement, culbute (+ reflet et ombre). */
const layer = (kind: string, items: Item[], inner?: (it: Item) => ReactNode) => {
  const Layer = () => (
    <div className={`tcg-ao tcg-ao-${kind}`} aria-hidden>
      {items.map((it, i) => (
        <div key={i} className="tcg-ao-c" style={it.c}>
          <div className="tcg-ao-s" style={it.s}>
            <div
              className={[
                "tcg-ao-p",
                it.silver ? "tcg-ao-argent" : "",
                `tcg-ao-f${it.shape}`,
                it.cls,
              ]
                .filter(Boolean)
                .join(" ")}
              style={it.p}
            >
              {inner?.(it)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
  return Layer;
};

/**
 * Jetons de casino (remplacent les pièces, choix du 06/12 ; même clé `pieces`) : vrais volumes en 3D (deux faces
 * + tranche en 5 tranches empilées, épaisseur 9 % du diamètre), plaques blanches sur le bord comme sur un vrai
 * jeton, six valeurs. D'après une vraie vidéo (« Poker chips falling on a gaming table », Mixkit 5245, regardée
 * seulement) : épaisseur ≈ 0,1 × diamètre, 6 à 8 plaques, bascule de 1 à 3 tours/s, plastique mat (reflet faible).
 */
const JETONS = [
  { v: "1", b: "#efece4", s: "#2b5fb4", t: "#2b5fb4" },
  { v: "5", b: "#c41e2a", s: "#f6f2e7", t: "#c41e2a" },
  { v: "25", b: "#1d7f3c", s: "#f6f2e7", t: "#1d7f3c" },
  { v: "100", b: "#1c1c1f", s: "#f6f2e7", t: "#1c1c1f" },
  { v: "500", b: "#6a2ea0", s: "#f2c94c", t: "#6a2ea0" },
  { v: "1000", b: "#e39b16", s: "#1c1c1f", t: "#9a6100" },
] as const;
type Jeton = (typeof JETONS)[number];

const JetonFace = ({ j }: { j: Jeton }) => (
  <div className="tcg-ao-jf">
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="50" fill={j.b} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <rect
          key={a}
          x="44"
          y="0"
          width="12"
          height="15"
          fill={j.s}
          transform={`rotate(${a} 50 50)`}
        />
      ))}
      <circle
        cx="50"
        cy="50"
        r="34"
        fill="none"
        stroke={j.s}
        strokeWidth="2.5"
        strokeDasharray="6 4"
      />
      <circle cx="50" cy="50" r="27" fill="#f6f2e7" />
      <circle cx="50" cy="50" r="25" fill="none" stroke={j.b} strokeWidth="1.5" />
      <text
        x="50"
        y="50"
        dy="0.35em"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="800"
        fontSize={j.v.length > 3 ? 16 : j.v.length > 2 ? 20 : 26}
        fill={j.t}
      >
        {j.v}
      </text>
    </svg>
  </div>
);

function Jeton({ it }: { it: Item }) {
  const j = JETONS[it.idx % JETONS.length] ?? JETONS[0];
  return (
    <>
      <div className="tcg-ao-jtr" style={{ "--jb": j.b, "--js": j.s } as CSSProperties} />
      <div className="tcg-ao-recto">
        <JetonFace j={j} />
      </div>
      <div className="tcg-ao-verso">
        <JetonFace j={j} />
      </div>
    </>
  );
}

/**
 * Jetons V2 (3e tour, 06/12 ; la V1 `pieces` reste telle quelle) : mêmes jetons, mais chacun à sa vitesse (chute
 * 1,7 à 4,2 s, culbute 0,3 à 1,5 s/tour, un sur deux dans l'autre sens), balancement et taille variés : faux
 * aléatoire figé, chaque jeton boucle seul hors champ (boucle invisible).
 */
export const PiecesV2 = layer(
  "pieces",
  build({
    seed: 131,
    count: 12,
    w: [6, 10.5],
    aspect: [1, 1],
    fall: [1.7, 4.2],
    sway: [0.6, 2],
    sx: [5, 60],
    st: [2, 14],
    tumble: [0.3, 1.5],
    spin: [0, 180],
    silver: 0,
    mod: (i) => (i % 2 ? { cls: "tcg-ao-inverse" } : {}),
  }),
  (it) => <Jeton it={it} />,
);

/**
 * Billets en euros (choix du 06/12) : toutes les coupures mélangées, vraies images de la BCE (série Europa 5 à
 * 200 €, 1re série 500 €), proportions réelles entre coupures. Règles de reproduction de la BCE (décision
 * BCE/2013/10, art. 2 § 3 f) et § 4, reproductions électroniques) : images BCE marquées SPECIMEN, ≤ 72 ppp à la
 * taille réelle ; recto ET verso (3e tour : le § 3 f) n'impose pas une seule face) ; chute variée (vol plané, culbute
 * vive, culbute lente) —
 * détail : ~/OpenBot/Shared/potopia/effets-argent-or/billets-euro/REGLES.md.
 */
const EUROS = [
  [5, 120, 62],
  [10, 127, 67],
  [20, 133, 72],
  [50, 140, 77],
  [100, 147, 77],
  [200, 153, 77],
  [500, 160, 82],
] as const;

export const Billets = layer(
  "billets",
  build({
    seed: 97,
    count: 11,
    w: [0, 0],
    aspect: [0, 0],
    fixed: (i) => {
      const [, l, h] = EUROS[i % EUROS.length] ?? EUROS[0];
      return [(l / 160) * 19, l / h];
    },
    fall: [4.5, 8],
    sway: [1.1, 2.6],
    sx: [20, 70],
    st: [6, 22],
    tumble: [1.2, 2.8],
    spin: [60, 240],
    silver: 0,
    // un tiers plane en se balançant (bascule liée au balancement), un tiers culbute vite et tombe plus vite
    mod: (i) =>
      i % 3 === 0
        ? { cls: "tcg-ao-oscille", sync: true, sx: 1.7, fall: 1.25 }
        : i % 3 === 1
          ? { tumble: 0.5, fall: 0.85 }
          : {},
  }),
  (it) => {
    const [v] = EUROS[it.idx % EUROS.length] ?? EUROS[0];
    return (
      <>
        <div className="tcg-ao-recto">
          <div className="tcg-ao-bf" style={{ backgroundImage: `url(/tcg/billets/e${v}.webp)` }} />
        </div>
        <div className="tcg-ao-verso">
          <div
            className="tcg-ao-bf"
            style={{ backgroundImage: `url(/tcg/billets/e${v}-verso.webp)` }}
          />
        </div>
      </>
    );
  },
);

/**
 * Paillettes d'or (3e tour, 06/12 : « vraiment en mode paillette d'or ») : 60 écailles fines, ternes quand elles
 * sont de biais, qui s'allument en éclair blanc-doré deux fois par tour (face et revers) puis s'éteignent.
 */
export const Paillettes = layer(
  "paillettes",
  build({
    seed: 103,
    count: 60,
    w: [0.8, 1.5],
    aspect: [1.15, 1.15],
    fall: [8, 13],
    sway: [1.6, 3],
    sx: [60, 180],
    st: [0, 0],
    tumble: [0.7, 1.6],
    spin: [0, 90],
    silver: 0,
  }),
);
