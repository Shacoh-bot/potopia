/**
 * Survol net (05/12) : une carte inclinée en 3D (`perspective` + `rotateX/Y`, `.tcg-tilt`) est
 * rastérisée par Firefox et Chrome à 1 pixel par pixel CSS, sans tenir compte de la densité de
 * l'écran : sur un écran à 125-150 %, l'illustration devenait floue dès qu'on survolait la carte
 * (netteté divisée par 6 dans Firefox à 150 %, même à 0,01° d'inclinaison). Pendant le survol, la
 * carte passe donc en « double résolution » (`data-net`, tcg.css) : son contenu est agrandi
 * (`zoom: 2`), rastérisé à 2 pixels par pixel CSS, puis réduit de moitié dans la transformation.
 * Même géométrie, même inclinaison. La boîte passe au double de sa taille (réduite de moitié par la
 * transformation, elle recouvre exactement la carte : `getBoundingClientRect`, observateurs et
 * ombre restent justes), avec des marges négatives qui lui gardent sa place : la page ne bouge pas.
 * À la sortie, la carte revient à plat (transition de tcg.css) avant de quitter ce mode.
 */

/** Durée du retour à plat (`.tcg-tilt`, transition de 0,45 s) + marge. */
export const NET_SETTLE_MS = 520;

/** Le strict nécessaire d'un élément, pour tester sans DOM. */
export interface NetElement {
  dataset: DOMStringMap;
  offsetWidth: number;
  offsetHeight: number;
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty" | "getPropertyValue">;
}

/**
 * Passe la carte en double résolution, si elle s'incline vraiment ici (`transform` calculé ≠
 * `none` : pas en mouvement réduit, pas dans une planche figée ni le banc « sans inclinaison »).
 */
export function enterNet(el: NetElement, computedTransform: string): void {
  if ("net" in el.dataset || computedTransform === "none") return;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  el.style.setProperty("width", `${w * 2}px`);
  el.style.setProperty("height", `${h * 2}px`);
  el.style.setProperty("margin-right", `${-w}px`);
  el.style.setProperty("margin-bottom", `${-h}px`);
  // Arrondi (posé par <Tilt>) doublé lui aussi : réduit de moitié, il reste celui de la carte.
  const radius = el.style.getPropertyValue("border-radius");
  el.dataset.netRadius = radius;
  if (radius) el.style.setProperty("border-radius", `calc(${radius} * 2)`);
  // Bascule sans transition : la transformation change de forme (réduction de moitié du contenu
  // agrandi), le rendu, lui, est le même.
  el.style.setProperty("transition", "none");
  el.dataset.net = "";
  void el.offsetWidth;
  el.style.removeProperty("transition");
}

/** Quitte la double résolution (carte revenue à plat), sans transition. */
export function exitNet(el: NetElement): void {
  if (!("net" in el.dataset)) return;
  el.style.setProperty("transition", "none");
  delete el.dataset.net;
  for (const p of ["width", "height", "margin-right", "margin-bottom"]) el.style.removeProperty(p);
  const radius = el.dataset.netRadius;
  delete el.dataset.netRadius;
  if (radius) el.style.setProperty("border-radius", radius);
  void el.offsetWidth;
  el.style.removeProperty("transition");
}
