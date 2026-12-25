"use client";

import { buttonClasses, cx } from "@app/ui";
import Link from "next/link";
import { useState } from "react";
import styles from "./BanniereNoel.module.css";

/*
 * Bannière de Noël en haut des pages membres (au-dessus de l'en-tête : le reste du site est simplement
 * décalé vers le bas). Le layout décide côté serveur si elle s'affiche (lib/banniere-noel.ts : fin de
 * l'event, choix « fermer » du membre). Texte en HTML par-dessus l'illustration (sans texte) : titre et
 * ligne dans la zone calme du centre-gauche, bouton loin du traîneau qui file à droite (juste après le
 * texte sur grand écran, contre le bord droit sur mobile). Un voile sombre à gauche garde le texte
 * lisible. Neige légère, coupée par « réduire les animations ».
 */

/** Fond large (2400×300 et 1200×150) à partir de 1024 px de large, mobile (1200×360 et 600×180) en dessous. */
const DOSSIER = "/event/noel-2026";
const BANNIERE_NOEL_IMAGES = {
  large: [`${DOSSIER}/banniere-large-1x.webp 1200w`, `${DOSSIER}/banniere-large.webp 2400w`],
  mobile: [`${DOSSIER}/banniere-mobile-1x.webp 600w`, `${DOSSIER}/banniere-mobile.webp 1200w`],
};

export function BanniereNoel({ fin, cookie }: { fin: string; cookie: string }) {
  const [ouverte, setOuverte] = useState(true);
  const [image, setImage] = useState(true);

  if (!ouverte) return null;

  const fermer = () => {
    // Choix gardé dans le navigateur jusqu'à la fin de l'event ; le serveur le lit au prochain chargement.
    document.cookie = `${cookie}=ferme; path=/; expires=${new Date(fin).toUTCString()}; samesite=lax`;
    setOuverte(false);
  };

  return (
    <section aria-label="Joyeux Noël" className={styles.banniere}>
      {image ? (
        <picture>
          <source
            media="(min-width: 1024px)"
            srcSet={BANNIERE_NOEL_IMAGES.large.join(", ")}
            sizes="100vw"
            type="image/webp"
          />
          <img
            src={`${DOSSIER}/banniere-mobile.webp`}
            srcSet={BANNIERE_NOEL_IMAGES.mobile.join(", ")}
            sizes="100vw"
            alt=""
            className={styles.fond}
            decoding="async"
            fetchPriority="high"
            onError={() => setImage(false)}
          />
        </picture>
      ) : null}
      <div aria-hidden className={styles.voile} />
      <div aria-hidden className={styles.neige} />
      <div className={styles.contenu}>
        <div className={styles.texte}>
          <h2 className={styles.titre}>Joyeux Noël !</h2>
          <p className={styles.ligne}>
            2 boosters à gagner sur <span className="whitespace-nowrap">HO! HO! HOP!</span>
            <span className={styles.tiret}> — </span>
            <span className={styles.date}>jusqu&apos;au 2 janvier</span>
          </p>
        </div>
        <Link
          href="/traineau"
          className={buttonClasses({ className: cx("shrink-0", styles.jouer) })}
        >
          Jouer
        </Link>
      </div>
      <button
        type="button"
        onClick={fermer}
        aria-label="Fermer la bannière de Noël"
        title="Fermer"
        className={styles.fermer}
      >
        ×
      </button>
    </section>
  );
}
