/**
 * Effet « Givre » (clé `givre`, place `frame`), refait le 12/12/2026 (choix de l'utilisateur :
 * proposition C « Buée qui gèle », remplace les cristaux des coins qui grossissaient et rétrécissaient).
 * Un voile grenu de vitre givrée couvre les bords, des gouttelettes gelées s'y accrochent et un front
 * de gel en fait le tour (il éclaire les gouttelettes segment par segment) ; au survol, le pointeur
 * essuie la vitre (trou net dans le voile, lu sur --mx/--my posées par Tilt.tsx).
 * Rien ne bouge la carte, le cadre ni le texte ; pas de vraie 3D ; la boucle est sans couture
 * (l'opacité finit comme elle commence). Coût : le voile et les gouttelettes avec leur lueur sont
 * peints une fois ; seuls 12 calques sans filtre changent d'opacité (animation composée).
 * Référence observée : vidéo Wikimedia Commons « Controlling condensation and frost growth with
 * chemical micropatterns » (Sci. Rep. 19131, film S12) : le gel avance depuis le bord en sautant de
 * gouttelette en gouttelette.
 */
const CW = 300;
const CH = 420;

/** Hasard reproductible (mulberry32) : même givre à chaque rendu, serveur compris. */
function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (n: number) => n.toFixed(1);

/** Nombre de segments du bord éclairés tour à tour par le front de gel. */
export const FROST_GROUPS = 12;

/** Gouttelettes gelées le long du bord (denses contre le cadre), rangées par segment du tour de carte. */
const DROPS = (() => {
  const r = rng(4242);
  const groups: string[][] = Array.from({ length: FROST_GROUPS }, () => []);
  for (let i = 0; i < 260; i++) {
    const per = r() * 2 * (CW + CH);
    const d = Math.min(40, -Math.log(1 - r()) * 12);
    let x: number;
    let y: number;
    if (per < CW) [x, y] = [per, d];
    else if (per < CW + CH) [x, y] = [CW - d, per - CW];
    else if (per < 2 * CW + CH) [x, y] = [2 * CW + CH - per, CH - d];
    else [x, y] = [d, 2 * (CW + CH) - per];
    const rr = 1 + r() * 2.6 * (1 - d / 55);
    groups[Math.floor((per / (2 * (CW + CH))) * FROST_GROUPS)]?.push(
      `M${f1(x - rr)} ${f1(y)}a${f1(rr)} ${f1(rr)} 0 1 0 ${f1(2 * rr)} 0a${f1(rr)} ${f1(rr)} 0 1 0 ${f1(-2 * rr)} 0`,
    );
  }
  return groups.map((g) => g.join(""));
})();
const ALL_DROPS = DROPS.join("");

/** Grain de vitre givrée : turbulence FIXE rendue une fois comme image (aucune fréquence animée). */
const GRAIN =
  'url("data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='150' height='150'><filter id='g'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='5' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.9  0 0 0 0 0.97  0 0 0 0 1  0 0 0 2.4 -0.6'/></filter><rect width='150' height='150' filter='url(%23g)'/></svg>`,
  ).replace(/%2523/g, "%23") +
  '")';

/** Givre : buée qui gèle au bord de la carte, front de gel qui fait le tour ; le survol essuie la vitre. */
export const Frost = () => (
  <div className="tcg-vfx-buee">
    <div className="tcg-vfx-buee-veil" style={{ backgroundImage: GRAIN }} />
    <svg className="tcg-vfx-buee-drops" viewBox={`0 0 ${CW} ${CH}`}>
      <path d={ALL_DROPS} />
    </svg>
    {DROPS.map((d, i) => (
      <svg
        key={i}
        className="tcg-vfx-buee-front"
        viewBox={`0 0 ${CW} ${CH}`}
        style={{ animationDelay: `${(-i / FROST_GROUPS) * 6}s` }}
      >
        <path d={d} />
      </svg>
    ))}
  </div>
);
