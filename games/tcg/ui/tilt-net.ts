/**
 * Résolution exacte des cartes (05/12, revue le 12/12). Une carte inclinée en 3D (`perspective` +
 * `rotateX/Y`, `.tcg-tilt`) est rastérisée par Firefox et Chrome à 1 pixel par pixel CSS de son
 * calque, puis mise à l'échelle par la carte graphique : sur un écran à 125-150 %, elle devenait
 * floue (agrandie) ; dans une planche réduite (Potodex, ×0,73), crénelée (réduite sans lissage).
 * La carte passe donc en `data-net` (tcg.css) : boîte et contenu agrandis de --net (`netFactor` :
 * la densité de l'écran), réduits d'autant dans la transformation. Même géométrie, même
 * inclinaison, et un calque à la densité de l'écran : au survol, même rendu qu'au repos (avant le 12/12 : ×2 fixe, et seulement au survol, d'où un saut de netteté). Des
 * marges gardent sa place à la carte : la page ne bouge pas. Posé dès l'affichage (<Tilt>) ; une
 * carte cachée à ce moment-là (boîte nulle) y passe à son premier survol.
 */

/**
 * Facteur --net, mesuré le 12/12 (Potodex, écrans 100 % et 150 % ; netteté repos ≈ survol, ni flou ni
 * crénelé) : Chrome, la densité de l'écran ; Firefox, la densité arrondie à l'entier supérieur (un
 * facteur non entier y rendait la carte floue au survol, ex. 1,5). La densité × l'échelle des parents
 * rendait la carte floue dans les deux navigateurs (calque déjà mis à l'échelle de la page).
 */
export function netFactor(dpr: number, gecko: boolean): number {
  if (!(dpr > 0)) return 0;
  const f = gecko ? Math.ceil(dpr - 0.05) : Math.round(dpr * 100) / 100;
  return Math.min(4, Math.max(1, f));
}

/** Le strict nécessaire d'un élément, pour tester sans DOM. */
export interface NetElement {
  dataset: DOMStringMap;
  offsetWidth: number;
  offsetHeight: number;
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty" | "getPropertyValue">;
}

/**
 * Passe la carte en résolution exacte (`factor`, voir `netFactor` ; 0 = jamais : mouvement réduit),
 * si elle est affichée (boîte non nulle).
 */
export function enterNet(el: NetElement, factor: number): void {
  if ("net" in el.dataset || !(factor > 0)) return;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  el.style.setProperty("--net", String(factor));
  el.style.setProperty("width", `${w * factor}px`);
  el.style.setProperty("height", `${h * factor}px`);
  el.style.setProperty("margin-right", `${w - w * factor}px`);
  el.style.setProperty("margin-bottom", `${h - h * factor}px`);
  // Arrondi (posé par <Tilt>) agrandi lui aussi : réduit d'autant, il reste celui de la carte.
  const radius = el.style.getPropertyValue("border-radius");
  el.dataset.netRadius = radius;
  if (radius) el.style.setProperty("border-radius", `calc(${radius} * ${factor})`);
  // Bascule sans transition : la transformation change de forme, le rendu, lui, est le même.
  el.style.setProperty("transition", "none");
  el.dataset.net = "";
  void el.offsetWidth;
  el.style.removeProperty("transition");
}
