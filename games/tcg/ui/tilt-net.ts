/**
 * Survol net (05/12) : une carte inclinée en 3D (`perspective` + `rotateX/Y`, `.tcg-tilt`) est
 * rastérisée par Firefox et Chrome à 1 pixel par pixel CSS, sans tenir compte de la densité de
 * l'écran : sur un écran à 125-150 %, l'illustration devenait floue dès qu'on survolait la carte
 * (netteté divisée par 6 dans Firefox à 150 %, même à 0,01° d'inclinaison). Pendant le survol, la
 * carte passe donc en « double résolution » (`data-net`, tcg.css) : son contenu est agrandi
 * (`zoom: 2`), rastérisé à 2 pixels par pixel CSS, puis réduit de moitié dans la transformation.
 * Même géométrie, même inclinaison ; la boîte est figée à sa taille pour que la page ne bouge pas.
 * À la sortie, la carte revient à plat (transition de tcg.css) avant de quitter ce mode.
 */

/** Durée du retour à plat (`.tcg-tilt`, transition de 0,45 s) + marge. */
export const NET_SETTLE_MS = 520;

/** Le strict nécessaire d'un élément, pour tester sans DOM. */
export interface NetElement {
  dataset: DOMStringMap;
  offsetWidth: number;
  offsetHeight: number;
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">;
}

/**
 * Passe la carte en double résolution, si elle s'incline vraiment ici (`transform` calculé ≠
 * `none` : pas en mouvement réduit, pas dans une planche figée ni le banc « sans inclinaison »).
 */
export function enterNet(el: NetElement, computedTransform: string): void {
  if ("net" in el.dataset || computedTransform === "none") return;
  el.style.setProperty("width", `${el.offsetWidth}px`);
  el.style.setProperty("height", `${el.offsetHeight}px`);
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
  el.style.removeProperty("width");
  el.style.removeProperty("height");
  void el.offsetWidth;
  el.style.removeProperty("transition");
}
