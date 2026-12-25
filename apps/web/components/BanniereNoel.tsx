"use client";

import { buttonClasses, cx } from "@app/ui";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import {
  BANNIERE_NOEL_DOSSIER as DOSSIER,
  BANNIERE_NOEL_IMAGES,
  BANNIERE_NOEL_MEDIA_LARGE,
} from "@/lib/banniere-noel-fond";
import styles from "./BanniereNoel.module.css";

/*
 * Bannière de Noël des pages membres, sous l'en-tête et au-dessus du contenu, dans un cadre arrondi
 * comme les autres blocs du site (`theme-frame`). Le layout décide côté serveur si elle s'affiche
 * (lib/banniere-noel.ts : fin de l'event, choix « fermer » du membre).
 *
 * Fond : l'illustration v2, dont le titre « JOYEUX NOËL ! » fait partie de l'image (6:1 sur grand
 * écran, 12:5 sur téléphone). Elle est montrée en entier (`object-fit: contain` dans une « scène » au
 * ratio de l'image) : jamais déformée ni rognée. Quand le cadre est plus large que l'image, une copie
 * floutée de la même image remplit les côtés. Par-dessus, à droite : une ligne et le bouton « Jouer ».
 *
 * Toute la bannière est un seul lien vers /traineau (le « bouton » Jouer n'en est que l'habillage) ;
 * la croix de fermeture est un vrai bouton à côté du lien, pas dedans. Neige (flocons de tailles
 * variées, chute lente avec dérive et balancement, en profondeur) et lueurs des guirlandes : coupées
 * par « réduire les animations ».
 */

/** Hasard reproductible : les mêmes flocons côté serveur et côté navigateur (pas d'écart à l'hydratation). */
function hasardFixe(graine: number) {
  let etat = graine;
  return () => {
    etat = (etat * 1103515245 + 12345) % 2147483648;
    return etat / 2147483648;
  };
}

const arrondi = (n: number) => Math.round(n * 100) / 100;

/* Trois plans : au fond, petits, flous, lents et pâles ; devant, gros, nets et plus rapides. */
const PLANS = [
  { taille: 2, ecart: 1.5, duree: 15, flou: 1.2, opacite: 0.45 },
  { taille: 3.5, ecart: 2, duree: 11, flou: 0.5, opacite: 0.7 },
  { taille: 6, ecart: 3, duree: 8, flou: 0, opacite: 0.9 },
] as const;

const FLOCONS = (() => {
  const hasard = hasardFixe(2026);
  return Array.from({ length: 34 }, (_, i) => {
    const plan = PLANS[i % 3] ?? PLANS[0];
    return {
      "--x": `${arrondi(hasard() * 100)}%`,
      "--t": `${arrondi(plan.taille + hasard() * plan.ecart)}px`,
      "--d": `${arrondi(plan.duree + hasard() * 5)}s`,
      "--delai": `${arrondi(-hasard() * 20)}s`,
      "--derive": `${arrondi((hasard() - 0.5) * 70)}px`,
      "--b": `${arrondi(4 + hasard() * 10)}px`,
      "--flou": `${plan.flou}px`,
      "--o": plan.opacite,
    } as CSSProperties;
  });
})();

/* Lueurs des guirlandes : petites lumières colorées qui clignotent doucement le long du haut de la
   scène, en léger feston. À recaler sur les guirlandes de l'illustration. */
const COULEURS = ["#ffd166", "#ff4d6d", "#4ade80", "#38bdf8", "#f472b6", "#c084fc"];
const LUEURS = Array.from({ length: 16 }, (_, i) => {
  const feston = Math.abs(Math.sin((i * Math.PI) / 4));
  return {
    "--x": `${arrondi(3 + i * 6.25)}%`,
    "--y": `${arrondi(5 + feston * 9)}%`,
    "--c": COULEURS[i % COULEURS.length],
    "--d": `${arrondi(2.2 + (i % 5) * 0.45)}s`,
    "--delai": `${arrondi(-(i * 0.7) % 3)}s`,
  } as CSSProperties;
});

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
        media={BANNIERE_NOEL_MEDIA_LARGE}
        srcSet={BANNIERE_NOEL_IMAGES.large.join(", ")}
        sizes="min(1080px, 100vw)"
        type="image/webp"
      />
      <img
        src={`${DOSSIER}/banniere-v2-mobile.webp`}
        srcSet={BANNIERE_NOEL_IMAGES.mobile.join(", ")}
        sizes="calc(100vw - 32px)"
        ref={imageRef}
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
              <span aria-hidden className={styles.lueurs}>
                {LUEURS.map((style, i) => (
                  <span key={i} className={styles.lueur} style={style} />
                ))}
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
            </span>
            <span aria-hidden className={styles.neige}>
              {FLOCONS.map((style, i) => (
                <span key={i} className={styles.flocon} style={style} />
              ))}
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
