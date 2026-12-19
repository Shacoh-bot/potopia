"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { watchOffscreen } from "./offscreen-pause";
import { watchStillHover } from "./still-hover";
import { enterNet, netFactor } from "./tilt-net";

/** Firefox (moteur Gecko) : facteur de résolution entier (tilt-net.ts). */
const GECKO = () => typeof CSS !== "undefined" && CSS.supports("-moz-appearance", "none");

/**
 * Carte qui s'incline vers le pointeur, avec reflet et holo qui suivent (classes de tcg.css).
 * Les effets lisent --mx/--my (%), --x (0 à 1), --rx/--ry et --mr, posées ici sans re-rendu React.
 * --mr : distance du pointeur au coin le plus loin, en diagonales de la carte (0,5 à 1) ; un
 * effet qui suit le pointeur s'en sert pour garder le rayon « farthest-corner » d'un dégradé
 * déplacé par `translate`/`scale` (holo, tcg.css), sans repeindre.
 * Dans une carte figée (planche), elle suit le survol de son parent (`watchStillHover`) et pose
 * `data-live` sur la carte : tcg.css lui rend alors 3D, reflet et animations.
 */
/*
 * Ouverture des boosters (règle de l'utilisateur, 19/12) : les effets des cartes tournent tout
 * seuls, sans souris ni doigt. Dans la face d'une carte de l'ouverture (`AUTO_HOST`) seulement, un
 * pointeur fictif parcourt lentement la carte (courbe de Lissajous) ; un vrai pointeur reprend la
 * main tant qu'il est sur la carte. Une seule boucle d'images pour toutes les cartes ; rien hors de
 * l'écran, onglet caché ou en mouvement réduit. Ailleurs (Potodex, inventaire, carte agrandie…),
 * rien ne change.
 */
const AUTO_HOST = ".tcg-opening-face";
const autoSteps = new Set<(t: number) => void>();
let autoFrame = 0;

function autoTick(t: number) {
  for (const step of autoSteps) step(t);
  autoFrame = autoSteps.size ? requestAnimationFrame(autoTick) : 0;
}

function startAuto(step: (t: number) => void): () => void {
  autoSteps.add(step);
  if (!autoFrame) autoFrame = requestAnimationFrame(autoTick);
  return () => {
    autoSteps.delete(step);
    if (!autoSteps.size && autoFrame) {
      cancelAnimationFrame(autoFrame);
      autoFrame = 0;
    }
  };
}

/** Variables lues par les effets pour un pointeur en (x, y), de 0 à 1, sur une carte w × h. */
function setPointerVars(el: HTMLElement, x: number, y: number, w: number, h: number) {
  el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
  el.style.setProperty("--x", x.toFixed(3));
  el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  el.style.setProperty("--ry", `${((x - 0.5) * 18).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${((0.5 - y) * 18).toFixed(2)}deg`);
  const far = Math.hypot(Math.max(x, 1 - x) * w, Math.max(y, 1 - y) * h);
  el.style.setProperty("--mr", (far / Math.hypot(w, h)).toFixed(4));
  if (!("active" in el.dataset)) el.dataset.active = "";
}

export function Tilt({
  children,
  radius,
  style,
}: {
  children: ReactNode;
  radius: number;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Un seul calcul par image : un pointeur envoie souvent bien plus de 60 mouvements par seconde
  // (Firefox ne les regroupe pas), et chaque écriture de variable recalcule tout le sous-arbre.
  const frame = useRef(0);
  const last = useRef<{ clientX: number; clientY: number } | null>(null);
  // Boîte lue une fois par survol (pas à chaque mouvement) ; oubliée à la sortie.
  const rect = useRef<DOMRect | null>(null);

  function apply() {
    frame.current = 0;
    const el = ref.current;
    const e = last.current;
    if (!el || !e) return;
    const r = (rect.current ??= el.getBoundingClientRect());
    // Déjà en résolution exacte depuis l'affichage, sauf carte cachée à ce moment-là (tilt-net.ts).
    if (getComputedStyle(el).transform !== "none")
      enterNet(el, netFactor(devicePixelRatio, GECKO()));
    // Bornés : une carte vue de profil (en plein retournement) est très étroite à l'écran, et
    // l'angle calculé deviendrait énorme.
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1)));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / (r.height || 1)));
    setPointerVars(el, x, y, el.offsetWidth || 1, el.offsetHeight || 1);
  }

  function move(e: { clientX: number; clientY: number }) {
    last.current = { clientX: e.clientX, clientY: e.clientY };
    if (!frame.current) frame.current = requestAnimationFrame(apply);
  }

  function leave() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    last.current = null;
    rect.current = null;
    const el = ref.current;
    if (!el) return;
    for (const v of ["--mx", "--my", "--x", "--rx", "--ry", "--mr"]) el.style.removeProperty(v);
    delete el.dataset.active;
  }

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const card = el.closest<HTMLElement>(".tcg-still");
    return (
      watchStillHover(el, {
        enter: () => card && (card.dataset.live = ""),
        move,
        leave: () => {
          leave();
          if (card) delete card.dataset.live;
        },
      }) ?? undefined
    );
  }, []);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
    },
    [],
  );
  // Résolution exacte dès l'affichage, au repos comme au survol (tilt-net.ts) : aucun saut de
  // netteté quand la souris arrive. Pas en mouvement réduit (la carte ne s'incline jamais).
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    enterNet(el, netFactor(devicePixelRatio, GECKO()));
  }, []);
  // Ouverture des boosters : effets en mouvement sans pointeur (voir `AUTO_HOST`).
  useEffect(() => {
    const el = ref.current;
    if (!el?.closest(AUTO_HOST) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.auto = "";
    // chaque carte part d'un autre point du parcours : les 5 ne bougent pas en même temps
    const phase = Math.random() * 60_000;
    let size: [number, number] | null = null;
    const stop = startAuto((t) => {
      if (last.current || "horsEcran" in el.dataset || document.hidden) return;
      // taille lue une fois (pas de lecture de mise en page à chaque image), relue après un survol
      const [w, h] = (size ??= [el.offsetWidth || 1, el.offsetHeight || 1]);
      const s = (t + phase) / 1000;
      setPointerVars(el, 0.5 + 0.36 * Math.sin(s * 0.9), 0.5 + 0.3 * Math.sin(s * 0.63 + 1), w, h);
    });
    return () => {
      stop();
      delete el.dataset.auto;
    };
  }, []);
  // Hors de l'écran, la carte n'anime rien (`data-hors-ecran`, tcg.css).
  useEffect(() => (ref.current && watchOffscreen(ref.current)) ?? undefined, []);

  return (
    <div
      ref={ref}
      className="tcg-tilt"
      onPointerMove={move}
      onPointerLeave={leave}
      // Sur mobile, un début de défilement annule le pointeur sans « leave » : on remet la carte à plat.
      onPointerCancel={leave}
      style={{ borderRadius: radius, ...style }}
    >
      {children}
    </div>
  );
}
