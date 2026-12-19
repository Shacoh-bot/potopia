"use client";

import { type MouseEvent, useEffect, useMemo, useState } from "react";

// Noms de Stand en jeu de mots sur le pseudo (« * » = le pseudo), calqués sur les vrais Stands des
// parties 3 à 6 de JoJo (de Stardust Crusaders à Stone Ocean ; rien de Steel Ball Run ni après).
// Le membre en reçoit un par défaut, toujours le même (tiré de son identifiant) ; un clic sur la
// fiche en tire un autre au hasard.
const PUNS = [
  // Partie 3 : Stardust Crusaders
  "* Platinum", // Star Platinum
  "Magician's *", // Magician's Red
  "Hermit *", // Hermit Purple
  "Hierophant *", // Hierophant Green
  "Silver *", // Silver Chariot
  "The *", // The World
  "The * Fool", // The Fool
  "Tower of *", // Tower of Gray
  "Dark Blue *", // Dark Blue Moon
  "Strength of *", // Strength
  "Ebony *", // Ebony Devil
  "Yellow *", // Yellow Temperance
  "Hanged *", // Hanged Man
  "* Emperor", // Emperor
  "* Empress", // Empress
  "Wheel of *", // Wheel of Fortune
  "* Justice", // Justice
  "* Lovers", // Lovers
  "* Sun", // Sun
  "Death *", // Death Thirteen
  "* Judgement", // Judgement
  "High *", // High Priestess
  "* Geb", // Geb
  "* Khnum", // Khnum
  "Tohth *", // Tohth
  "* Anubis", // Anubis
  "Bastet *", // Bastet
  "Sethan *", // Sethan
  "Osiris *", // Osiris
  "Horus *", // Horus
  "Atum *", // Atum
  "* Cream", // Cream
  // Partie 4 : Diamond is Unbreakable
  "Crazy *", // Crazy Diamond
  "* Hand", // The Hand
  "* Act 3", // Echoes Act 3
  "*'s Door", // Heaven's Door
  "Killer *", // Killer Queen
  "Sheer * Attack", // Sheer Heart Attack
  "* Bites the Dust", // Bites the Dust
  "Red Hot * Pepper", // Red Hot Chili Pepper
  "Pearl *", // Pearl Jam
  "Achtung *", // Achtung Baby
  "* Ratt", // Ratt
  "* Harvest", // Harvest
  "*'s Cinderella", // Cinderella
  "* Heart Father", // Atom Heart Father
  "Boy II *", // Boy II Man
  "Earth Wind and *", // Earth Wind and Fire
  "Highway *", // Highway Star
  "Stray *", // Stray Cat
  "Super *", // Super Fly
  "* Enigma", // Enigma
  "Cheap *", // Cheap Trick
  "* Deluxe", // Love Deluxe
  "* Surface", // Surface
  "Bad *", // Bad Company
  "Aqua *", // Aqua Necklace
  "The * Lock", // The Lock
  // Partie 5 : Golden Wind
  "* Experience", // Gold Experience
  "Sticky *", // Sticky Fingers
  "Moody *", // Moody Blues
  "* Pistols", // Sex Pistols
  "*smith", // Aerosmith
  "Purple *", // Purple Haze
  "Spice *", // Spice Girl
  "King *", // King Crimson
  "Black *", // Black Sabbath
  "Soft *", // Soft Machine
  "Kraft *", // Kraft Work
  "Little *", // Little Feet
  "Man in the *", // Man in the Mirror
  "Mr. *", // Mr. President
  "Beach *", // Beach Boy
  "The Grateful *", // The Grateful Dead
  "Baby *", // Baby Face
  "White *", // White Album
  "* Clash", // Clash
  "Talking *", // Talking Head
  "Notorious *", // Notorious B.I.G
  "Metal *", // Metallica
  "Green *", // Green Day
  "* Oasis", // Oasis
  "Rolling *", // Rolling Stones
  // Partie 6 : Stone Ocean
  "* Free", // Stone Free
  "Kiss *", // Kiss
  "Burning Down the *", // Burning Down the House
  "* Fighters", // Foo Fighters
  "Weather *", // Weather Report
  "Heavy *", // Heavy Weather
  "* Diver", // Diver Down
  "*snake", // Whitesnake
  "C-*", // C-Moon
  "* in Heaven", // Made in Heaven
  "Goo Goo *", // Goo Goo Dolls
  "Manhattan *", // Manhattan Transfer
  "Highway to *", // Highway to Hell
  "Marilyn *", // Marilyn Manson
  "Jumpin' Jack *", // Jumpin' Jack Flash
  "Limp *", // Limp Bizkit
  "* Survivor", // Survivor
  "Planet *", // Planet Waves
  "*'s Dream", // Dragon's Dream
  "Yo-Yo *", // Yo-Yo Ma
  "Green, Green Grass of *", // Green, Green Grass of Home
  "Jail House *", // Jail House Lock
  "Bohemian *", // Bohemian Rhapsody
  "Sky *", // Sky High
  "Under *", // Under World
];

// Nom tiré par le membre, gardé sur l'appareil (le nom lui-même : la liste peut changer).
const KEY = "potopia:jojo-stand-name";

const RELANCE = " Note tirée au hasard : un clic sur la fiche relance toutes les notes et le nom.";

/*
 * Les six capacités des fiches de l'anime, dans l'ordre de l'hexagone (en partant du haut), et
 * l'explication montrée quand on clique dessus (bulle, `JojoFx` de l'app). Les notes sont tirées au
 * hasard (elles ne viennent plus des données du membre).
 */
const STATS: { label: string; help: string }[] = [
  { label: "Puissance", help: "La force brute du Stand : la puissance de ses coups." },
  { label: "Vitesse", help: "La rapidité de ses attaques et de ses mouvements." },
  { label: "Portée", help: "La distance à laquelle il peut s'éloigner de son manieur et agir." },
  { label: "Endurance", help: "Combien de temps son pouvoir tient sans faiblir." },
  { label: "Précision", help: "La justesse de ses coups et de son pouvoir." },
  {
    label: "Potentiel",
    help: "Sa capacité à grandir et à évoluer. Les 7 émeraudes du Chaos débloquent deux noms Requiem.",
  },
];
export const STAND_GRADES = ["E", "D", "C", "B", "A"] as const;
const GRADES = STAND_GRADES;

/** Nombre pseudo-aléatoire stable tiré d'un texte (même résultat côté serveur et client). */
function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Une note de 0 (E) à 4 (A) pour chacune des six capacités, tirée avec `random` (0 ≤ x < 1). */
export function rollStandGrades(random: () => number = Math.random): number[] {
  return STATS.map(() => Math.min(GRADES.length - 1, Math.floor(random() * GRADES.length)));
}

/** Sommet `i` (sur 6) d'un hexagone de rayon `r`, centré en (0, 0), pointe en haut. */
function vertex(i: number, r: number): [number, number] {
  const a = -Math.PI / 2 + (i * Math.PI) / 3;
  return [Math.cos(a) * r, Math.sin(a) * r];
}
const ring = (r: number) => STATS.map((_, i) => vertex(i, r).join(",")).join(" ");

type Props = {
  /** Identifiant du membre : choisit le premier nom et les premières notes, toujours les mêmes. */
  userId: string;
  name: string;
  image: string | null;
  /** Les 7 émeraudes du Chaos trouvées : les deux noms Requiem s'ajoutent à la liste. */
  requiem: boolean;
};

/**
 * Fiche de Stand du membre (thème JoJo), comme les fiches de l'anime : nom du Stand (jeu de mots
 * sur son pseudo ; les 7 émeraudes débloquent les deux Requiem), « Manieur », avatar dans son aura, et
 * l'hexagone des six capacités notées de A à E au hasard. Un clic sur la fiche (sauf le bouton
 * « STAND ») tire de nouvelles notes et un autre nom ; un clic sur une capacité l'explique aussi.
 * Premier rendu tiré de l'identifiant (même rendu serveur et client, pas d'écart d'hydratation), puis
 * le nom gardé sur l'appareil s'applique. Le bouton « STAND » l'invoque : Star Platinum flotte alors
 * autour de la souris (`JojoFx` de l'app). Rendue pour tous les thèmes mais affichée seulement par
 * celui-ci (theme.css), où elle remplace la ligne du profil.
 */
export function StandCard({ userId, name, image, requiem }: Props) {
  const first = name.trim().split(/\s+/)[0] || name;
  // les deux seuls Stands Requiem de JoJo, débloqués par les 7 émeraudes, à la fin de la liste
  const names = useMemo(
    () => [
      ...PUNS.map((pun) => pun.replace("*", first)),
      ...(requiem ? [`${first} Experience Requiem`, `Silver ${first} Requiem`] : []),
    ],
    [first, requiem],
  );
  const [index, setIndex] = useState(() => Math.floor(hash(userId) * PUNS.length));
  const [notes, setNotes] = useState(() =>
    rollStandGrades(
      (() => {
        let n = 0;
        return () => hash(`${userId}:stat:${n++}`);
      })(),
    ),
  );

  useEffect(() => {
    try {
      const saved = names.indexOf(window.localStorage.getItem(KEY) ?? "");
      if (saved >= 0) setIndex(saved);
    } catch {
      /* navigation privée : le nom par défaut reste */
    }
  }, [names]);

  const reroll = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target instanceof Element && e.target.closest("[data-stand-toggle]")) return;
    setNotes(rollStandGrades());
    // au hasard, mais jamais le même nom deux fois de suite
    const i = (index + 1 + Math.floor(Math.random() * (names.length - 1))) % names.length;
    setIndex(i);
    try {
      window.localStorage.setItem(KEY, names[i] ?? "");
    } catch {
      /* navigation privée : le choix ne survivra pas au rechargement */
    }
  };

  const stand = names[index] ?? first;
  // petit hexagone, mais textes à leur taille : le dessin est rendu à l'échelle 1 (theme.css)
  const R = 40;
  const shape = notes.map((g, i) => vertex(i, (R * (g + 1)) / GRADES.length).join(",")).join(" ");
  const summary = STATS.map((s, i) => `${s.label} ${GRADES[notes[i] ?? 0]}`).join(", ");

  return (
    // clic souris en plus : le nom (vrai bouton) fait la même chose au clavier
    <div
      className="jojo-stand"
      onClick={reroll}
      title="Clic : nouvelles notes et nouveau nom, au hasard"
      style={{ cursor: "pointer" }}
    >
      <span
        className="sr-only"
        aria-live="polite"
      >{`Stand : ${stand}, manieur ${name}. ${summary}.`}</span>
      <button type="button" className="jojo-stand-toggle" data-stand-toggle aria-pressed="false">
        STAND
      </button>
      <button type="button" className="jojo-stand-name" aria-label={`${stand} : nouveau tirage`}>
        {stand}
      </button>
      <span className="jojo-stand-user" aria-hidden>
        <span className="jojo-stand-photo">
          {image ? <img src={image} alt="" /> : name.slice(0, 1).toUpperCase()}
        </span>
        <span className="jojo-stand-owner">
          <small>Manieur</small>
          {name}
        </span>
      </span>
      <svg className="jojo-stand-chart" viewBox="-96 -80 192 160" aria-hidden>
        {GRADES.map((_, g) => (
          <polygon
            key={g}
            points={ring((R * (g + 1)) / GRADES.length)}
            className="jojo-stand-ring"
          />
        ))}
        {STATS.map((_, i) => {
          const [x, y] = vertex(i, R);
          return <line key={i} x1={0} y1={0} x2={x} y2={y} className="jojo-stand-axis" />;
        })}
        <polygon points={shape} className="jojo-stand-shape" />
        {STATS.map((stat, i) => {
          const [x, y] = vertex(i, R + 28);
          const [gx, gy] = vertex(i, R + 9);
          return (
            <g key={stat.label} className="jojo-stand-stat" data-stand-help={stat.help + RELANCE}>
              <text x={x} y={y} className="jojo-stand-label">
                {stat.label}
              </text>
              <text x={gx} y={gy} dy={4} className="jojo-stand-grade">
                {GRADES[notes[i] ?? 0]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
