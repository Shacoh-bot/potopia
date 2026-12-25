"use client";

import { buttonClasses, cx } from "@app/ui";
import Link from "next/link";
import { useState } from "react";
import styles from "./BanniereNoel.module.css";

/*
 * Bannière de Noël en haut des pages membres (au-dessus de l'en-tête : le reste du site est simplement
 * décalé vers le bas). Le layout décide côté serveur si elle s'affiche (lib/banniere-noel.ts : fin de
 * l'event, choix « fermer » du membre). Texte en HTML par-dessus le fond ; le fond est une illustration
 * (public/event/noel-2026/banniere-large.webp et banniere-mobile.webp) posée sur un dégradé de nuit
 * bleu/violet, qui reste seul tant que l'image manque. Neige légère, coupée par « réduire les animations ».
 */

/** Images du fond : large (2400×300) à partir de 640 px de large, mobile (1200×360) en dessous. */
const IMAGE_LARGE = "/event/noel-2026/banniere-large.webp";
const IMAGE_MOBILE = "/event/noel-2026/banniere-mobile.webp";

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
          <source media="(max-width: 639px)" srcSet={IMAGE_MOBILE} type="image/webp" />
          <img
            src={IMAGE_LARGE}
            alt=""
            className={styles.fond}
            decoding="async"
            onError={() => setImage(false)}
          />
        </picture>
      ) : null}
      <div aria-hidden className={styles.neige} />
      <div className={styles.contenu}>
        <div className="min-w-0 flex-1">
          <h2 className={styles.titre}>Joyeux Noël !</h2>
          <p className={styles.ligne}>
            2 boosters à gagner sur <span className="whitespace-nowrap">HO! HO! HOP!</span>
            <span className={styles.tiret}> — </span>
            <span className="whitespace-nowrap">jusqu&apos;au 2 janvier</span>
          </p>
        </div>
        <Link
          href="/traineau"
          className={buttonClasses({ className: cx("shrink-0 px-5 sm:px-6", styles.jouer) })}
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
