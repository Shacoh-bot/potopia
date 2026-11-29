"use client";

import {
  type ComponentType,
  createContext,
  type CSSProperties,
  Fragment,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { energyLayerUrl } from "./energy-layer";
import { watchFrozenSvg } from "./offscreen-pause";
import type { CardData } from "./cards";
import {
  type EffectSource,
  type EffectTuning,
  effectForceMax,
  effectSourcesFor,
  PLACED_EFFECTS,
} from "../src/card-rules";
import { faction, PremiumArt as BaseArt } from "./premium";
import { ExtraArt as BaseExtraArt, type ExtraStyle } from "./snap-styles";

/**
 * Copie d'intensification (force réglée au-delà de 100 %, voir `EFFECT_FORCE_CAPPED`) : l'effet
 * y est rendu SANS l'illustration redessinée, pour ne repasser que ses calques.
 */
const BoostCopy = createContext(false);

/** Illustration redessinée par un effet ; absente de la copie d'intensification. */
function PremiumArt(props: Parameters<typeof BaseArt>[0]) {
  return useContext(BoostCopy) ? null : <BaseArt {...props} />;
}

/** Illustration au style complet ; absente de la copie d'intensification. */
function ExtraArt(props: Parameters<typeof BaseExtraArt>[0]) {
  return useContext(BoostCopy) ? null : <BaseExtraArt {...props} />;
}

/*
 * Effets visuels des cartes : le rendu (CSS de tcg.css, section « Effets visuels », et JS ici) de
 * chaque effet du catalogue `tcg.visual_effects`, sous la même clé. La base ne garde que la clé et
 * le nom affiché dans la fiche.
 *
 * Ajouter un effet :
 * 1. une migration qui insère sa ligne (`INSERT INTO "tcg"."visual_effects" ("key", "name")`) ;
 * 2. son composant ci-dessous, ajouté à `VISUAL_EFFECTS` sous la même clé, et sa place dans
 *    `effect-places.ts` si ce n'est pas l'illustration ;
 * 3. ses styles dans tcg.css (classes `tcg-vfx-…`), coupés avec `prefers-reduced-motion`.
 *
 * Un effet est un calque rogné qui ne capte jamais le pointeur. En full art, il couvre toute la
 * carte, au-dessus des encadrés et sous le coût et la puissance. En carte normale, sa place
 * dépend de l'effet (`effect-places.ts`, hors de ce module client : `FinalCard` la lit côté
 * serveur) :
 * - `art` (par défaut) : sur l'illustration seule ;
 * - `card` : sur toute la carte, sous le bandeau du titre, la bordure et les encadrés ;
 * - `frame` : sur toute la carte, au-dessus de la bordure mais sous les encadrés (effets de cadre).
 * Un effet `image` redessine l'illustration (or, pop art, aquarelle…) : il se pose juste sur elle,
 * sous tout le reste, dans les deux mises en page, et sous les autres effets de l'illustration.
 * Sur les planches (cartes figées), l'effet tourne un instant puis se met en pause là où il en est
 * (image fixe au repos, `StillCard` et tcg.css) ; il reprend au survol. Les effets JS reçoivent
 * `still` à faux : retiré, l'effet restait dans une pose artificielle (pétales alignés). Les
 * particules fines n'y gardent qu'un grain sur trois (tcg.css, étape 8).
 *
 * Plusieurs effets reprennent tels quels les styles des anciennes propositions de design
 * (éclat, liserés, prisme, halo, néon, aurore : classes `tcg-…` de
 * tcg.css) et les styles d'illustration « Snap » (`ExtraArt` de snap-styles.tsx).
 */

type EffectProps = {
  /** Carte figée (planches) : pas d'animation, l'effet doit tenir en image fixe. */
  still: boolean;
  /** La carte affichée (illustration et son cadrage), pour les effets qui la redessinent. */
  card: CardData;
  /** Mise en page : les effets qui redessinent l'illustration s'y règlent. */
  full: boolean;
  /**
   * Variante « par paliers » du banc d'essai (refonte, étape 7) : les filtres SVG animés (mirage,
   * énergie) ne changent que 2 fois par seconde (`calcMode="discrete"`) au lieu de chaque image.
   */
  paced?: boolean;
  /** Effets placés (`PLACED_EFFECTS`) : sources réglées sur la carte ; absentes : par défaut. */
  sources?: EffectSource[] | null;
};

/**
 * Variables CSS d'une source d'effet placé : origine (`--sx`, `--sy`, en % de la fenêtre),
 * taille (`--ss`), direction (`--sa`) et décalage de ses animations (`--sd`, en s : les sources
 * d'une même carte ne sont pas en phase).
 */
function sourceStyle(s: EffectSource, delay: number): CSSProperties {
  return {
    "--sx": `${s.x}%`,
    "--sy": `${s.y}%`,
    "--ss": s.size ?? 1,
    "--sa": `${s.angle ?? 0}deg`,
    "--sd": `${delay}s`,
  } as CSSProperties;
}

/** Sources par défaut d'un effet placé (le rendu sans réglage). */
const defaultSources = (key: string): readonly EffectSource[] =>
  PLACED_EFFECTS[key]?.defaults ?? [];

/** Boucle `values` d'une animation SVG (étapes séparées par « ; ») tirée en `n` paliers égaux. */
export function pacedValues(values: string, n: number): string {
  const keys = values.split(";").map((v) => v.trim().split(/\s+/).map(Number));
  const at = (t: number) => {
    const x = t * (keys.length - 1);
    const i = Math.min(Math.floor(x), keys.length - 2);
    const a = keys[i] ?? [];
    const b = keys[i + 1] ?? a;
    return a.map((v, j) => Math.round((v + ((b[j] ?? v) - v) * (x - i)) * 10000) / 10000).join(" ");
  };
  return Array.from({ length: n }, (_, k) => at(k / n)).join(";");
}

type EffectDef = {
  render: ComponentType<EffectProps>;
};

/**
 * Reflet holographique : des bandes arc-en-ciel qui glissent avec le pointeur quand on incline la
 * carte (CSS seul, d'après les variables posées par `Tilt`) ; invisible sans pointeur sur la carte.
 */
function Holo() {
  return (
    <div className="tcg-vfx-holo">
      <div className="tcg-vfx-holo-lens" />
    </div>
  );
}

/* ── Éclair ── */

/** Tirage pseudo-aléatoire : déterministe avec une graine, pour un rendu serveur identique. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

type Point = [number, number];

/**
 * Zigzag d'éclair de `a` à `b` par déplacement du point milieu : chaque segment est coupé en deux
 * et son milieu poussé de côté, de moins en moins à chaque niveau.
 */
function zigzag(rnd: () => number, a: Point, b: Point, spread: number, depth: number): Point[] {
  if (depth === 0) return [a, b];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy) || 1;
  const off = (rnd() - 0.5) * spread;
  const mid: Point = [(a[0] + b[0]) / 2 - (dy / len) * off, (a[1] + b[1]) / 2 + (dx / len) * off];
  return [
    ...zigzag(rnd, a, mid, spread / 2, depth - 1),
    ...zigzag(rnd, mid, b, spread / 2, depth - 1).slice(1),
  ];
}

const pathOf = (pts: Point[]) =>
  pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");

/** Taille de la carte, repère de l'éclair. */
const CW = 300;
const CH = 420;

/** Un éclair tiré : ses tracés (le tronc d'abord), son point de départ et son point d'impact. */
type Strike = { paths: string[]; start: Point; end: Point };

/**
 * Un éclair : il part d'un bord de la carte (haut, gauche ou droite), la traverse en zigzag vers
 * l'intérieur ou le bord opposé ; deux ou trois ramifications plus fines partent du tronc.
 */
function strike(rnd: () => number): Strike {
  const side = rnd();
  const start: Point =
    side < 0.5
      ? [30 + rnd() * 240, 0]
      : side < 0.75
        ? [0, 20 + rnd() * 200]
        : [CW, 20 + rnd() * 200];
  const end: Point =
    side < 0.5
      ? [start[0] + (rnd() - 0.5) * 200, 220 + rnd() * 200]
      : [side < 0.75 ? 140 + rnd() * 160 : rnd() * 160, start[1] + 80 + rnd() * 200];
  const trunk = zigzag(rnd, start, end, 110, 6);
  const branches = Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => {
    const from = trunk[4 + Math.floor(rnd() * (trunk.length - 12))] ?? start;
    const to: Point = [from[0] + (rnd() - 0.5) * 150, from[1] + 30 + rnd() * 80];
    return pathOf(zigzag(rnd, from, to, 45, 4));
  });
  return { paths: [pathOf(trunk), ...branches], start, end };
}

/** Éclair au repos (caché ; montré fixe au survol avec le mouvement réduit) : toujours le même. */
const REST_BOLT = strike(seeded(11));

/**
 * Éclair : sur une carte vivante (la fiche, ou la carte survolée d'une planche), un éclair part
 * d'un bord et frappe la carte tout de suite, puis par intermittence (toutes les 1 à 3,5 s),
 * scintille et l'illumine d'un flash ; chaque coup est tiré au hasard en JS. Sur une planche, une
 * carte figée (non survolée) n'en a aucun. Mouvement réduit : un éclair fixe.
 */
function Lightning({ still }: EffectProps) {
  const [bolt, setBolt] = useState<({ id: number } & Strike) | null>(null);
  // Ids des filtres SVG, uniques par carte (sans les « : » de useId).
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");

  useEffect(() => {
    if (still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    let timer: ReturnType<typeof setTimeout>;
    const fire = () => {
      setBolt({ id: ++id, ...strike(Math.random) });
      timer = setTimeout(fire, 1000 + Math.random() * 2500);
    };
    // Carte vivante : premier coup presque tout de suite, puis par intermittence.
    timer = setTimeout(fire, 120);
    return () => clearTimeout(timer);
  }, [still]);

  // Figée à nouveau (fin du survol d'une carte de planche) : plus d'éclair.
  const shown = still ? null : bolt;
  const { paths, start, end } = shown ?? REST_BOLT;
  const bloom = `tcg-bolt-bloom-${uid}`;
  const glow = `tcg-bolt-glow-${uid}`;
  const flash = {
    "--fx": `${(start[0] / CW) * 100}%`,
    "--fy": `${(start[1] / CH) * 100}%`,
  } as CSSProperties;
  return (
    <>
      {shown && <div key={`flash-${shown.id}`} className="tcg-vfx-flash" style={flash} />}
      <svg
        // Une nouvelle clé à chaque coup relance l'animation.
        key={shown?.id ?? "rest"}
        // Avant le premier coup : caché (montré fixe au survol avec le mouvement réduit, tcg.css).
        className={shown ? "tcg-vfx-bolt" : "tcg-vfx-bolt tcg-vfx-bolt-rest"}
        viewBox={`0 0 ${CW} ${CH}`}
      >
        <defs>
          {/* Bloom : grand flou autour du tronc ; lueur : flou serré autour du cœur. */}
          <filter id={bloom} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <filter id={glow} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2" />
          </filter>
          <radialGradient id={`${bloom}-impact`}>
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#a5f3fc" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Halo large (violet puis cyan), sous tout le reste. */}
        <g filter={`url(#${bloom})`} className="tcg-vfx-bolt-bloom">
          {paths.map((d, i) => (
            <path key={i} d={d} stroke="#8b5cf6" strokeWidth={i ? 12 : 24} />
          ))}
          {paths.map((d, i) => (
            <path key={`c${i}`} d={d} stroke="#67e8f9" strokeWidth={i ? 5 : 10} />
          ))}
        </g>
        {/* Point d'impact et départ qui brillent. */}
        <circle
          cx={end[0]}
          cy={end[1]}
          r={30}
          fill={`url(#${bloom}-impact)`}
          filter={`url(#${glow})`}
        />
        <circle cx={start[0]} cy={start[1]} r={18} fill={`url(#${bloom}-impact)`} opacity={0.7} />
        {/* Lueur cyan serrée, puis le cœur blanc net. */}
        <g filter={`url(#${glow})`}>
          {paths.map((d, i) => (
            <path key={i} d={d} className="tcg-vfx-bolt-glow" strokeWidth={i ? 3.5 : 6} />
          ))}
        </g>
        {paths.map((d, i) => (
          <path key={i} d={d} className="tcg-vfx-bolt-core" strokeWidth={i ? 1.1 : 2.2} />
        ))}
      </svg>
    </>
  );
}

/* ── Effets repris des propositions de design (styles de tcg.css) ── */

/** Éclat de lumière : un reflet balaie la carte de temps en temps. */
const Shine = () => <div className="tcg-shine" />;
/** Liseré lumineux : un trait de lumière cyan fait le tour du cadre. */
const Orbit = () => <div className="tcg-orbit" style={{ "--orbit": "#67e8f9" } as CSSProperties} />;
/** Cadre prismatique : un arc-en-ciel tourne lentement dans la bordure. */
const Prism = () => <div className="tcg-prism" style={{ "--prism-w": "7px" } as CSSProperties} />;
/** Liseré d'énergie : un courant cyan et magenta court sans fin autour de la carte. */
const Flow = () => (
  <div
    className="tcg-flow"
    style={{ "--flow": "#67e8f9, #ffffff, #ff2d7a, #a855f7, #67e8f9" } as CSSProperties}
  />
);
/** Halo qui respire : une lueur cyan intérieure, le long du cadre, qui s'allume et s'éteint. */
const Breathe = () => (
  <div
    className="tcg-breathe"
    style={{
      position: "absolute",
      inset: 7,
      borderRadius: 15,
      boxShadow: "inset 0 0 26px rgb(103 232 249 / 0.6)",
    }}
  />
);

/** Néon qui grésille : un tube magenta le long du cadre, qui clignote par moments. */
const Neon = () => (
  <div
    className="tcg-flicker"
    style={{
      position: "absolute",
      inset: 8,
      borderRadius: 14,
      boxShadow:
        "inset 0 0 0 1.5px #ffd1e6, inset 0 0 10px #ff2d7a, 0 0 0 1px #ff2d7a, 0 0 12px #ff2d7a",
    }}
  />
);

/** Aurore cosmique : aurore violette et cyan qui ondule, étoiles qui dérivent (dans la carte). */
const Aurora = () => (
  <>
    <div className="tcg-aurora" style={{ position: "absolute", inset: 0, opacity: 0.7 }} />
    <div className="tcg-stars" style={{ position: "absolute", inset: 0 }} />
  </>
);

/**
 * Lenticulaire : quand la carte penche à droite, l'illustration bascule sur une seconde version
 * (ici l'illustration aux couleurs inversées, faute de seconde image), avec les fines lignes du
 * plastique lenticulaire. Sans pointeur, elle bascule toute seule.
 */
function Lenticular({ card, still }: EffectProps) {
  return (
    <>
      <div
        className={still ? "tcg-lenti" : "tcg-lenti tcg-lenti-auto"}
        style={{ position: "absolute", inset: 0, filter: "hue-rotate(180deg) saturate(1.4)" }}
      >
        <PremiumArt card={card} />
      </div>
      <div className="tcg-lenti-lines" />
    </>
  );
}

/** Fondu en ellipse : `#000` jusqu'à `solid` %, transparent à `fade` %. */
const ellipse = (w: number, h: number, y: number, solid: number, fade: number) => {
  const m = `radial-gradient(ellipse ${w}% ${h}% at 50% ${y}%, #000 ${solid}%, transparent ${fade}%)`;
  return { WebkitMaskImage: m, maskImage: m } as CSSProperties;
};

/**
 * Aquarelle (style Snap repris et resserré) : l'illustration peinte sur papier, fondue sur les
 * bords. Marges et fondu plus petits que dans la proposition, pensée pour une carte entière ;
 * en carte normale, l'image remplit presque toute la fenêtre.
 */
function Watercolor({ card, full }: EffectProps) {
  const f = faction(card.tag);
  return (
    <div style={{ ...fillAbs, background: "#f6f0e4" }}>
      <div className="tcg-grain" style={{ opacity: 0.45 }} />
      <div
        style={{
          position: "absolute",
          inset: full ? "10px 8px 34px" : "3px 4px",
          filter: "url(#tcg-watercolor) saturate(1.25) contrast(0.92) brightness(1.06)",
          ...(full ? ellipse(80, 78, 46, 70, 92) : ellipse(86, 84, 50, 74, 98)),
        }}
      >
        <PremiumArt card={card} />
      </div>
      <div
        aria-hidden
        style={{
          ...fillAbs,
          background: `radial-gradient(ellipse at 30% 25%, ${f.light}55, transparent 50%), radial-gradient(ellipse at 75% 70%, ${f.base}33, transparent 55%)`,
          mixBlendMode: "multiply",
        }}
      />
    </div>
  );
}

/** Ciel étoilé du style cosmique. */
const STAR_SKY =
  "radial-gradient(1px 1px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 72% 12%, #fff, transparent), radial-gradient(1.5px 1.5px at 40% 76%, #fff, transparent), radial-gradient(1px 1px at 88% 64%, #fff, transparent), radial-gradient(1px 1px at 22% 58%, #cfe, transparent), radial-gradient(1.5px 1.5px at 62% 40%, #fff, transparent), radial-gradient(1px 1px at 8% 88%, #fff, transparent), radial-gradient(1px 1px at 92% 90%, #fde, transparent), radial-gradient(1px 1px at 50% 8%, #fff, transparent), radial-gradient(1px 1px at 30% 30%, #fff, transparent)";

/**
 * Ciel cosmique (style Snap repris et resserré) : l'illustration fondue dans un ciel étoilé.
 * Le ciel ne fait plus qu'une bordure : l'image en garde la plus grande part.
 */
function Cosmic({ card, full }: EffectProps) {
  return (
    <div
      style={{
        ...fillAbs,
        background: `${STAR_SKY}, radial-gradient(ellipse at 20% 15%, #5b2a9e 0%, transparent 50%), radial-gradient(ellipse at 85% 80%, #0e6f7a 0%, transparent 55%), #070516`,
      }}
    >
      <div
        style={{
          ...fillAbs,
          ...(full ? ellipse(78, 66, 44, 62, 94) : ellipse(84, 82, 50, 66, 100)),
        }}
      >
        <PremiumArt card={card} />
      </div>
      <div
        aria-hidden
        style={{
          ...fillAbs,
          background:
            "radial-gradient(ellipse at 50% 45%, transparent 55%, rgb(140 80 255 / 0.3) 85%)",
          mixBlendMode: "screen",
        }}
      />
    </div>
  );
}

const fillAbs: CSSProperties = { position: "absolute", inset: 0 };

/** Un style d'illustration des propositions « Snap » : l'illustration redessinée. */
const snapStyle = (style: ExtraStyle) =>
  function SnapStyle({ card }: EffectProps) {
    return <ExtraArt card={card} style={style} />;
  };

/* ── Effets d'ambiance ── */

/** Mouvement réduit demandé par le système (lu après le premier rendu, faux côté serveur). */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  return reduced;
}

/**
 * Parallaxe : l'illustration, un peu agrandie, glisse à l'opposé du pointeur et une poussière de
 * lumière au premier plan glisse avec lui, d'où une impression de profondeur (CSS seul).
 */
function Parallax({ card }: EffectProps) {
  return (
    <div style={{ ...fillAbs, overflow: "hidden" }}>
      <div className="tcg-vfx-plx-back">
        <PremiumArt card={card} />
      </div>
      <div className="tcg-vfx-plx-front" />
    </div>
  );
}

/** Reflets du vitrail : petits éclats posés au hasard (graine fixe), chacun à son rythme. */
const GLINTS = (() => {
  const rnd = seeded(83);
  return Array.from({ length: 9 }, () => ({
    left: `${8 + rnd() * 84}%`,
    top: `${8 + rnd() * 80}%`,
    size: 10 + rnd() * 12,
    delay: `${(-rnd() * 7).toFixed(2)}s`,
    duration: `${(5 + rnd() * 4).toFixed(2)}s`,
  }));
})();

/**
 * Vitrail : la lumière traverse le verre. Un soleil, derrière la carte, éclaire les morceaux de
 * verre autour de lui (copie de l'illustration plus claire et plus saturée, rognée en rond : les
 * plombs, noirs, le restent) ; au repos, il dérive lentement, et il suit le pointeur au survol.
 * Un rayonnement (copie floutée en `screen`) fait briller les couleurs du verre, et de petits
 * éclats s'allument tour à tour sur les morceaux (CSS seul, classes `tcg-vfx-vitrail-…`).
 */
function StainedGlass({ card }: EffectProps) {
  return (
    <div style={{ ...fillAbs, overflow: "hidden" }}>
      <PremiumArt card={card} />
      <div className="tcg-vfx-vitrail-bloom">
        <PremiumArt card={card} />
      </div>
      <div className="tcg-vfx-vitrail-lit">
        <div className="tcg-vfx-vitrail-art">
          <PremiumArt card={card} />
        </div>
      </div>
      {GLINTS.map((g, i) => (
        <span
          key={i}
          className="tcg-vfx-vitrail-glint"
          style={{
            left: g.left,
            top: g.top,
            width: g.size,
            height: g.size,
            animationDelay: g.delay,
            animationDuration: g.duration,
          }}
        />
      ))}
    </div>
  );
}

/** Écart des couleurs, amplifié (`k`) : un canal moins un autre, la partie positive seule. */
const ENERGY_K = 1.2;
const diff = (sign: 1 | -1) => {
  const k = ENERGY_K * sign;
  // R' = k(R − G), G' = k(G − B), B' = k(B − R) ; opacité 1.
  return `${k} ${-k} 0 0 0  0 ${k} ${-k} 0 0  ${-k} 0 ${k} 0 0  0 0 0 0 1`;
};

/** Couche masquée de l'énergie (image calculée une fois), ou `null` tant qu'elle manque. */
function useEnergyLayer(src: string | null): string | null {
  const [layer, setLayer] = useState<{ src: string; url: string } | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true;
    void energyLayerUrl(src).then((url) => {
      if (live && url) setLayer({ src, url });
    });
    return () => {
      live = false;
    };
  }, [src]);
  return layer && layer.src === src ? layer.url : null;
}

/**
 * Énergie vivante : seules les zones vives et saturées de l'illustration (volutes d'énergie,
 * magie, flammes colorées) pulsent et changent lentement de teinte ; le reste (personnages, décor,
 * nuages blancs) ne bouge pas. Filtre SVG FIXE : la saturation est estimée par les écarts entre
 * canaux (les deux signes, additionnés), multipliée par la luminosité (au-dessus d'un seuil : les
 * vêtements sombres restent hors du masque) ; seule la partie de l'image dans ce masque est
 * gardée, avec un rayonnement flou en `screen`.
 *
 * La teinte ne tourne plus dans le filtre (avant : `<animate>` SVG, toute la chaîne recalculée
 * sur l'illustration à chaque image, ~3 i/s dans Firefox logiciel) : la couche masquée ne change
 * jamais, elle est calculée une fois par illustration en image (energy-layer.ts, même calcul ;
 * le filtre SVG, fixe, ne sert qu'en attendant ou si le calcul est impossible), et seule sa
 * teinte tourne en CSS (`hue-rotate` sur un calque à part, même courbe 0 ; 70 ; 0 ; -70 ; 0 en
 * 9 s, rayonnement compris), ce que la carte graphique fait à peu de frais. Même résultat : la
 * rotation de teinte est un calcul par pixel qui commute avec le masque (opacité) et avec le
 * flou. Carte figée ou mouvement réduit : teinte fixe.
 */
function LivingEnergy({ card, still, paced }: EffectProps) {
  const reduced = useReducedMotion();
  const moving = !still && !reduced;
  const hue = moving
    ? `tcg-vfx-energie-hue${paced ? " tcg-vfx-energie-hue--paliers" : ""}`
    : undefined;
  const layer = useEnergyLayer(card.imageUrl);
  const masked = layer ? (
    <div style={fillAbs}>
      <PremiumArt card={{ ...card, imageUrl: layer, imageUrlLarge: null }} />
    </div>
  ) : (
    <div style={{ ...fillAbs, filter: "url(#tcg-vfx-energie)" }}>
      <PremiumArt card={card} />
    </div>
  );
  return (
    <div style={{ ...fillAbs, overflow: "hidden" }}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        <filter id="tcg-vfx-energie" colorInterpolationFilters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix" values={diff(1)} result="d1" />
          <feColorMatrix in="SourceGraphic" type="matrix" values={diff(-1)} result="d2" />
          <feComposite in="d1" in2="d2" operator="arithmetic" k2="1" k3="1" result="spread" />
          {/* Opacité = saturation estimée, moins un seuil. */}
          <feColorMatrix
            in="spread"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.6 0.6 0.6 0 -0.3"
            result="sat"
          />
          {/* Opacité = luminosité au-dessus de 40 %, amplifiée. */}
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.9 1.77 0.33 0 -1.2"
            result="lum"
          />
          <feComposite in="sat" in2="lum" operator="arithmetic" k1="1" result="mask" />
          <feComposite in="SourceGraphic" in2="mask" operator="in" />
        </filter>
      </svg>
      <PremiumArt card={card} />
      <div className="tcg-vfx-energie">
        <div className={hue} style={fillAbs}>
          {masked}
        </div>
      </div>
      <div className="tcg-vfx-energie tcg-vfx-energie-bloom">
        <div className={hue} style={fillAbs}>
          {masked}
        </div>
      </div>
    </div>
  );
}

/** Lampe torche : la carte est dans le noir, un rond de lumière suit le pointeur. */
const Flashlight = () => <div className="tcg-vfx-lamp" />;

/** Métal brossé : fines stries et reflet net qui suit l'inclinaison de la carte. */
const BrushedMetal = () => (
  <>
    <div className="tcg-vfx-metal" />
    <div className="tcg-vfx-metal-shine" />
  </>
);

const RAIN_CHARS = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789";
/** Colonnes de la pluie de données : position, vitesse, décalage et texte, tirés une fois pour toutes. */
const RAIN = (() => {
  const rnd = seeded(23);
  return Array.from({ length: 15 }, (_, i) => ({
    left: 2 + i * 6.6 + rnd() * 3,
    top: -40 + rnd() * 260,
    duration: 4 + rnd() * 5,
    delay: -rnd() * 9,
    text: Array.from(
      { length: 12 + Math.floor(rnd() * 8) },
      () => RAIN_CHARS[Math.floor(rnd() * RAIN_CHARS.length)],
    ).join(""),
  }));
})();

/** Pluie de données : colonnes de caractères cyan qui tombent, la tête plus claire. */
const DataRain = () => (
  <>
    {RAIN.map((c, i) => (
      <div
        key={i}
        className="tcg-vfx-rain"
        style={{
          left: `${c.left}%`,
          top: c.top,
          animationDuration: `${c.duration}s`,
          animationDelay: `${c.delay}s`,
        }}
      >
        {c.text}
      </div>
    ))}
  </>
);

const MOTE_COLORS = ["#67e8f9", "#ff2d7a", "#ffffff", "#a855f7"];
/** Particules : position, taille, couleur, dérive et rythme, tirés une fois pour toutes. */
const MOTES = (() => {
  const rnd = seeded(37);
  return Array.from({ length: 22 }, () => ({
    left: 4 + rnd() * 92,
    top: 30 + rnd() * 68,
    size: 2 + rnd() * 2.5,
    color: MOTE_COLORS[Math.floor(rnd() * MOTE_COLORS.length)],
    dx: (rnd() - 0.5) * 40,
    duration: 5 + rnd() * 6,
    delay: -rnd() * 11,
  }));
})();

/** Particules flottantes : des lucioles cyan, magenta et blanches montent lentement. */
const Motes = () => (
  <>
    {MOTES.map((m, i) => (
      <div
        key={i}
        className="tcg-vfx-mote"
        style={
          {
            left: `${m.left}%`,
            top: `${m.top}%`,
            width: m.size,
            height: m.size,
            background: m.color,
            boxShadow: `0 0 6px 1px ${m.color}`,
            "--dx": `${m.dx}px`,
            animationDuration: `${m.duration}s`,
            animationDelay: `${m.delay}s`,
          } as CSSProperties
        }
      />
    ))}
  </>
);

/**
 * Distorsion de chaleur : l'illustration ondule comme un mirage (filtre SVG de turbulence dont la
 * fréquence varie en boucle). Carte figée ou mouvement réduit : ondulation fixe, plus légère.
 */
function HeatHaze({ card, still, paced }: EffectProps) {
  const reduced = useReducedMotion();
  const moving = !still && !reduced;
  // Un id par variante : deux définitions identiques sous le même id ne gênent pas.
  const id = moving ? "tcg-vfx-mirage" : "tcg-vfx-mirage-still";
  return (
    <div style={fillAbs}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.06" numOctaves="2" seed="4">
            {moving && (
              <animate
                attributeName="baseFrequency"
                dur="6s"
                values={
                  paced
                    ? pacedValues("0.012 0.06;0.016 0.09;0.012 0.06", 12)
                    : "0.012 0.06;0.016 0.09;0.012 0.06"
                }
                {...(paced ? { calcMode: "discrete" } : null)}
                repeatCount="indefinite"
              />
            )}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale={moving ? 9 : 5} />
        </filter>
      </svg>
      <div style={{ ...fillAbs, transform: "scale(1.04)", filter: `url(#${id})` }}>
        <PremiumArt card={card} />
      </div>
      <div className="tcg-vfx-haze" />
    </div>
  );
}

/** Cristaux de givre d'un coin : branches qui partent du coin vers l'intérieur, avec des aiguilles. */
const FROST = (() => {
  const rnd = seeded(53);
  const corners: { at: Point; dir: Point }[] = [
    { at: [0, 0], dir: [1, 1] },
    { at: [CW, 0], dir: [-1, 1] },
    { at: [0, CH], dir: [1, -1] },
    { at: [CW, CH], dir: [-1, -1] },
  ];
  return corners.map(({ at, dir }) => {
    const paths: string[] = [];
    for (let k = 0; k < 6; k++) {
      const angle = (0.08 + (k / 5) * 0.84 + (rnd() - 0.5) * 0.1) * (Math.PI / 2);
      const len = 35 + rnd() * 55;
      const [ux, uy] = [Math.cos(angle) * dir[0], Math.sin(angle) * dir[1]];
      const end: Point = [at[0] + ux * len, at[1] + uy * len];
      paths.push(pathOf([at, end]));
      // Aiguilles à 60° de part et d'autre, de plus en plus courtes vers le bout.
      for (let t = 0.3; t < 0.95; t += 0.18) {
        const p: Point = [at[0] + ux * len * t, at[1] + uy * len * t];
        const n = (1 - t) * 18 + rnd() * 5;
        for (const s of [-1, 1]) {
          const a = Math.atan2(uy, ux) + (s * Math.PI) / 3;
          paths.push(pathOf([p, [p[0] + Math.cos(a) * n, p[1] + Math.sin(a) * n]]));
        }
      }
    }
    return { origin: `${at[0]}px ${at[1]}px`, d: paths.join(" ") };
  });
})();

/** Givre : des cristaux poussent depuis les quatre coins puis reculent, en boucle. */
const Frost = () => (
  <>
    <div className="tcg-vfx-frost-fog" />
    <svg className="tcg-vfx-frost" viewBox={`0 0 ${CW} ${CH}`}>
      {FROST.map((c, i) => (
        <path
          key={i}
          d={c.d}
          className="tcg-vfx-frost-c"
          style={{ transformOrigin: c.origin, animationDelay: `${-i * 1.7}s` }}
        />
      ))}
    </svg>
  </>
);

/** Brume : deux voiles qui dérivent lentement en sens contraire, dans le bas de la carte. */
const Mist = () => (
  <>
    <div className="tcg-vfx-mist" />
    <div className="tcg-vfx-mist tcg-vfx-mist-2" />
  </>
);

/* ── Fumée ── */

/**
 * Bouffées de fumée tirées une fois pour toutes (graine fixe : rendu serveur identique). Délais
 * négatifs : à l'affichage, elles sont déjà en train de monter, à des hauteurs différentes.
 */
const PUFFS = (() => {
  const rnd = seeded(23);
  return Array.from({ length: 9 }, (_, i) => ({
    left: 6 + rnd() * 88,
    size: 70 + rnd() * 70,
    dx: (rnd() - 0.5) * 90,
    duration: 6 + rnd() * 3,
    delay: -(i / 9) * 8 - rnd(),
  }));
})();

/**
 * Panache d'une fumée placée : 6 bouffées (graine fixe), un peu plus petites et montant moins haut
 * que celles du fond ; `x`, `size`, `dx` en px, multipliés par la taille de la source (`--ss`).
 */
const PLUME = (() => {
  const rnd = seeded(41);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return Array.from({ length: 6 }, (_, i) => ({
    x: r1((rnd() - 0.5) * 30),
    size: r1(60 + rnd() * 40),
    dx: r1((rnd() - 0.5) * 60),
    duration: r1(5 + rnd() * 2),
    delay: r1(-(i / 6) * 6 - rnd() * 0.5),
  }));
})();

/**
 * Fumée d'une couleur (« r g b ») : un fond de fumée au pied de la carte, et des bouffées floues
 * qui montent, grossissent, dérivent sur le côté et s'estompent. Placée (fiche admin, sources
 * réglées) : un petit panache par source, sa base à l'origine, à sa taille ; sans réglage, le rendu
 * d'origine à l'identique. Figée ou mouvement réduit : les bouffées restent posées à mi-hauteur.
 */
const smoke = (rgb: string) => {
  const Smoke = ({ sources }: EffectProps) => (
    <div className="tcg-vfx-smoke" style={{ "--smoke": rgb } as CSSProperties}>
      {sources ? (
        sources.map((src, i) => (
          <div key={i} className="tcg-vfx-smoke-src" style={sourceStyle(src, -i * 1.9)}>
            <div className="tcg-vfx-smoke-base" />
            {PLUME.map((p, j) => (
              <div
                key={j}
                className="tcg-vfx-plume-puff"
                style={
                  {
                    left: `calc(${p.x}px * var(--ss))`,
                    "--s": `calc(${p.size}px * var(--ss))`,
                    "--dx": `calc(${p.dx}px * var(--ss))`,
                    "--dx-mid": `calc(${p.dx / 2}px * var(--ss))`,
                    animationDuration: `${p.duration}s`,
                    animationDelay: `calc(${p.delay}s + var(--sd))`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        ))
      ) : (
        <>
          <div className="tcg-vfx-smoke-base" />
          {PUFFS.map((p, i) => (
            <div
              key={i}
              className="tcg-vfx-puff"
              style={
                {
                  left: `${p.left}%`,
                  "--s": `${p.size}px`,
                  "--dx": `${p.dx}px`,
                  "--dx-mid": `${p.dx / 2}px`,
                  animationDuration: `${p.duration}s`,
                  animationDelay: `${p.delay}s`,
                } as CSSProperties
              }
            />
          ))}
        </>
      )}
    </div>
  );
  return Smoke;
};

/* ── Ambiances : braises, caustiques, rayons, chutes, ombres ── */

/** Braises : position, taille, dérive et rythme, tirés une fois pour toutes. */
const EMBERS = (() => {
  const rnd = seeded(41);
  return Array.from({ length: 18 }, () => ({
    left: 4 + rnd() * 92,
    size: 2 + rnd() * 3,
    dx: (rnd() - 0.5) * 70,
    duration: 3.5 + rnd() * 3,
    delay: -rnd() * 6.5,
    hot: rnd() < 0.4,
  }));
})();

/** Braises : des étincelles orange montent en scintillant, lueur chaude au pied de la carte. */
const Embers = () => (
  <>
    <div className="tcg-vfx-ember-glow" />
    {EMBERS.map((e, i) => (
      <div
        key={i}
        className="tcg-vfx-ember"
        style={
          {
            left: `${e.left}%`,
            width: e.size,
            height: e.size,
            background: e.hot ? "#fff3b0" : "#ff8a2b",
            boxShadow: `0 0 ${e.size * 2}px ${e.hot ? "#ffd166" : "#ff5e00"}`,
            "--dx": `${e.dx}px`,
            animationDuration: `${e.duration}s`,
            animationDelay: `${e.delay}s`,
          } as CSSProperties
        }
      />
    ))}
  </>
);

/** Bulles des caustiques : tirées une fois pour toutes. */
const BUBBLES = (() => {
  const rnd = seeded(53);
  return Array.from({ length: 7 }, () => ({
    left: 6 + rnd() * 88,
    size: 3 + rnd() * 5,
    duration: 4 + rnd() * 4,
    delay: -rnd() * 8,
  }));
})();

/**
 * Caustiques : les reflets de lumière d'un fond de piscine, deux réseaux d'anneaux clairs qui
 * glissent en sens contraire et se croisent, sur l'illustration ; quelques bulles montent.
 */
const Caustics = () => (
  <div style={{ ...fillAbs, overflow: "hidden" }}>
    <div className="tcg-vfx-caustic" />
    <div className="tcg-vfx-caustic tcg-vfx-caustic-2" />
    {BUBBLES.map((b, i) => (
      <div
        key={i}
        className="tcg-vfx-bubble"
        style={{
          left: `${b.left}%`,
          width: b.size,
          height: b.size,
          animationDuration: `${b.duration}s`,
          animationDelay: `${b.delay}s`,
        }}
      />
    ))}
  </div>
);

/** Rayons de lumière : de grands rayons doux tombent d'un coin et oscillent lentement. */
const GodRays = () => (
  <div style={{ ...fillAbs, overflow: "hidden" }}>
    <div className="tcg-vfx-rays" />
    <div className="tcg-vfx-rays tcg-vfx-rays-2" />
  </div>
);

/** Chute (pétales, feuilles) : position, taille, dérive, rotation et rythme, tirés une fois. */
const fallers = (seed: number, count: number) => {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => ({
    left: rnd() * 100,
    scale: 0.6 + rnd() * 0.7,
    dx: (rnd() - 0.3) * 120,
    spin: (rnd() < 0.5 ? -1 : 1) * (240 + rnd() * 360),
    duration: 6 + rnd() * 5,
    delay: -rnd() * 11,
    tint: rnd(),
  }));
};
const PETALS = fallers(61, 14);
const LEAVES = fallers(67, 11);
const LEAF_COLORS = ["#e2702a", "#c2410c", "#d99a1e", "#8a3b12"];

/** Pétales ou feuilles qui tombent en tournoyant (dans la carte). */
const falling = (kind: "petal" | "leaf") => {
  const items = kind === "petal" ? PETALS : LEAVES;
  const Falling = () => (
    <div style={{ ...fillAbs, overflow: "hidden" }}>
      {items.map((f, i) => (
        <div
          key={i}
          className={`tcg-vfx-fall tcg-vfx-${kind}`}
          style={
            {
              left: `${f.left}%`,
              "--k": f.scale,
              "--dx": `${f.dx}px`,
              "--spin": `${f.spin}deg`,
              background:
                kind === "petal"
                  ? `linear-gradient(135deg, #ffe4ef, ${f.tint < 0.5 ? "#f9a8d4" : "#fbcfe8"})`
                  : LEAF_COLORS[Math.floor(f.tint * LEAF_COLORS.length)],
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
  return Falling;
};

/**
 * Ombres possédées : des volutes noires rampent depuis les bords et refluent, en boucle ; sous le
 * pointeur, elles s'écartent de lui.
 */
const Shadows = () => (
  <div className="tcg-vfx-shadows">
    <div className="tcg-vfx-shade" />
    <div className="tcg-vfx-shade tcg-vfx-shade-2" />
  </div>
);

/* ── Vent ── */

/** Passages d'un coup de vent : à chacun, il repart d'ailleurs. */
export const WIND_HOPS = 4;
/** Rayon du cercle de référence des traînées, avant passage sur leur courbe guide. */
const WIND_R = 100;

/**
 * Une traînée de lumière, comme celles peintes dans le fond de la carte : un arc de cercle de rayon
 * `radius` autour de l'origine, tête à l'angle 0 et queue sur `sweep` degrés derrière elle (angles
 * négatifs : elle avance dans le sens des aiguilles d'une montre à l'écran). Forme pleine et
 * effilée : demi-largeur `width` à la tête (arrondie), qui fond jusqu'à 0 au bout de la queue ; le
 * rayon dérive un peu le long de la queue (`drift`, en unités). Rend un chemin SVG fermé.
 */
export function windStreak(sweep: number, width: number, radius: number, drift = 0): string {
  const f = (n: number) => n.toFixed(2);
  const STEPS = 12;
  const side = (sign: 1 | -1) =>
    Array.from({ length: STEPS + 1 }, (_, i) => {
      const t = i / STEPS;
      const a = (-sweep * t * Math.PI) / 180;
      const r = radius + drift * t + sign * width * (1 - t) ** 1.4;
      return `${f(r * Math.cos(a))} ${f(r * Math.sin(a))}`;
    });
  const outer = side(1);
  const inner = side(-1).reverse();
  // tête arrondie : un demi-cercle de l'intérieur vers l'extérieur
  return `M ${outer.join(" L ")} L ${inner.join(" L ")} A ${f(width)} ${f(width)} 0 0 1 ${outer[0]} Z`;
}

/**
 * Courbes guides relevées sur l'illustration de la full art « Spinning spinning » (repère -70…70
 * en largeur, -100…100 en hauteur) : le grand vortex peint autour de la boule, des bandes serrées
 * et très aplaties qui la traversent (montant vers la droite) aux remous larges et plus ronds du
 * fond. Ellipses autour du centre de la boule (`cx`, `cy`), demi-axes `rx`/`ry`, penchées de `tilt`
 * degrés. Les traînées glissent le long de ces courbes.
 */
export const WIND_GUIDES = [
  { cx: 3, cy: 12, rx: 58, ry: 24, tilt: -13 },
  { cx: 3, cy: 11, rx: 64, ry: 32, tilt: -12 },
  { cx: 2, cy: 10, rx: 71, ry: 42, tilt: -10 },
  { cx: 2, cy: 9, rx: 78, ry: 52, tilt: -9 },
  { cx: 1, cy: 8, rx: 86, ry: 62, tilt: -7 },
  { cx: 1, cy: 7, rx: 94, ry: 72, tilt: -6 },
  { cx: 0, cy: 6, rx: 103, ry: 82, tilt: -4 },
  { cx: 0, cy: 5, rx: 112, ry: 90, tilt: -3 },
] as const;

/** Couleurs prises dans l'illustration : violets, roses, cyan, or. */
const WIND_COLORS = ["#b36bff", "#ff5fcf", "#46d6ff", "#ffc84a", "#ff9ae3", "#8f7bff"];
/** Étincelle à quatre branches (rayon 1), comme les éclats de la fête foraine du fond. */
const SPARK = "M 0 -1 Q 0.16 -0.16 1 0 Q 0.16 0.16 0 1 Q -0.16 0.16 -1 0 Q -0.16 -0.16 0 -1 Z";

/** Bande d'un passage : haut de la courbe (gauche → droite) ou bas (droite → gauche). */
export type WindBand = "haut" | "bas";

/**
 * Coups de vent, tirés une fois pour toutes. À chaque passage (`hops`), un coup de vent prend une
 * courbe guide (`guide`, index de `WIND_GUIDES`) et en parcourt une portion (de `angle` à `end`,
 * angle sur l'ellipse : -90 en haut, 90 en bas ; un quart de tour au plus), dans le sens des
 * aiguilles d'une montre : en haut de la courbe il file de gauche à droite, en bas de droite à
 * gauche. `duration` : un passage (visible ≈ 0,32 × durée), `delay` négatif : tous décalés.
 * `kind` : traînée de lumière (`streak` : forme `d`, halo `halo`, cœur clair `core`), étincelle
 * (`spark`) ou confetti (`confetti`). Secondes, degrés.
 */
export const WIND_GUSTS = (() => {
  const rnd = seeded(89);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)] as T;
  const gust = (kind: "streak" | "spark" | "confetti") => {
    const streak = kind === "streak";
    const duration = streak ? 1.5 + rnd() * 1.4 : 0.9 + rnd() * 0.8;
    const sweep = 22 + rnd() * 22;
    const width = 2.4 + rnd() * 1.6;
    const drift = (rnd() - 0.5) * 6;
    return {
      kind,
      duration,
      delay: -rnd() * duration * WIND_HOPS,
      color: pick(WIND_COLORS),
      d: streak ? windStreak(sweep, width, WIND_R, drift) : null,
      halo: streak ? windStreak(sweep * 1.05, width * 2.6, WIND_R, drift) : null,
      core: streak ? windStreak(sweep * 0.8, width * 0.4, WIND_R, drift) : null,
      size: streak ? 0 : 1.8 + rnd() * 1.4,
      tilt: rnd() * 180,
      opacity: streak ? 0.75 + rnd() * 0.25 : 0.85 + rnd() * 0.15,
      hops: Array.from({ length: WIND_HOPS }, () => {
        const band: WindBand = rnd() < 0.5 ? "haut" : "bas";
        const guide = Math.floor(rnd() * WIND_GUIDES.length);
        const travel = streak ? 35 + rnd() * 40 : 55 + rnd() * 30;
        // milieu du parcours : autour du haut (-90°) ou du bas (90°) de la courbe
        const mid = (band === "haut" ? -90 : 90) + (rnd() - 0.5) * 70;
        return { band, guide, angle: mid - travel / 2, end: mid + travel / 2 };
      }),
    };
  };
  return [
    ...Array.from({ length: 36 }, () => gust("streak")),
    ...Array.from({ length: 12 }, () => gust("spark")),
    ...Array.from({ length: 10 }, () => gust("confetti")),
  ];
})();

/** Position de la tête d'un coup de vent à l'angle `angle` de sa courbe guide (repère de l'image). */
export function windHead(guide: number, angle: number): { x: number; y: number } {
  const g = WIND_GUIDES[guide] ?? WIND_GUIDES[0];
  const a = (angle * Math.PI) / 180;
  const t = (g.tilt * Math.PI) / 180;
  const ex = g.rx * Math.cos(a);
  const ey = g.ry * Math.sin(a);
  return {
    x: g.cx + ex * Math.cos(t) - ey * Math.sin(t),
    y: g.cy + ex * Math.sin(t) + ey * Math.cos(t),
  };
}

/**
 * Vent : des bourrasques de lumière dans le style de la carte « Spinning spinning ». Des traînées
 * effilées (épaisses à la tête, très fines au bout), halo de couleur de l'image (violet, rose,
 * cyan, or) et cœur clair, glissent le long des tourbillons peints (`WIND_GUIDES`) : de gauche à
 * droite en haut de chaque courbe, de droite à gauche en bas, un quart de tour au plus ; chacune
 * apparaît, file très vite puis s'efface et repart d'une autre courbe ; des étincelles et
 * confettis de fête foraine sont emportés plus vite encore. Tout est dessiné une fois ; seuls le
 * déplacement, la rotation, l'échelle et la transparence s'animent (`tcg-vfx-gust-fly`) : ni
 * filtre, ni fusion, ni masque, ni 3D. Le flou de mouvement est un halo plus large et plus
 * transparent sous chaque traînée.
 */
const Wind = ({ full }: EffectProps) => (
  <div style={{ ...fillAbs, overflow: "hidden" }}>
    <svg
      viewBox="-70 -100 140 200"
      preserveAspectRatio="xMidYMid slice"
      className="tcg-vfx-wind"
      aria-hidden
    >
      <g transform={`translate(0 ${full ? 0 : -6})`}>
        {WIND_GUSTS.map((g, i) => (
          <g
            key={i}
            className="tcg-vfx-gust"
            style={
              {
                "--w-dur": `${g.duration * WIND_HOPS}s`,
                "--w-delay": `${g.delay}s`,
                "--w-o": g.opacity,
                ...Object.fromEntries(
                  g.hops.flatMap((h, k) => {
                    const c = WIND_GUIDES[h.guide] ?? WIND_GUIDES[0];
                    return [
                      [`--w-x${k}`, `${c.cx}px`],
                      [`--w-y${k}`, `${c.cy}px`],
                      [`--w-t${k}`, `${c.tilt}deg`],
                      [`--w-sx${k}`, (c.rx / WIND_R).toFixed(3)],
                      [`--w-sy${k}`, (c.ry / WIND_R).toFixed(3)],
                      [`--w-a${k}`, `${h.angle.toFixed(1)}deg`],
                      [`--w-e${k}`, `${h.end.toFixed(1)}deg`],
                    ];
                  }),
                ),
              } as CSSProperties
            }
          >
            {g.d ? (
              <>
                <path d={g.halo ?? undefined} fill={g.color} opacity={0.28} />
                <path d={g.d} fill={g.color} opacity={0.8} />
                <path d={g.core ?? undefined} fill="#fff8e6" />
              </>
            ) : (
              <g
                transform={`translate(${WIND_R} 0) rotate(${g.tilt.toFixed(0)}) scale(${(g.size * 1.6).toFixed(2)})`}
              >
                {g.kind === "spark" ? (
                  <>
                    <circle r={1.1} fill={g.color} opacity={0.35} />
                    <path d={SPARK} fill="#fffaf0" />
                  </>
                ) : (
                  <rect x={-0.9} y={-0.5} width={1.8} height={1} rx={0.15} fill={g.color} />
                )}
              </g>
            )}
          </g>
        ))}
      </g>
    </svg>
  </div>
);

/**
 * Film noir : l'illustration filmée comme un polar des années 1940, copiée d'une vraie bande-annonce
 * (Criss Cross, 1949, domaine public, archive.org `CrissCrossTrailer`). Ce qu'on y voit et que
 * reprend l'effet : noir et blanc très contrasté (noirs bouchés, blancs francs), lumière dure venue
 * d'un côté, l'ombre d'un treillis en losanges jetée sur le décor, grain fin de pellicule 35 mm à
 * 24 i/s. Tout est fixe sauf le grain (transform par paliers) ; la carte ne bouge pas.
 */
const FilmNoir = ({ card }: EffectProps) => (
  <div className="tcg-vfx-noir">
    <div className="tcg-vfx-noir-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-noir-treillis" />
    <div className="tcg-vfx-noir-grain" />
  </div>
);

/**
 * Orage : nuit d'orage copiée d'une vraie vidéo (« Lightning Storm in Rolla », Wikimedia Commons,
 * regardée et mesurée seulement). Éclairs cachés dans les nuages : le ciel vire d'un coup au
 * bleu-violet, plus fort en haut ; l'opacité du dégradé suit image par image la luminosité mesurée
 * de 3 éclairs. Illustration assombrie une fois (filtre fixe). La carte ne bouge pas.
 */
const Storm = ({ card }: EffectProps) => (
  <div className="tcg-vfx-orage">
    <div className="tcg-vfx-orage-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-orage-eclair" />
  </div>
);

/**
 * Faisceaux de lumière : faisceaux doux qui tombent en biais d'un coin haut, copiés d'une vraie vidéo
 * (« Crepuscular Rays through Fig Tree and House », Wikimedia Commons, regardée et mesurée
 * seulement) ; éclat qui respire de ~7 % (opacité), léger glissement (transform). Carte immobile.
 */
const LightRays = ({ card }: EffectProps) => (
  <div className="tcg-vfx-faisceaux">
    <div className="tcg-vfx-faisceaux-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-faisceaux-lumiere" />
  </div>
);

/**
 * Lueur de feu : l'illustration éclairée par un feu tout proche, copiée d'une vraie vidéo (« Campfire
 * at night », Wikimedia Commons, regardée et mesurée seulement). Lueur orangée venue du bas dont
 * l'opacité suit, à 15 i/s, la luminosité relevée sur les pierres éclairées. Carte immobile.
 */
const Firelight = ({ card }: EffectProps) => (
  <div className="tcg-vfx-feu">
    <div className="tcg-vfx-feu-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-feu-lueur" />
  </div>
);

/**
 * VHS : l'illustration vue comme un enregistrement de caméscope VHS, copiée d'une vraie capture VHS-C
 * (archive.org `bautizo-2001.-vhs-c`, regardée seulement). Image molle, couleurs qui bavent vers la
 * droite (copie floue décalée en transparence, fixe), bande déchirée en bas (planche
 * pré-calculée scripts hors dépôt, 30 vues à 30 i/s), bande verdâtre fugace en haut, date du
 * caméscope. La carte ne bouge pas.
 */
const Vhs = ({ card }: EffectProps) => (
  <div className="tcg-vfx-vhs">
    <div className="tcg-vfx-vhs-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-vhs-bave">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-vhs-bruit" />
    <div className="tcg-vfx-vhs-haut" />
    <div className="tcg-vfx-vhs-bas" />
    <div className="tcg-vfx-vhs-date" />
  </div>
);

/**
 * VHS usée : la VHS (même base) sur une cassette abîmée, copiée de vraies cassettes usées lues sur un
 * téléviseur (archive.org, regardées seulement) : tirets de perte blancs-violets qui changent à chaque
 * image (planche, 30 i/s) et barre de défilement au bord déchiré qui descend l'image en ~1 s (transform
 * par paliers, 3 textures alternées en opacité). Pas de date (cassette du commerce). Carte immobile.
 */
const VhsWorn = ({ card }: EffectProps) => (
  <div className="tcg-vfx-vhs">
    <div className="tcg-vfx-vhs-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-vhs-bave">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-vhs-bruit" />
    <div className="tcg-vfx-vhsu-env">
      <div className="tcg-vfx-vhsu-points" />
    </div>
    <div className="tcg-vfx-vhsu-barre">
      <i />
      <i />
      <i />
    </div>
    <div className="tcg-vfx-vhs-bas" />
  </div>
);

/**
 * Lumières de boum : lumières de soirée en faisceaux, copiées d'une vraie vidéo (« Moving Heads and
 * Haze », YouTube, regardée et mesurée seulement). Quatre lyres au plafond balaient la salle sombre de
 * faisceaux larges visibles dans la fumée, leurs couleurs changent d'un coup ; une boule à facettes
 * sème des points blancs qui tournent ; éclat blanc quand un faisceau passe face à nous. Carte immobile.
 */
const PartyLights = ({ card }: EffectProps) => (
  <div className="tcg-vfx-boum">
    <div className="tcg-vfx-boum-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-boum-points" />
    {[1, 2, 3, 4].map((n) => (
      <div key={n} className={`tcg-vfx-boum-tete tcg-vfx-boum-t${n}`}>
        <i />
        <i />
        <b />
      </div>
    ))}
    <div className="tcg-vfx-boum-boule" />
    <div className="tcg-vfx-boum-eclat" />
  </div>
);

/**
 * Gyrophare : l'illustration éclairée de nuit par la rampe à LED d'une voiture de police toute proche,
 * copiée d'une vraie vidéo (« Jones Bouldevard and Coppper Crest Dr. Car Accident », Wikimedia Commons,
 * regardée et mesurée seulement). Lueur rouge d'un côté, bleue de l'autre, dont l'opacité suit image
 * par image le rouge et le bleu relevés (double éclat rouge puis éclat bleu, cycles de 0,4 s). Carte
 * immobile.
 */
const PoliceLights = ({ card }: EffectProps) => (
  <div className="tcg-vfx-gyro">
    <div className="tcg-vfx-gyro-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-gyro-rouge" />
    <div className="tcg-vfx-gyro-bleu" />
  </div>
);

/**
 * Feux d'artifice : un vrai feu d'artifice tiré au-dessus de la scène, copié de vraies vidéos
 * (Nagaoka et un ralenti, YouTube ; lumière sur la scène d'après une vidéo de Wikimedia Commons ;
 * regardées et mesurées seulement). Quatre gerbes (rose, dorée, rouge, argent) : la fusée monte,
 * éclair, la gerbe s'ouvre en traînées aux pointes blanches, tient, puis ses étoiles changent de
 * couleur et retombent en s'éteignant ; chaque gerbe éclaire la scène de sa couleur. Carte immobile.
 */
const FireworksLight = ({ card }: EffectProps) => (
  <div className="tcg-vfx-feux">
    <div className="tcg-vfx-feux-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-feux-g1" />
    <div className="tcg-vfx-feux-g2" />
    <div className="tcg-vfx-feux-g3" />
    <div className="tcg-vfx-feux-g4" />
    <div className="tcg-vfx-feux-crep" />
    {[1, 2, 3, 4].map((n) => (
      <div key={n} className={`tcg-vfx-feux-pose tcg-vfx-feux-p${n}`}>
        <div className="tcg-vfx-feux-fusee" />
        <div className="tcg-vfx-feux-coeur" />
        <div className="tcg-vfx-feux-gerbe" />
        <div className="tcg-vfx-feux-etoiles" />
      </div>
    ))}
  </div>
);

/**
 * Bulles de savon : des bulles qui montent devant l'illustration, copiées de deux vraies vidéos
 * (« Blowing bubbles » et « Bubbles, Saxon Garden Warsaw », Wikimedia Commons, regardées et mesurées
 * seulement). Intérieur transparent voilé de blanc en bas, bord fin irisé qui tourne, reflet blanc en haut ;
 * 8 bulles de tailles diverses montent en dérivant, 2 éclatent en chemin. Carte immobile.
 */
const SoapBubbles = ({ card }: EffectProps) => (
  <div className="tcg-vfx-bulles">
    <div className="tcg-vfx-bulles-art">
      <PremiumArt card={card} />
    </div>
    {Array.from({ length: 8 }, (_, i) => (
      <div key={i} className={`tcg-vfx-bulles-voie tcg-vfx-bulles-v${i + 1}`}>
        <i>
          <b />
        </i>
      </div>
    ))}
  </div>
);

/**
 * Phare : le faisceau tournant d'un phare dans l'air de la nuit, copié d'une vraie vidéo (« Portland
 * Bill Lighthouse and foghorn at night », YouTube, chaîne Oliver Mills, regardée et mesurée
 * seulement). Deux faisceaux opposés partent du feu, raccourcissent en tournant (perspective),
 * s'éclaircissent en venant vers la caméra, puis éclat en étoile au feu. Un tour en 8 s. Placé sur
 * le feu de la full art de Don Papa ; un voile de nuit fixe éteint en partie les faisceaux peints.
 * Carte immobile.
 */
const LighthouseBeam = ({ card }: EffectProps) => (
  <div className="tcg-vfx-phare">
    <div className="tcg-vfx-phare-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-phare-voile" />
    <div className="tcg-vfx-phare-axe-g">
      <div className="tcg-vfx-phare-g" />
    </div>
    <div className="tcg-vfx-phare-axe-d">
      <div className="tcg-vfx-phare-d" />
    </div>
    <div className="tcg-vfx-phare-eclat" />
  </div>
);

/**
 * Étoiles qui scintillent : copiées d'une vraie vidéo (« Sirius twinkling in colors », YouTube,
 * chaîne Theo Wellington, regardée et mesurée seulement). Dix étoiles dans les coins du haut dont
 * l'éclat et la couleur (bleu, vert, blanc, rouge) changent à chaque image comme mesuré ; planche
 * de 50 vues à 25 i/s. Carte immobile.
 */
const TwinklingStars = ({ card }: EffectProps) => (
  <div className="tcg-vfx-etoiles">
    <PremiumArt card={card} />
    <div className="tcg-vfx-etoiles-g" />
    <div className="tcg-vfx-etoiles-d" />
  </div>
);

/**
 * Néon en panne : copié d'une vraie vidéo (« Vintage Style Flickering Neon », YouTube, chaîne Top
 * Line Sign Co., regardée et mesurée seulement). La lumière de la scène suit, image par image, la
 * lueur relevée autour d'un tube qui grésille, s'éteint puis repart ; boucle de 8 s. Carte immobile.
 */
const NeonFailure = ({ card }: EffectProps) => (
  <div className="tcg-vfx-neonpanne">
    <PremiumArt card={card} />
    <div className="tcg-vfx-neonpanne-lueur" />
    <div className="tcg-vfx-neonpanne-voile" />
  </div>
);

/**
 * Nuage de pet : un jet de gaz vert qui sort d'un point, s'enroule en tourbillons, s'étire, se
 * déchire en filets et se dissipe, au rythme d'une vraie bouffée expirée filmée (YouTube, chaîne
 * Stock City, regardée image par image et mesurée seulement) ; planche de 73 vues tirée d'une
 * simulation de gaz. Une bouffée toutes les 8 s par source ; chaque source a son origine, sa
 * direction et sa taille (fiche admin). Carte immobile.
 */
const FartCloud = ({ card, sources }: EffectProps) => (
  <div className="tcg-vfx-nuagepet">
    <PremiumArt card={card} />
    {(sources ?? defaultSources("nuagepet")).map((src, i) => (
      <div key={i} className="tcg-vfx-nuagepet-gaz" style={sourceStyle(src, -i * 2.7)} />
    ))}
  </div>
);

/**
 * Poussière dans un rayon de soleil : copiée d'une vraie vidéo (« House Dust in morning sun ray »,
 * YouTube, chaîne Lasiejach, regardée et mesurée seulement). Des grains semés dans un rayon (du haut
 * droit vers le bas gauche, ou placé sur la carte) dérivent et scintillent comme relevé ; planche de
 * 48 vues qui boucle sans saut (scintillement périodique sur les 2 s). Carte immobile.
 */
const SunbeamDust = ({ card, sources }: EffectProps) => (
  <div className="tcg-vfx-poussiere">
    <PremiumArt card={card} />
    {(sources ?? defaultSources("poussiere")).map((src, i) => (
      <div key={i} className="tcg-vfx-poussiere-faisceau" style={sourceStyle(src, -i * 0.7)}>
        <div className="tcg-vfx-poussiere-rayon" />
        <div className="tcg-vfx-poussiere-grains" />
      </div>
    ))}
  </div>
);

/**
 * Vapeur de cuisine : copiée d'une vraie vidéo (« Steam Rises From the Cup », YouTube, chaîne Only
 * Videohive Video, regardée et mesurée seulement). Deux colonnes de filaments montent à ~9 % de la
 * hauteur par seconde, pâles au départ, nettes au milieu, effacées en haut, avec un lent balancement.
 * Placée (fiche admin) : une colonne par source, à son origine et à sa taille. Carte immobile.
 */
const KitchenSteam = ({ card, sources }: EffectProps) => (
  <div className="tcg-vfx-vapeur">
    <PremiumArt card={card} />
    {sources ? (
      // Sources placées (fiche admin) : une colonne par source, sa base à l'origine.
      sources.map((src, i) => (
        <div key={i} className="tcg-vfx-vapeur-source" style={sourceStyle(src, -i * 3.1)}>
          <div className="tcg-vfx-vapeur-fil" />
          <div className="tcg-vfx-vapeur-fil2" />
        </div>
      ))
    ) : (
      <>
        <div className="tcg-vfx-vapeur-g">
          <div className="tcg-vfx-vapeur-fil" />
          <div className="tcg-vfx-vapeur-fil2" />
        </div>
        <div className="tcg-vfx-vapeur-d">
          <div className="tcg-vfx-vapeur-fil" />
          <div className="tcg-vfx-vapeur-fil2" />
        </div>
      </>
    )}
  </div>
);

/**
 * Brume au sol : copiée d'une vraie vidéo (machine à brume basse, YouTube, chaîne RetroFighter69,
 * regardée et mesurée seulement). Une nappe blanche colle au bas de l'illustration et roule sur
 * place (deux couches en sens contraires, pas de dérive nette), bord haut doux qui respire. Carte
 * immobile.
 */
const GroundFog = ({ card }: EffectProps) => (
  <div className="tcg-vfx-brumesol">
    <PremiumArt card={card} />
    <div className="tcg-vfx-brumesol-zone">
      <div className="tcg-vfx-brumesol-b" />
      <div className="tcg-vfx-brumesol-a" />
    </div>
  </div>
);

/** Particules de Lumière sous l'eau : tirées une fois pour toutes. */
const UNDERWATER_MOTES = (() => {
  const rnd = seeded(77);
  return Array.from({ length: 16 }, () => ({
    left: 4 + rnd() * 92,
    top: 12 + rnd() * 80,
    duration: 9 + rnd() * 7,
    delay: -rnd() * 16,
    scale: 0.6 + rnd() * 0.8,
  }));
})();

/**
 * Lumière sous l'eau : copiée d'une vraie vidéo (rais de soleil sous l'eau, YouTube, chaîne Dustin
 * Herlich, regardée et mesurée seulement). Une gerbe de rais fins tombe d'un point au-dessus du
 * centre, pivote doucement et s'allume par endroits ; la surface brille en haut ; l'eau est plus
 * claire en haut, plus foncée en bas ; des particules flottent. Carte immobile.
 */
const UnderwaterLight = ({ card }: EffectProps) => (
  <div className="tcg-vfx-sousleau">
    <PremiumArt card={card} />
    <div className="tcg-vfx-sousleau-eau" />
    <div className="tcg-vfx-sousleau-rais" />
    <div className="tcg-vfx-sousleau-rais tcg-vfx-sousleau-rais-2" />
    <div className="tcg-vfx-sousleau-surface" />
    <div className="tcg-vfx-sousleau-surface tcg-vfx-sousleau-surface-2" />
    {UNDERWATER_MOTES.map((m, i) => (
      <div
        key={i}
        className="tcg-vfx-sousleau-grain"
        style={{
          left: `${m.left}%`,
          top: `${m.top}%`,
          scale: `${m.scale}`,
          animationDuration: `${m.duration}s`,
          animationDelay: `${m.delay}s`,
        }}
      />
    ))}
  </div>
);

/** Gerbes des Embruns : point d'impact, taille, sens et décalage dans le cycle de 10 s. */
const SPRAY_BURSTS = [
  { left: 14, width: 34, delay: 0, flip: false },
  { left: 52, width: 24, delay: -6.7, flip: true },
  { left: 72, width: 28, delay: -3.3, flip: false },
];

/**
 * Embruns : copiés d'une vraie vidéo (vagues qui se brisent sur des rochers, YouTube, chaîne Slow
 * Ocean Flow, regardée et mesurée seulement). Au bas de l'illustration, une gerbe d'écume jaillit
 * toutes les ~3 s d'un des trois points d'impact, s'évase, reste suspendue, dérive et s'efface.
 * Carte immobile.
 */
const SeaSpray = ({ card }: EffectProps) => (
  <div className="tcg-vfx-embruns">
    <PremiumArt card={card} />
    {SPRAY_BURSTS.map((b, i) => (
      <div
        key={i}
        style={{ position: "absolute", inset: 0, transform: b.flip ? "scaleX(-1)" : undefined }}
      >
        <div
          className="tcg-vfx-embruns-gerbe"
          style={{
            left: `${b.flip ? 100 - b.left - b.width : b.left}%`,
            width: `${b.width}%`,
            animationDelay: `${b.delay}s`,
          }}
        />
      </div>
    ))}
  </div>
);

/**
 * Pluie sur vitre : l'illustration vue derrière une vitre mouillée, copiée d'une vraie vidéo de
 * gouttes sur une fenêtre (Las Palmas, CC0 ; scripts/pluie-vitre-sprite.mjs). Perles rondes fixes ;
 * par-dessus, à 15 i/s, les coulées qui descendent en zigzag et leur traînée qui s'efface (planche
 * pré-calculée). L'illustration est un peu assombrie (filtre fixe). La carte ne bouge pas.
 */
const RainOnGlass = ({ card }: EffectProps) => (
  <div className="tcg-vfx-pluie">
    <div className="tcg-vfx-pluie-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-pluie-coulees" />
  </div>
);

/**
 * Caméra de surveillance : l'illustration vue sur l'écran d'une caméra de surveillance, copiée d'une
 * vraie vidéo (supérette de Sydney, domaine public ; scripts/surveillance-sprite.mjs). Couleurs un
 * peu lavées (filtre fixe) ; horodatage en haut à gauche qui avance d'une seconde par seconde
 * (planche de 60 vues, paliers) ; nom de la caméra fixe en bas à droite. La carte ne bouge pas.
 */
const Surveillance = ({ card }: EffectProps) => (
  <div className="tcg-vfx-cctv">
    <div className="tcg-vfx-cctv-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-cctv-heure" />
  </div>
);

/**
 * Vieux film : l'illustration projetée comme un film muet des années 1910-1920, copiée d'une vraie
 * projection (The Phantom of the Opera, 1925, domaine public ; scripts/vieux-film-sprite.mjs).
 * L'illustration est teintée une fois (filtre fixe) ; par-dessus, à la cadence d'époque (18 i/s) :
 * une planche pré-calculée de 40 vues (rayures verticales, poussières et poils d'une image), le
 * grain qui saute, le papillotement du projecteur (opacité seule) et la vignette fixe. La carte, le
 * cadre et le texte ne bougent pas ; l'image ne sautille pas. Deux dosages : `couleur` (image
 * gardée en couleur, vieillie) et `sepia` (vrai noir et blanc viré au sépia).
 */
const oldFilm = (dosage: "couleur" | "sepia") =>
  function OldFilm({ card }: EffectProps) {
    return (
      <div className="tcg-vfx-film" data-dosage={dosage}>
        <div className="tcg-vfx-film-art">
          <PremiumArt card={card} />
        </div>
        <div className="tcg-vfx-film-rayures" />
        <div className="tcg-vfx-film-flicker" />
      </div>
    );
  };

/**
 * Lanterne qui se balance : copiée d'une vraie vidéo (lustre filmé à caméra fixe pendant un séisme,
 * YouTube, chaîne Newsflare, regardée et mesurée seulement). Pendule de 2,62 s, ±8,5° autour du point
 * d'attache, avec une lente dérive : la lumière chaude et la pénombre autour tournent ensemble. Placée
 * (fiche admin) : une lanterne par source, accrochée à son origine, à sa taille. Carte immobile.
 */
const SwingingLantern = ({ card, sources }: EffectProps) => (
  <div className="tcg-vfx-lanterne">
    <PremiumArt card={card} />
    {(sources ?? defaultSources("lanterne")).map((src, i) => (
      <div key={i} className="tcg-vfx-lanterne-attache" style={sourceStyle(src, -i * 0.9)}>
        <div className="tcg-vfx-lanterne-pendule">
          <div className="tcg-vfx-lanterne-ombre" />
          <div className="tcg-vfx-lanterne-lumiere" />
          <div className="tcg-vfx-lanterne-foyer" />
        </div>
      </div>
    ))}
  </div>
);

/** Lucioles : position, errance, rythme et taille de chacune, tirés une fois pour toutes. */
const FIREFLIES = (() => {
  const rnd = seeded(29);
  const pas = () => `${Math.round((rnd() - 0.5) * 440)}%`; // ±11 % de la carte
  return Array.from({ length: 14 }, () => ({
    left: 6 + rnd() * 88,
    top: 28 + rnd() * 66,
    wander: 9 + rnd() * 8,
    period: 2.6 + rnd() * 2.6,
    delay: -rnd() * 5.2,
    scale: 0.7 + rnd() * 0.6,
    path: {
      "--lx1": pas(),
      "--ly1": pas(),
      "--lx2": pas(),
      "--ly2": pas(),
      "--lx3": pas(),
      "--ly3": pas(),
    },
  }));
})();

/**
 * Lucioles : copiées d'une vraie vidéo (lucioles d'un soir d'été filmées en temps réel, YouTube,
 * chaîne Radim Schreiber, regardée et mesurée seulement). Des points jaune-vert s'allument d'un coup
 * et s'éteignent en ~0,13 s, chacun toutes les 2,6 à 5,2 s ; entre deux éclairs, la luciole erre
 * dans le noir et se rallume ailleurs. Carte immobile.
 */
const Fireflies = ({ card }: EffectProps) => (
  <div className="tcg-vfx-lucioles">
    <PremiumArt card={card} />
    {FIREFLIES.map((f, i) => (
      <div
        key={i}
        className="tcg-vfx-lucioles-feu"
        style={
          {
            left: `${f.left}%`,
            top: `${f.top}%`,
            scale: `${f.scale}`,
            animationDuration: `${f.wander}s, ${f.period}s`,
            animationDelay: `${f.delay * 2}s, ${f.delay}s`,
            ...f.path,
          } as CSSProperties
        }
      />
    ))}
  </div>
);

/**
 * Averse : la pluie qui tombe dans la scène, copiée d'une vraie vidéo (pluie sous un réverbère,
 * caméra fixe, YouTube, chaîne SleepDroid Studios Sleep Sounds, regardée et mesurée seulement).
 * Traînées claires penchées de 21°, sur deux plans de profondeur (loin : fines et lentes ; près :
 * longues et rapides), et un léger voile gris-bleu. Carte immobile.
 */
const Downpour = ({ card }: EffectProps) => (
  <div className="tcg-vfx-averse">
    <PremiumArt card={card} />
    <div className="tcg-vfx-averse-voile" />
    <div className="tcg-vfx-averse-pente">
      <div className="tcg-vfx-averse-plan tcg-vfx-averse-loin" />
      <div className="tcg-vfx-averse-plan tcg-vfx-averse-pres" />
    </div>
  </div>
);

/**
 * Cascade en pixels : l'eau d'une cascade qui tombe bloc par bloc, pour les illustrations en
 * pixels, copiée d'une vraie vidéo (petite cascade, caméra fixe, YouTube, chaîne Serghei Starus,
 * regardée et mesurée seulement). Effet placé : une chute par source (fiche admin), accrochée par
 * le haut, à sa taille, avec l'écume qui bouillonne à son pied. Carte immobile.
 */
/** Sans réglage, en full art : la chute de « L'eau est vraiment mal faite » (full art), plus petite. */
const CASCADE_FULL: readonly EffectSource[] = [{ x: 83, y: 14, size: 0.65 }];
const PixelWaterfall = ({ card, full, sources }: EffectProps) => (
  <div className="tcg-vfx-cascade">
    <PremiumArt card={card} />
    {(sources ?? (full ? CASCADE_FULL : defaultSources("cascade"))).map((src, i) => (
      <Fragment key={i}>
        <div className="tcg-vfx-cascade-chute" style={sourceStyle(src, -i * 0.37)}>
          <div className="tcg-vfx-cascade-eau" />
          <div className="tcg-vfx-cascade-reflets" />
        </div>
        <div className="tcg-vfx-cascade-ecume" style={sourceStyle(src, 0)}>
          <div />
          <div />
          <div />
        </div>
      </Fragment>
    ))}
  </div>
);

/**
 * Chenillard : une rangée d'ampoules de fête foraine qui s'allument tour à tour (une sur quatre),
 * copiée d'une vraie vidéo (ampoules de marquise, caméra fixe, YouTube, chaîne Action Lighting,
 * regardée et mesurée seulement). Effet placé : une rangée par source (fiche admin : départ,
 * direction, longueur). Carte immobile.
 */
const ChaserLights = ({ card, sources }: EffectProps) => (
  <div className="tcg-vfx-chenillard">
    <PremiumArt card={card} />
    {(sources ?? defaultSources("chenillard")).map((src, i) => (
      <div key={i} className="tcg-vfx-chenillard-rang" style={sourceStyle(src, 0)}>
        {Array.from({ length: 12 }, (_, k) => (
          <span
            key={k}
            className="tcg-vfx-chenillard-ampoule"
            style={
              {
                left: `${(k * 100) / 11}%`,
                "--ad": `${((k % 4) * 0.108 - 0.433).toFixed(3)}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    ))}
  </div>
);

/**
 * Étoiles filantes : de brèves traînées droites et parallèles dans le haut du ciel, copiées d'une vraie
 * vidéo (Perséides en temps réel, YouTube, chaîne Magic Carpet Media, regardée et mesurée seulement) :
 * ~0,4 s chacune, une toutes les ~4 s en moyenne. Carte immobile.
 */
const METEORES: CSSProperties[] = [
  { left: "6%", top: "5%", width: "18%", "--fd": "-15.5s" } as CSSProperties,
  { left: "60%", top: "3%", width: "20%", "--fd": "-13.7s" } as CSSProperties,
  { left: "12%", top: "24%", width: "15%", "--fd": "-9.5s" } as CSSProperties,
  { left: "70%", top: "20%", width: "16%", "--fd": "-5s" } as CSSProperties,
];

const ShootingStars = ({ card }: EffectProps) => (
  <div className="tcg-vfx-filante">
    <PremiumArt card={card} />
    {METEORES.map((style, i) => (
      <div key={i} className="tcg-vfx-filante-m" style={style}>
        <span className="tcg-vfx-filante-trait" />
      </div>
    ))}
  </div>
);

/**
 * Confettis : des papiers de couleur qui tombent en culbutant (face, tranche, revers) et en se
 * balançant ; couleurs, tailles et culbutes d'après une vraie vidéo (lancer de confettis, Wikimedia
 * Commons, regardée et mesurée seulement), trajets créés. Carte immobile.
 */
const CONFETTIS: CSSProperties[] = [
  {
    left: "3.0%",
    width: "3.54%",
    aspectRatio: "1.4",
    "--cy": "6353%",
    "--sx": "-91%",
    "--cd": "4.6s",
    "--cl": "-0.01s",
    "--ct": "0.62s",
    "--cr": "300deg",
    "--cc": "#ff2e9a",
  } as CSSProperties,
  {
    left: "7.1%",
    width: "3.25%",
    aspectRatio: "1.48",
    "--cy": "7315%",
    "--sx": "-92%",
    "--cd": "4.7s",
    "--cl": "-0.22s",
    "--ct": "0.49s",
    "--cr": "90deg",
    "--cc": "#f2c23a",
  } as CSSProperties,
  {
    left: "10.6%",
    width: "3.9%",
    aspectRatio: "1.46",
    "--cy": "6014%",
    "--sx": "80%",
    "--cd": "4.4s",
    "--cl": "-3.04s",
    "--ct": "0.67s",
    "--cr": "195deg",
    "--cc": "#3cc8e6",
  } as CSSProperties,
  {
    left: "15.0%",
    width: "1.41%",
    aspectRatio: "0.28",
    "--cy": "3190%",
    "--sx": "362%",
    "--cd": "3.9s",
    "--cl": "-2.41s",
    "--ct": "0.56s",
    "--cr": "180deg",
    "--cc": "#8a4fd8",
  } as CSSProperties,
  {
    left: "18.2%",
    width: "3.49%",
    aspectRatio: "1.63",
    "--cy": "7502%",
    "--sx": "74%",
    "--cd": "3.4s",
    "--cl": "-2.76s",
    "--ct": "0.51s",
    "--cr": "225deg",
    "--cc": "#e8283c",
  } as CSSProperties,
  {
    left: "22.5%",
    width: "4.24%",
    aspectRatio: "1.5",
    "--cy": "5683%",
    "--sx": "98%",
    "--cd": "4.6s",
    "--cl": "-4.36s",
    "--ct": "0.65s",
    "--cr": "240deg",
    "--cc": "#f6f6f6",
  } as CSSProperties,
  {
    left: "27.4%",
    width: "4.05%",
    aspectRatio: "1.75",
    "--cy": "6941%",
    "--sx": "-118%",
    "--cd": "4.3s",
    "--cl": "-1.46s",
    "--ct": "0.4s",
    "--cr": "330deg",
    "--cc": "#ff2e9a",
  } as CSSProperties,
  {
    left: "34.1%",
    width: "1.44%",
    aspectRatio: "0.28",
    "--cy": "3123%",
    "--sx": "393%",
    "--cd": "3.4s",
    "--cl": "-3.15s",
    "--ct": "0.46s",
    "--cr": "225deg",
    "--cc": "#f2c23a",
  } as CSSProperties,
  {
    left: "37.9%",
    width: "3.62%",
    aspectRatio: "1.67",
    "--cy": "7411%",
    "--sx": "72%",
    "--cd": "3.7s",
    "--cl": "-2.44s",
    "--ct": "0.37s",
    "--cr": "330deg",
    "--cc": "#2f7de0",
  } as CSSProperties,
  {
    left: "42.0%",
    width: "3.26%",
    aspectRatio: "1.52",
    "--cy": "7490%",
    "--sx": "90%",
    "--cd": "4s",
    "--cl": "-0.09s",
    "--ct": "0.75s",
    "--cr": "0deg",
    "--cc": "#3dbb5a",
  } as CSSProperties,
  {
    left: "46.6%",
    width: "4.18%",
    aspectRatio: "1.8",
    "--cy": "6917%",
    "--sx": "-111%",
    "--cd": "3.8s",
    "--cl": "-1.59s",
    "--ct": "0.66s",
    "--cr": "90deg",
    "--cc": "#c0399e",
  } as CSSProperties,
  {
    left: "49.2%",
    width: "1.76%",
    aspectRatio: "0.28",
    "--cy": "2556%",
    "--sx": "-334%",
    "--cd": "4.2s",
    "--cl": "-3.93s",
    "--ct": "0.41s",
    "--cr": "195deg",
    "--cc": "#e8283c",
  } as CSSProperties,
  {
    left: "53.7%",
    width: "3.98%",
    aspectRatio: "1.58",
    "--cy": "6377%",
    "--sx": "142%",
    "--cd": "3.9s",
    "--cl": "-2.05s",
    "--ct": "0.67s",
    "--cr": "90deg",
    "--cc": "#f2c23a",
  } as CSSProperties,
  {
    left: "57.9%",
    width: "4.38%",
    aspectRatio: "1.3",
    "--cy": "4768%",
    "--sx": "-63%",
    "--cd": "3.7s",
    "--cl": "-0.07s",
    "--ct": "0.55s",
    "--cr": "240deg",
    "--cc": "#ff2e9a",
  } as CSSProperties,
  {
    left: "63.8%",
    width: "3.37%",
    aspectRatio: "1.48",
    "--cy": "7055%",
    "--sx": "132%",
    "--cd": "3.9s",
    "--cl": "-2.46s",
    "--ct": "0.38s",
    "--cr": "120deg",
    "--cc": "#3cc8e6",
  } as CSSProperties,
  {
    left: "66.9%",
    width: "1.57%",
    aspectRatio: "0.28",
    "--cy": "2865%",
    "--sx": "-206%",
    "--cd": "4.5s",
    "--cl": "-0.53s",
    "--ct": "0.49s",
    "--cr": "195deg",
    "--cc": "#f2c23a",
  } as CSSProperties,
  {
    left: "72.0%",
    width: "3.34%",
    aspectRatio: "1.73",
    "--cy": "8320%",
    "--sx": "87%",
    "--cd": "3.6s",
    "--cl": "-1.8s",
    "--ct": "0.68s",
    "--cr": "210deg",
    "--cc": "#8a4fd8",
  } as CSSProperties,
  {
    left: "75.6%",
    width: "3.62%",
    aspectRatio: "1.61",
    "--cy": "7144%",
    "--sx": "-99%",
    "--cd": "5s",
    "--cl": "-3.59s",
    "--ct": "0.46s",
    "--cr": "15deg",
    "--cc": "#f6f6f6",
  } as CSSProperties,
  {
    left: "82.6%",
    width: "4.0%",
    aspectRatio: "1.63",
    "--cy": "6546%",
    "--sx": "104%",
    "--cd": "3.5s",
    "--cl": "-1.98s",
    "--ct": "0.49s",
    "--cr": "60deg",
    "--cc": "#2f7de0",
  } as CSSProperties,
  {
    left: "84.4%",
    width: "1.59%",
    aspectRatio: "0.28",
    "--cy": "2829%",
    "--sx": "-242%",
    "--cd": "3.6s",
    "--cl": "-0.22s",
    "--ct": "0.73s",
    "--cr": "315deg",
    "--cc": "#f6f6f6",
  } as CSSProperties,
  {
    left: "89.1%",
    width: "4.39%",
    aspectRatio: "1.55",
    "--cy": "5672%",
    "--sx": "-86%",
    "--cd": "4.1s",
    "--cl": "-0.33s",
    "--ct": "0.74s",
    "--cr": "195deg",
    "--cc": "#ff2e9a",
  } as CSSProperties,
  {
    left: "94.5%",
    width: "3.27%",
    aspectRatio: "1.53",
    "--cy": "7516%",
    "--sx": "-167%",
    "--cd": "4.1s",
    "--cl": "-2.96s",
    "--ct": "0.39s",
    "--cr": "225deg",
    "--cc": "#2f7de0",
  } as CSSProperties,
];

const ConfettiRain = ({ card }: EffectProps) => (
  <div className="tcg-vfx-confettis">
    <PremiumArt card={card} />
    {CONFETTIS.map((style, i) => (
      <div key={i} className="tcg-vfx-confettis-c" style={style}>
        <span
          className={
            i % 3 === 0 ? "tcg-vfx-confettis-p tcg-vfx-confettis-brille" : "tcg-vfx-confettis-p"
          }
        />
      </div>
    ))}
  </div>
);

/**
 * Flashs photo : des éclairs blancs d'une image ou deux qui crépitent dans la foule, par salves, et
 * l'image qui s'éclaire un instant ; durées, tailles et salves copiées d'une vraie vidéo (mur de
 * photographes, YouTube, chaîne Adrian Pruteanu, regardée et mesurée seulement). Carte immobile.
 */
const FLASHS: CSSProperties[] = [
  { left: "18%", top: "70%", width: "30%", "--fd": "0.4s" } as CSSProperties,
  { left: "63%", top: "62%", width: "7%", "--fd": "0.433s" } as CSSProperties,
  { left: "82%", top: "78%", width: "9%", "--fd": "0.466s" } as CSSProperties,
  { left: "40%", top: "84%", width: "6%", "--fd": "0.499s" } as CSSProperties,
  { left: "30%", top: "66%", width: "7%", "--fd": "1.9s" } as CSSProperties,
  { left: "72%", top: "74%", width: "8%", "--fd": "1.933s" } as CSSProperties,
  { left: "8%", top: "82%", width: "6%", "--fd": "1.966s" } as CSSProperties,
  { left: "52%", top: "72%", width: "8%", "--fd": "2.1s" } as CSSProperties,
  { left: "90%", top: "64%", width: "6%", "--fd": "2.133s" } as CSSProperties,
  { left: "12%", top: "62%", width: "7%", "--fd": "3.6s" } as CSSProperties,
  { left: "46%", top: "64%", width: "6%", "--fd": "3.633s" } as CSSProperties,
  { left: "60%", top: "86%", width: "9%", "--fd": "3.666s" } as CSSProperties,
  { left: "78%", top: "66%", width: "26%", "--fd": "3.699s" } as CSSProperties,
  { left: "26%", top: "80%", width: "8%", "--fd": "3.732s" } as CSSProperties,
];

const CameraFlashes = ({ card }: EffectProps) => (
  <div className="tcg-vfx-flashs">
    <PremiumArt card={card} />
    <div className="tcg-vfx-flashs-voile" />
    {FLASHS.map((style, i) => (
      <span key={i} className="tcg-vfx-flashs-f" style={style} />
    ))}
  </div>
);

/**
 * Boule à facettes : l'illustration assombrie et ~125 petits reflets blancs qui glissent d'un bloc, lentement, vers
 * la droite, dont 30 qui scintillent ; nombre, taille et vitesse copiés d'une vraie vidéo (boule à facettes sous un
 * plafond noir, YouTube, chaîne HQ Husky, regardée et mesurée seulement). Carte immobile.
 */
const DiscoBall = ({ card }: EffectProps) => (
  <div className="tcg-vfx-facettes">
    <div className="tcg-vfx-facettes-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-facettes-a" />
    <div className="tcg-vfx-facettes-b" />
  </div>
);

/**
 * Neige qui tombe : trois plans de flocons (loin : petits et lents ; près : gros, flous et rapides) qui tombent et se
 * balancent de côté ; nombre, taille et vitesses copiés d'une vraie vidéo (neige la nuit sur une ville, YouTube,
 * chaîne Ambient Places, regardée et mesurée seulement). Carte immobile.
 */
const Snowfall = ({ card }: EffectProps) => (
  <div className="tcg-vfx-neige">
    <div className="tcg-vfx-neige-art">
      <PremiumArt card={card} />
    </div>
    <div className="tcg-vfx-neige-loin">
      <i />
    </div>
    <div className="tcg-vfx-neige-milieu">
      <i />
    </div>
    <div className="tcg-vfx-neige-pres">
      <i />
    </div>
  </div>
);

/**
 * Gerbe d'étincelles : un jet d'étincelles de meuleuse qui jaillit du coin bas gauche, traînées droites, dures et
 * très rapides, et un point chaud qui crépite ; longueurs, éventail et vitesse copiés d'une vraie vidéo (meuleuse
 * qui coupe une chaîne, Wikimedia Commons, regardée et mesurée seulement). Carte immobile.
 */
const ETINCELLES: CSSProperties[] = [
  {
    "--ea": "46.1",
    "--el": "4.4%",
    "--ex": "1102%",
    "--ed": "0.57s",
    "--ez": "-0.55s",
  } as CSSProperties,
  {
    "--ea": "27.1",
    "--el": "11.8%",
    "--ex": "536%",
    "--ed": "0.58s",
    "--ez": "-0s",
  } as CSSProperties,
  {
    "--ea": "34",
    "--el": "1.5%",
    "--ex": "3396%",
    "--ed": "0.49s",
    "--ez": "-0.07s",
  } as CSSProperties,
  {
    "--ea": "32",
    "--el": "3%",
    "--ex": "2555%",
    "--ed": "0.58s",
    "--ez": "-0.05s",
  } as CSSProperties,
  {
    "--ea": "46.6",
    "--el": "4%",
    "--ex": "1734%",
    "--ed": "0.33s",
    "--ez": "-0.2s",
  } as CSSProperties,
  {
    "--ea": "54.2",
    "--el": "1.6%",
    "--ex": "5728%",
    "--ed": "0.28s",
    "--ez": "-0.26s",
  } as CSSProperties,
  {
    "--ea": "36",
    "--el": "2.6%",
    "--ex": "3241%",
    "--ed": "0.62s",
    "--ez": "-0.59s",
  } as CSSProperties,
  {
    "--ea": "31.1",
    "--el": "10.1%",
    "--ex": "520%",
    "--ed": "0.6s",
    "--ez": "-0.11s",
  } as CSSProperties,
  {
    "--ea": "49.6",
    "--el": "13.6%",
    "--ex": "377%",
    "--ed": "0.56s",
    "--ez": "-0.38s",
  } as CSSProperties,
  {
    "--ea": "51.5",
    "--el": "4%",
    "--ex": "2104%",
    "--ed": "0.5s",
    "--ez": "-0.03s",
  } as CSSProperties,
  {
    "--ea": "43.4",
    "--el": "3.2%",
    "--ex": "2414%",
    "--ed": "0.48s",
    "--ez": "-0.11s",
  } as CSSProperties,
  {
    "--ea": "42.2",
    "--el": "15.5%",
    "--ex": "331%",
    "--ed": "0.38s",
    "--ez": "-0.32s",
  } as CSSProperties,
  {
    "--ea": "28.5",
    "--el": "2%",
    "--ex": "3266%",
    "--ed": "0.61s",
    "--ez": "-0.14s",
  } as CSSProperties,
  {
    "--ea": "43",
    "--el": "3.7%",
    "--ex": "2643%",
    "--ed": "0.4s",
    "--ez": "-0.02s",
  } as CSSProperties,
  {
    "--ea": "26.6",
    "--el": "9.6%",
    "--ex": "679%",
    "--ed": "0.53s",
    "--ez": "-0.05s",
  } as CSSProperties,
  {
    "--ea": "40.6",
    "--el": "3.5%",
    "--ex": "1500%",
    "--ed": "0.46s",
    "--ez": "-0.12s",
  } as CSSProperties,
  {
    "--ea": "37",
    "--el": "13.9%",
    "--ex": "405%",
    "--ed": "0.32s",
    "--ez": "-0.02s",
  } as CSSProperties,
  {
    "--ea": "26.6",
    "--el": "3.2%",
    "--ex": "1941%",
    "--ed": "0.59s",
    "--ez": "-0.5s",
  } as CSSProperties,
  {
    "--ea": "44.3",
    "--el": "4%",
    "--ex": "1148%",
    "--ed": "0.5s",
    "--ez": "-0.13s",
  } as CSSProperties,
  {
    "--ea": "27.1",
    "--el": "1.7%",
    "--ex": "3017%",
    "--ed": "0.44s",
    "--ez": "-0.24s",
  } as CSSProperties,
  {
    "--ea": "20.9",
    "--el": "8.8%",
    "--ex": "520%",
    "--ed": "0.38s",
    "--ez": "-0.2s",
  } as CSSProperties,
  {
    "--ea": "35.3",
    "--el": "3%",
    "--ex": "2158%",
    "--ed": "0.43s",
    "--ez": "-0.12s",
  } as CSSProperties,
  {
    "--ea": "43.1",
    "--el": "4.5%",
    "--ex": "1660%",
    "--ed": "0.36s",
    "--ez": "-0.26s",
  } as CSSProperties,
  {
    "--ea": "49.2",
    "--el": "2%",
    "--ex": "3165%",
    "--ed": "0.32s",
    "--ez": "-0.03s",
  } as CSSProperties,
  {
    "--ea": "34.9",
    "--el": "2.6%",
    "--ex": "1968%",
    "--ed": "0.38s",
    "--ez": "-0.33s",
  } as CSSProperties,
  {
    "--ea": "41.4",
    "--el": "2.2%",
    "--ex": "2411%",
    "--ed": "0.28s",
    "--ez": "-0.21s",
  } as CSSProperties,
  {
    "--ea": "24.2",
    "--el": "4.4%",
    "--ex": "1758%",
    "--ed": "0.6s",
    "--ez": "-0.11s",
  } as CSSProperties,
  {
    "--ea": "28.5",
    "--el": "3.8%",
    "--ex": "2119%",
    "--ed": "0.6s",
    "--ez": "-0.15s",
  } as CSSProperties,
  {
    "--ea": "22.8",
    "--el": "3.4%",
    "--ex": "2541%",
    "--ed": "0.41s",
    "--ez": "-0.01s",
  } as CSSProperties,
  {
    "--ea": "19.1",
    "--el": "15%",
    "--ex": "495%",
    "--ed": "0.34s",
    "--ez": "-0.26s",
  } as CSSProperties,
  {
    "--ea": "53.1",
    "--el": "3.5%",
    "--ex": "2026%",
    "--ed": "0.51s",
    "--ez": "-0.49s",
  } as CSSProperties,
  {
    "--ea": "33.7",
    "--el": "3.8%",
    "--ex": "1974%",
    "--ed": "0.32s",
    "--ez": "-0.17s",
  } as CSSProperties,
  {
    "--ea": "30",
    "--el": "10.7%",
    "--ex": "857%",
    "--ed": "0.51s",
    "--ez": "-0.1s",
  } as CSSProperties,
  {
    "--ea": "43.4",
    "--el": "11.6%",
    "--ex": "656%",
    "--ed": "0.41s",
    "--ez": "-0.23s",
  } as CSSProperties,
  {
    "--ea": "42.5",
    "--el": "12.3%",
    "--ex": "645%",
    "--ed": "0.31s",
    "--ez": "-0.01s",
  } as CSSProperties,
  {
    "--ea": "34",
    "--el": "12.4%",
    "--ex": "661%",
    "--ed": "0.43s",
    "--ez": "-0.01s",
  } as CSSProperties,
];

const SparkSpray = ({ card }: EffectProps) => (
  <div className="tcg-vfx-etincelles">
    <PremiumArt card={card} />
    {ETINCELLES.map((style, i) => (
      <span key={i} className="tcg-vfx-etincelles-j" style={style}>
        <i />
      </span>
    ))}
    <div className="tcg-vfx-etincelles-c" />
  </div>
);

/**
 * Nuages de nuit : des nuages de nuit qui passent devant l'illustration, en deux plans (voiles gris éclairés au loin,
 * bancs sombres devant), et la lumière qui baisse quand un banc s'épaissit ; allure, sens et écart de lumière copiés
 * d'une vraie vidéo (pleine lune derrière des nuages, Wikimedia Commons, regardée et mesurée seulement). Carte immobile.
 */
const NightClouds = ({ card }: EffectProps) => (
  <div className="tcg-vfx-nuages">
    <PremiumArt card={card} />
    <div className="tcg-vfx-nuages-v" />
    <div className="tcg-vfx-nuages-a" />
    <div className="tcg-vfx-nuages-b" />
  </div>
);

/**
 * Virevoltant : une boule d'herbe sèche qui traverse le bas de l'illustration en roulant, poussée par le vent, avec
 * deux bonds au-dessus de son ombre, puis la scène reste vide jusqu'au passage suivant ; vitesse (en diamètres par
 * seconde), accélération, roulement et bonds copiés d'une vraie vidéo (virevoltant dans un désert, Wikimedia Commons,
 * regardée et mesurée seulement). Carte immobile.
 */
const Tumbleweed = ({ card }: EffectProps) => (
  <div className="tcg-vfx-virevoltant">
    <PremiumArt card={card} />
    <div className="tcg-vfx-virevoltant-x">
      <div className="tcg-vfx-virevoltant-c">
        <div className="tcg-vfx-virevoltant-o" />
        <div className="tcg-vfx-virevoltant-y">
          <div className="tcg-vfx-virevoltant-r" />
        </div>
      </div>
    </div>
  </div>
);

/**
 * Ronds dans les flaques : des gouttes de pluie qui tombent sur le sol mouillé du bas de l'illustration et y font
 * deux ronds qui s'élargissent en s'effaçant, vus en biais, chaque point de chute à son rythme ; vitesse
 * d'élargissement, taille, aplatissement et éclat copiés d'une vraie vidéo (pluie sur une flaque, Wikimedia Commons,
 * regardée et mesurée seulement). Carte immobile.
 */
const FLAQUES: CSSProperties[] = [
  {
    "--fx": "24.5%",
    "--fy": "79.2%",
    "--fd": "16%",
    "--fc": "1s",
    "--fz": "-0.71s",
  } as CSSProperties,
  {
    "--fx": "62.6%",
    "--fy": "80.2%",
    "--fd": "42.5%",
    "--fc": "2.42s",
    "--fz": "-1.97s",
  } as CSSProperties,
  {
    "--fx": "10.1%",
    "--fy": "76.9%",
    "--fd": "49.9%",
    "--fc": "2.83s",
    "--fz": "-0.17s",
  } as CSSProperties,
  {
    "--fx": "63.5%",
    "--fy": "80%",
    "--fd": "28.7%",
    "--fc": "1.63s",
    "--fz": "-2.12s",
  } as CSSProperties,
  {
    "--fx": "50.3%",
    "--fy": "74.4%",
    "--fd": "27.7%",
    "--fc": "1.57s",
    "--fz": "-2.99s",
  } as CSSProperties,
  {
    "--fx": "41.7%",
    "--fy": "69.7%",
    "--fd": "28%",
    "--fc": "1.58s",
    "--fz": "-1.13s",
  } as CSSProperties,
  {
    "--fx": "9.5%",
    "--fy": "90.8%",
    "--fd": "13.2%",
    "--fc": "1s",
    "--fz": "-1.48s",
  } as CSSProperties,
  {
    "--fx": "71.8%",
    "--fy": "73.5%",
    "--fd": "31.8%",
    "--fc": "1.82s",
    "--fz": "-2.62s",
  } as CSSProperties,
  {
    "--fx": "92.4%",
    "--fy": "87.9%",
    "--fd": "32.7%",
    "--fc": "1.85s",
    "--fz": "-1.96s",
  } as CSSProperties,
  {
    "--fx": "65.4%",
    "--fy": "94.1%",
    "--fd": "30.5%",
    "--fc": "1.73s",
    "--fz": "-0.28s",
  } as CSSProperties,
  {
    "--fx": "45.1%",
    "--fy": "78.4%",
    "--fd": "42.9%",
    "--fc": "2.43s",
    "--fz": "-1.51s",
  } as CSSProperties,
  {
    "--fx": "70.2%",
    "--fy": "69.4%",
    "--fd": "23.4%",
    "--fc": "1.33s",
    "--fz": "-2.23s",
  } as CSSProperties,
  {
    "--fx": "88.1%",
    "--fy": "94.4%",
    "--fd": "11.6%",
    "--fc": "1s",
    "--fz": "-1.3s",
  } as CSSProperties,
  {
    "--fx": "11.4%",
    "--fy": "93.6%",
    "--fd": "32%",
    "--fc": "1.82s",
    "--fz": "-1.56s",
  } as CSSProperties,
  {
    "--fx": "87.4%",
    "--fy": "79.5%",
    "--fd": "10.8%",
    "--fc": "1s",
    "--fz": "-0.99s",
  } as CSSProperties,
  {
    "--fx": "67.5%",
    "--fy": "73.3%",
    "--fd": "21.8%",
    "--fc": "1.23s",
    "--fz": "-1.86s",
  } as CSSProperties,
];

const PuddleRipples = ({ card }: EffectProps) => (
  <div className="tcg-vfx-flaques">
    <PremiumArt card={card} />
    {FLAQUES.map((style, i) => (
      <span key={i} className="tcg-vfx-flaques-g" style={style}>
        <i />
        <b />
        <u />
      </span>
    ))}
  </div>
);

/**
 * Lasers de scène : deux éventails de fins rayons laser qui partent du bas de l'illustration (à gauche, et à
 * droite en miroir), balaient d'un bloc vers le haut puis redescendent, et changent de couleur d'un coup ; vitesse
 * de balayage, ouverture de l'éventail et rythme des couleurs copiés d'une vraie vidéo (spectacle laser, Wikimedia
 * Commons, regardée et mesurée seulement). Carte immobile.
 */
const LASERS_SOURCES: CSSProperties[] = [
  { "--ld": "0s" } as CSSProperties,
  { "--ld": "-1.1s" } as CSSProperties,
];
const LASERS_COULEURS: CSSProperties[] = [
  { "--lr": "255, 50, 200", "--lc": "0s" } as CSSProperties,
  { "--lr": "125, 80, 255", "--lc": "-1.6s" } as CSSProperties,
];

const StageLasers = ({ card }: EffectProps) => (
  <div className="tcg-vfx-lasers">
    <PremiumArt card={card} />
    {LASERS_SOURCES.map((source, s) => (
      <div key={s} className="tcg-vfx-lasers-m">
        <div className="tcg-vfx-lasers-f" style={source}>
          {LASERS_COULEURS.map((couleur, c) => (
            <div key={c} className="tcg-vfx-lasers-c" style={couleur}>
              <i style={{ "--la": "-2deg" } as CSSProperties} />
              <i style={{ "--la": "-7deg" } as CSSProperties} />
              <i style={{ "--la": "-12deg" } as CSSProperties} />
              <i style={{ "--la": "-17deg" } as CSSProperties} />
              <i style={{ "--la": "-22deg" } as CSSProperties} />
              <i style={{ "--la": "-27deg" } as CSSProperties} />
            </div>
          ))}
        </div>
        <u />
      </div>
    ))}
  </div>
);

/**
 * Flammes : une rangée de langues de feu qui dansent au bas de l'illustration (elles s'étirent, se tassent et
 * penchent, chacune à son rythme), un bout de flamme qui se détache de chaque pointe, une lueur orange qui vacille
 * au ras du bas ; rythme, écart de hauteur et couleurs copiés d'une vraie vidéo (feu de camp, Wikimedia Commons,
 * regardée et mesurée seulement). Carte immobile.
 */
const FLAMMES: CSSProperties[] = [
  {
    "--fx": "-2.8%",
    "--fw": "19.1%",
    "--fh": "17.1%",
    "--fc": "0.72s",
    "--fz": "0.67s",
  } as CSSProperties,
  {
    "--fx": "4.6%",
    "--fw": "20.1%",
    "--fh": "23%",
    "--fc": "0.59s",
    "--fz": "0.35s",
  } as CSSProperties,
  {
    "--fx": "19%",
    "--fw": "15.1%",
    "--fh": "13.5%",
    "--fc": "0.66s",
    "--fz": "0.52s",
  } as CSSProperties,
  {
    "--fx": "28.5%",
    "--fw": "20%",
    "--fh": "24.1%",
    "--fc": "0.8s",
    "--fz": "0s",
  } as CSSProperties,
  {
    "--fx": "37.7%",
    "--fw": "14.2%",
    "--fh": "16.6%",
    "--fc": "0.59s",
    "--fz": "0.2s",
  } as CSSProperties,
  {
    "--fx": "49%",
    "--fw": "15.5%",
    "--fh": "22.1%",
    "--fc": "0.63s",
    "--fz": "0.62s",
  } as CSSProperties,
  {
    "--fx": "63%",
    "--fw": "20.7%",
    "--fh": "14%",
    "--fc": "0.6s",
    "--fz": "0.1s",
  } as CSSProperties,
  {
    "--fx": "70.9%",
    "--fw": "16.8%",
    "--fh": "21.3%",
    "--fc": "0.74s",
    "--fz": "0.46s",
  } as CSSProperties,
  {
    "--fx": "82.2%",
    "--fw": "20.6%",
    "--fh": "15.5%",
    "--fc": "0.69s",
    "--fz": "0.24s",
  } as CSSProperties,
  {
    "--fx": "92%",
    "--fw": "18.2%",
    "--fh": "22.9%",
    "--fc": "0.64s",
    "--fz": "0.02s",
  } as CSSProperties,
  {
    "--fx": "105.6%",
    "--fw": "20.7%",
    "--fh": "15.1%",
    "--fc": "0.62s",
    "--fz": "0.62s",
  } as CSSProperties,
];

const FlameTongues = ({ card }: EffectProps) => (
  <div className="tcg-vfx-flammes">
    <PremiumArt card={card} />
    <div className="tcg-vfx-flammes-lueur" />
    {FLAMMES.map((style, i) => (
      <span key={i} className="tcg-vfx-flammes-l" style={style}>
        <i />
        <b />
      </span>
    ))}
  </div>
);

/**
 * Mouettes : quelques mouettes qui planent en traversant le haut de l'illustration (deux vers la droite, deux vers
 * la gauche), ailes en « M » qui fléchissent et oiseau qui se penche lentement ; balancement, silhouette et
 * couleurs copiés d'une vraie vidéo (mouette en vol, Wikimedia Commons, regardée et mesurée seulement), vitesse
 * de traversée choisie (la caméra suivait l'oiseau). Carte immobile.
 */
const MOUETTES: CSSProperties[] = [
  { "--my": "9%", "--mw": "10%", "--mt": "12s", "--md": "-3s", "--ms": "normal" } as CSSProperties,
  {
    "--my": "17%",
    "--mw": "6.5%",
    "--mt": "15s",
    "--md": "-9s",
    "--ms": "normal",
  } as CSSProperties,
  {
    "--my": "6%",
    "--mw": "4.5%",
    "--mt": "18s",
    "--md": "-13s",
    "--ms": "reverse",
  } as CSSProperties,
  {
    "--my": "24%",
    "--mw": "3.6%",
    "--mt": "14s",
    "--md": "-6s",
    "--ms": "reverse",
  } as CSSProperties,
];

const GullsFlight = ({ card }: EffectProps) => (
  <div className="tcg-vfx-mouettes">
    <PremiumArt card={card} />
    {MOUETTES.map((style, i) => (
      <span key={i} className="tcg-vfx-mouettes-o" style={style}>
        <i />
      </span>
    ))}
  </div>
);

/**
 * Chauves-souris : des silhouettes noires qui traversent le haut de l'illustration d'un vol en zigzag (trois vers
 * la droite, trois vers la gauche), ailes qui battent vite, puis une pause hors du cadre ; vol brisé et silhouettes
 * copiés d'une vraie vidéo (chauves-souris dans un tunnel, Wikimedia Commons, regardée et mesurée seulement).
 * Carte immobile.
 */
const CHAUVES_SOURIS: { s: CSSProperties; v: number }[] = [
  { s: { "--by": "6%", "--bw": "9%", "--bt": "4.2s", "--bd": "-0.6s" } as CSSProperties, v: 1 },
  { s: { "--by": "16%", "--bw": "6%", "--bt": "5.1s", "--bd": "-2.9s" } as CSSProperties, v: 2 },
  { s: { "--by": "3%", "--bw": "4.5%", "--bt": "4.6s", "--bd": "-3.4s" } as CSSProperties, v: 1 },
  { s: { "--by": "22%", "--bw": "5%", "--bt": "5.6s", "--bd": "-0.4s" } as CSSProperties, v: 2 },
  { s: { "--by": "11%", "--bw": "3.5%", "--bt": "4.9s", "--bd": "-1.8s" } as CSSProperties, v: 1 },
  { s: { "--by": "28%", "--bw": "7%", "--bt": "6.2s", "--bd": "-4.6s" } as CSSProperties, v: 2 },
];

const BatsFlight = ({ card }: EffectProps) => (
  <div className="tcg-vfx-chauvesouris">
    <PremiumArt card={card} />
    {CHAUVES_SOURIS.map(({ s, v }, i) => (
      <span
        key={i}
        className={
          v === 2 ? "tcg-vfx-chauvesouris-o tcg-vfx-chauvesouris-2" : "tcg-vfx-chauvesouris-o"
        }
        style={s}
      >
        <i />
      </span>
    ))}
  </div>
);

/**
 * Mouches : cinq mouches qui tournent au milieu de l'illustration en lignes brisées, virages secs et brefs arrêts,
 * ailes qui papillonnent. Création libre (aucune vidéo exploitable de mouche en vol trouvée) ; rien mesuré.
 * Carte immobile.
 */
const MOUCHES: { s: CSSProperties; b: boolean }[] = [
  {
    s: {
      "--mx": "44%",
      "--my": "40%",
      "--mt": "3.1s",
      "--md": "-0.4s",
      "--ms": "normal",
    } as CSSProperties,
    b: false,
  },
  {
    s: {
      "--mx": "55%",
      "--my": "47%",
      "--mt": "3.7s",
      "--md": "-2.2s",
      "--ms": "normal",
    } as CSSProperties,
    b: true,
  },
  {
    s: {
      "--mx": "49%",
      "--my": "33%",
      "--mt": "2.8s",
      "--md": "-1.3s",
      "--ms": "reverse",
    } as CSSProperties,
    b: true,
  },
  {
    s: {
      "--mx": "38%",
      "--my": "50%",
      "--mt": "4.2s",
      "--md": "-3s",
      "--ms": "reverse",
    } as CSSProperties,
    b: false,
  },
  {
    s: {
      "--mx": "60%",
      "--my": "37%",
      "--mt": "3.4s",
      "--md": "-1.9s",
      "--ms": "alternate",
    } as CSSProperties,
    b: false,
  },
];

const BuzzingFlies = ({ card }: EffectProps) => (
  <div className="tcg-vfx-mouches">
    <PremiumArt card={card} />
    {MOUCHES.map(({ s, b }, i) => (
      <span
        key={i}
        className={b ? "tcg-vfx-mouches-o tcg-vfx-mouches-b" : "tcg-vfx-mouches-o"}
        style={s}
      >
        <i>
          <b />
        </i>
      </span>
    ))}
  </div>
);

/** Rendu de chaque effet, par clé du catalogue. */
export const VISUAL_EFFECTS: Record<string, EffectDef> = {
  holo: { render: Holo },
  eclair: { render: Lightning },
  eclat: { render: Shine },
  orbite: { render: Orbit },
  prisme: { render: Prism },
  flux: { render: Flow },
  halo: { render: Breathe },
  neon: { render: Neon },
  aurore: { render: Aurora },
  lenticulaire: { render: Lenticular },
  glitch: { render: snapStyle("glitch") },
  or: { render: snapStyle("gold") },
  aquarelle: { render: Watercolor },
  cosmos: { render: Cosmic },
  vitrail: { render: StainedGlass },
  energie: { render: LivingEnergy },
  parallaxe: { render: Parallax },
  lampe: { render: Flashlight },
  metal: { render: BrushedMetal },
  donnees: { render: DataRain },
  particules: { render: Motes },
  mirage: { render: HeatHaze },
  givre: { render: Frost },
  brume: { render: Mist },
  fumeeverte: { render: smoke("110 255 130") },
  fumeeblanche: { render: smoke("235 240 245") },
  braises: { render: Embers },
  caustiques: { render: Caustics },
  rayons: { render: GodRays },
  petales: { render: falling("petal") },
  feuilles: { render: falling("leaf") },
  ombres: { render: Shadows },
  vent: { render: Wind },
  vieuxfilm: { render: oldFilm("couleur") },
  vieuxfilmsepia: { render: oldFilm("sepia") },
  surveillance: { render: Surveillance },
  pluievitre: { render: RainOnGlass },
  filmnoir: { render: FilmNoir },
  orage: { render: Storm },
  faisceaux: { render: LightRays },
  lueurfeu: { render: Firelight },
  vhs: { render: Vhs },
  vhsusee: { render: VhsWorn },
  boum: { render: PartyLights },
  gyrophare: { render: PoliceLights },
  feuxartifice: { render: FireworksLight },
  bulles: { render: SoapBubbles },
  phare: { render: LighthouseBeam },
  etoiles: { render: TwinklingStars },
  neonpanne: { render: NeonFailure },
  poussiere: { render: SunbeamDust },
  nuagepet: { render: FartCloud },
  vapeur: { render: KitchenSteam },
  brumesol: { render: GroundFog },
  sousleau: { render: UnderwaterLight },
  embruns: { render: SeaSpray },
  lanterne: { render: SwingingLantern },
  lucioles: { render: Fireflies },
  averse: { render: Downpour },
  cascade: { render: PixelWaterfall },
  chenillard: { render: ChaserLights },
  filante: { render: ShootingStars },
  confettis: { render: ConfettiRain },
  flashs: { render: CameraFlashes },
  facettes: { render: DiscoBall },
  neige: { render: Snowfall },
  etincelles: { render: SparkSpray },
  nuages: { render: NightClouds },
  virevoltant: { render: Tumbleweed },
  flaques: { render: PuddleRipples },
  lasers: { render: StageLasers },
  flammes: { render: FlameTongues },
  mouettes: { render: GullsFlight },
  chauvesouris: { render: BatsFlight },
  mouches: { render: BuzzingFlies },
};

/**
 * Effets « lourds » (refonte, étape 8 : niveaux de détail) : ceux qui repeignent leur calque à
 * chaque image (filtre SVG animé, fusion ou masque sur une image qui bouge). Mesures de l'étape 7,
 * planche de 40 cartes avec cet effet seul (Chrome GPU / Firefox logiciel, sans effet 60 / 28-34
 * i/s) : aquarelle 60 / 17-19, glitch 60 / 11-18, mirage 43-46 / 6,5, vitrail 40-44 / 4,5,
 * énergie 38-43 / 2,1. Sur une planche, comme tout effet, ils s'arrêtent au repos (image fixe,
 * `StillCard`) ; leurs animations SVG s'arrêtent aussi hors de l'écran (`data-hors-ecran`, via
 * `watchFrozenSvg`). `data-lourd` les signale (tests de budget et de rendu).
 */
export const EFFETS_LOURDS: ReadonlySet<string> = new Set([
  "aquarelle",
  "glitch",
  "mirage",
  "vitrail",
  "energie",
  // planche du vieux film avancée par `background-position` (tcg-vfx-film-rayures)
  "vieuxfilm",
  "vieuxfilmsepia",
  // ambiance : grain (transform) et planches avancées par `background-position`
  "filmnoir",
  "pluievitre",
  "surveillance",
  // planche de la bande du bas avancée par `background-position`, copie floue en fusion
  "vhs",
  "vhsusee",
  // planche des étoiles avancée par `background-position`
  "etoiles",
  // planche de la poussière avancée par `background-position`
  "poussiere",
  // planche du gaz du pet avancée par `background-position`
  "nuagepet",
]);

/** L'effet visuel d'une carte ; rien si la clé est vide ou que son rendu n'est pas (encore) codé. */
export function VisualEffectLayer({
  effectKey,
  card,
  full = false,
  paced,
  tuning,
}: {
  effectKey: string | null | undefined;
  card: CardData;
  /** Réglages de la carte pour cet effet (curseurs de la fiche admin) ; absents : rendu par défaut. */
  tuning?: EffectTuning;
  /** Full art (sinon carte normale). */
  full?: boolean;
  /** Filtres animés par paliers (banc d'essai, étape 7) ; absent : chaque image. */
  paced?: boolean;
}) {
  const def = effectKey ? VISUAL_EFFECTS[effectKey] : undefined;
  const lourd = !!effectKey && EFFETS_LOURDS.has(effectKey);
  const ref = useRef<HTMLDivElement>(null);
  const boostRef = useRef<HTMLDivElement>(null);
  const force = tuning?.force;
  // Force au-delà de 100 % (effets non plafonnés, `effectForceMax`) : copie sans illustration.
  const boost =
    force !== undefined && force > 1 ? Math.min(force, effectForceMax(effectKey ?? "")) - 1 : 0;
  // Animations SVG (SMIL) des effets lourds : tcg.css ne peut pas les arrêter (voir EFFETS_LOURDS).
  useEffect(() => {
    if (!lourd) return;
    const stops = [ref.current, boostRef.current].flatMap((el) => (el ? [watchFrozenSvg(el)] : []));
    return () => stops.forEach((stop) => stop?.());
  }, [lourd, boost > 0]);
  const vitesse = tuning?.vitesse;
  // Vitesse réglée : toutes les animations CSS de l'effet d'un coup (`playbackRate`), y compris
  // celles qui (re)démarrent plus tard. Sans réglage : rien n'est touché.
  useEffect(() => {
    const els = [ref.current, boostRef.current].filter((el) => el !== null);
    if (vitesse === undefined || typeof els[0]?.getAnimations !== "function") return;
    const apply = () => {
      for (const el of els)
        for (const a of el.getAnimations({ subtree: true })) a.playbackRate = vitesse;
    };
    apply();
    for (const el of els) el.addEventListener("animationstart", apply);
    return () => {
      for (const el of els) {
        el.removeEventListener("animationstart", apply);
        for (const a of el.getAnimations({ subtree: true })) a.playbackRate = 1;
      }
    };
  }, [vitesse, effectKey, boost > 0]);
  if (!def) return null;
  const Effect = def.render;
  const layer = (copy: boolean) => (
    <div
      ref={copy ? boostRef : ref}
      className="tcg-vfx"
      aria-hidden
      data-effect={effectKey}
      data-lourd={lourd ? "" : undefined}
      data-boost={copy ? "" : undefined}
      // Force réglée : sous 100 %, l'effet en partie transparent sur la carte sans lui ; au-delà, la
      // copie sans illustration à l'opacité `force - 1`. Sans réglage, rien.
      style={
        copy
          ? { opacity: boost }
          : force === undefined || force >= 1
            ? undefined
            : { opacity: force }
      }
    >
      {/* Animé ; sur une planche, en pause au repos (image fixe) : voir l'en-tête. */}
      <Effect
        still={false}
        card={card}
        full={full}
        {...(paced ? { paced } : null)}
        {...(effectKey && PLACED_EFFECTS[effectKey]
          ? { sources: effectSourcesFor(tuning, full) }
          : null)}
      />
    </div>
  );
  if (!boost) return layer(false);
  return (
    <>
      {layer(false)}
      <BoostCopy.Provider value>{layer(true)}</BoostCopy.Provider>
    </>
  );
}
