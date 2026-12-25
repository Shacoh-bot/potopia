"use client";

import { buttonClasses, cx } from "@app/ui";
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  BANNIERE_NOEL_DOSSIER as DOSSIER,
  BANNIERE_NOEL_IMAGES,
  BANNIERE_NOEL_MEDIA_LARGE,
  BANNIERE_NOEL_MEDIA_ULTRA,
} from "@/lib/banniere-noel-fond";
import styles from "./BanniereNoel.module.css";

/*
 * Bannière de Noël des pages membres, sous l'en-tête et au-dessus du contenu, dans un cadre arrondi
 * comme les autres blocs du site (`theme-frame`). Le layout décide côté serveur si elle s'affiche
 * (lib/banniere-noel.ts : fin de l'event, choix « fermer » du membre).
 *
 * Fond : l'illustration, dont le titre « JOYEUX NOËL ! » fait partie de l'image (lib/banniere-noel-fond.ts).
 * Sur PC elle remplit toute la largeur du cadre : 6:1 (v2) quand le cadre est à 6:1, 14:1 (v3, la même
 * prolongée sur les côtés) quand il est plus large, en `cover` ; seuls les bords de l'image sortent du
 * cadre, jamais le titre ni Garnet. Sur téléphone (12:5), l'image est entière (`contain`) ; sur une
 * tablette, plus large qu'elle, une copie floutée remplit les côtés.
 *
 * La ligne et le bouton « Jouer » : dans une bande fine sous l'image, ou, sur un cadre d'au moins
 * 1360 px (écran de 1440 px, bordure et barre de défilement comprises), dans un panneau posé sur la zone calme de droite de l'image v3, après
 * le sapin. Rien ne cache le titre.
 *
 * Toute la bannière est un seul lien vers /traineau (le « bouton » Jouer n'en est que l'habillage) ;
 * la croix de fermeture est un vrai bouton à côté du lien, pas dedans.
 *
 * Pas de neige animée par-dessus : essayée (flocons en profondeur, lueurs des guirlandes), elle se
 * perdait dans une illustration déjà pleine d'étincelles et ne faisait que du bruit sur les côtés.
 */

function Fond({
  className,
  onError,
  imageRef,
}: {
  className?: string;
  onError?: () => void;
  imageRef?: RefObject<HTMLImageElement | null>;
}) {
  return (
    <picture>
      <source
        media={BANNIERE_NOEL_MEDIA_ULTRA}
        srcSet={BANNIERE_NOEL_IMAGES.ultra.join(", ")}
        // l'image ultra est affichée sur 14 × 180 px (`cover`), plus large que le cadre
        sizes="2520px"
        type="image/webp"
      />
      <source
        media={BANNIERE_NOEL_MEDIA_LARGE}
        srcSet={BANNIERE_NOEL_IMAGES.large.join(", ")}
        sizes="min(1080px, 100vw)"
        type="image/webp"
      />
      <img
        ref={imageRef}
        src={`${DOSSIER}/banniere-v2-mobile.webp`}
        srcSet={BANNIERE_NOEL_IMAGES.mobile.join(", ")}
        sizes="calc(100vw - 32px)"
        alt=""
        className={className}
        decoding="async"
        onError={onError}
      />
    </picture>
  );
}

export function BanniereNoel({ fin, cookie }: { fin: string; cookie: string }) {
  const [ouverte, setOuverte] = useState(true);
  const [image, setImage] = useState(true);
  const imageRef = useRef<HTMLImageElement>(null);

  // Image en erreur avant l'hydratation : `onError` n'a pas pu la voir passer.
  useEffect(() => {
    const img = imageRef.current;
    if (img?.complete && img.naturalWidth === 0) setImage(false);
  }, []);

  if (!ouverte) return null;

  const fermer = () => {
    // Choix gardé dans le navigateur jusqu'à la fin de l'event ; le serveur le lit au prochain chargement.
    document.cookie = `${cookie}=ferme; path=/; expires=${new Date(fin).toUTCString()}; samesite=lax`;
    setOuverte(false);
  };

  return (
    // même marge que le contenu en dessous (px-4 / lg:px-6), 24 px au-dessus et au-dessous
    <div className="px-4 pt-6 lg:px-6">
      <section
        aria-label="Event de Noël"
        className={cx("theme-frame rounded-theme", styles.conteneur)}
      >
        <div className={styles.cadre}>
          {image ? (
            <span aria-hidden className={styles.flou}>
              <Fond className={styles.flouImage} />
            </span>
          ) : null}
          <Link
            href="/traineau"
            aria-label="Joyeux Noël ! 2 boosters à gagner sur HO! HO! HOP! jusqu'au 2 janvier : jouer"
            className={styles.lien}
          >
            <span className={styles.media}>
              <span className={styles.scene}>
                {image ? (
                  <Fond
                    className={styles.image}
                    imageRef={imageRef}
                    onError={() => setImage(false)}
                  />
                ) : (
                  // sans illustration (pas encore là, ou en erreur) : le titre en texte
                  <span className={styles.titreSecours}>Joyeux Noël !</span>
                )}
              </span>
            </span>
            <span className={styles.appel}>
              <span className={styles.ligne}>
                2 boosters à gagner sur <span className="whitespace-nowrap">HO! HO! HOP!</span>
                <span className={styles.tiret}> — </span>
                <span className={styles.date}>jusqu&apos;au 2 janvier</span>
              </span>
              <span className={buttonClasses({ className: cx("shrink-0", styles.jouer) })}>
                Jouer
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={fermer}
            aria-label="Fermer la bannière de Noël"
            title="Fermer"
            className={styles.fermer}
          >
            ×
          </button>
        </div>
      </section>
    </div>
  );
}
