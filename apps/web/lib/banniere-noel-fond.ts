/*
 * Fond de la bannière de Noël v2 (components/BanniereNoel.tsx), à part de lib/banniere-noel.ts pour
 * ne pas tirer @app/traineau dans le code du navigateur. Le titre « JOYEUX NOËL ! » fait partie de
 * l'image : large 2400×400 (6:1), mobile 1200×500 (12:5), en WebP 2x et 1x.
 */

/** À partir de cette largeur d'écran : fond large (6:1) ; en dessous : fond mobile (12:5). Même valeur dans le CSS. */
export const BANNIERE_NOEL_MEDIA_LARGE = "(min-width: 900px)";

export const BANNIERE_NOEL_DOSSIER = "/event/noel-2026";

export const BANNIERE_NOEL_IMAGES = {
  large: [
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-large-1x.webp 1200w`,
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-large.webp 2400w`,
  ],
  mobile: [
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-mobile-1x.webp 600w`,
    `${BANNIERE_NOEL_DOSSIER}/banniere-v2-mobile.webp 1200w`,
  ],
};
