/*
 * Fond de la bannière de Noël (components/BanniereNoel.tsx), à part de lib/banniere-noel.ts pour ne pas
 * tirer @app/traineau dans le code du navigateur. Le titre « JOYEUX NOËL ! » fait partie de l'image.
 *
 * Trois images, en WebP 2x et 1x, choisies selon le ratio du cadre :
 * - mobile 1200×500 (12:5), écran de moins de 900 px ;
 * - large 2400×400 (6:1, v2), tant que le cadre est à 6:1 (de 900 à 1130 px d'écran, 140 à 180 px de haut) ;
 * - ultra 5600×400 (14:1, v3) au-delà, quand le cadre est plus large que 6:1 (180 px de haut).
 *   L'image v3 est la v2 prolongée sur les côtés : elle remplit toute la largeur (`cover`), seuls ses
 *   bords sortent du cadre, le titre et Garnet restent visibles (test/banniere-noel.test.ts).
 */

/** À partir de cette largeur d'écran : fond large (6:1) ; en dessous : fond mobile (12:5). Même valeur dans le CSS. */
export const BANNIERE_NOEL_MEDIA_LARGE = "(min-width: 900px)";

/**
 * À partir de cette largeur d'écran : fond ultra (14:1). Le cadre (l'écran moins 48 px de marges et 2 px de bordure) fait
 * alors 1081 px et plus (1 px de bordure de chaque côté) : plus large que 6:1 à 180 px de haut. Même valeur dans le CSS.
 */
export const BANNIERE_NOEL_MEDIA_ULTRA = "(min-width: 1131px)";

export const BANNIERE_NOEL_DOSSIER = "/event/noel-2026";

export const BANNIERE_NOEL_IMAGES = {
  ultra: [
    `${BANNIERE_NOEL_DOSSIER}/banniere-v3-ultra-1x.webp 2800w`,
    `${BANNIERE_NOEL_DOSSIER}/banniere-v3-ultra.webp 5600w`,
  ],
  large: [
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-large-1x.webp 1200w`,
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-large.webp 2400w`,
  ],
  mobile: [
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-mobile-1x.webp 600w`,
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-mobile.webp 1200w`,
  ],
};

/**
 * Repères mesurés sur les images, en fraction de leur largeur (0 = bord gauche, 1 = bord droit) : ce qui
 * ne doit jamais sortir du cadre (Garnet sur son traîneau, le titre) et, sur l'image ultra, le bord droit
 * du sapin et la zone calme où se pose le panneau « 2 boosters / Jouer » (avant les cadeaux du bord droit).
 *
 * ultra : mesurés sur banniere-v3-ultra.png (5600×400) : traîneau de Garnet dès x = 1655 px, « ! » du
 * titre jusqu'à 3410 px, sapin et cadeaux du centre jusqu'à 3955 px ; zone calme jusqu'à 5150 px, avant
 * le petit sapin (5170 px) et les cadeaux du bord droit (5275 px). Le CSS en reprend deux : `--ultra-pos`
 * (cadrage) et `--calme-fin` (= calme[1]) ; le test vérifie le cadrage avec ces valeurs.
 */
export const BANNIERE_NOEL_REPERES = {
  large: { garnet: [0.015, 0.22], titre: [0.21, 0.77] },
  ultra: {
    garnet: [0.295, 0.38],
    titre: [0.376, 0.609],
    sapin: 0.707,
    calme: [0.707, 0.92],
    cadeauxDroite: 0.942,
  },
} as const;
