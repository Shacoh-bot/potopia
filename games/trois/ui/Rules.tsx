import { MAX_TRIES, WORD_LEN, WORDS_PER_DAY } from "../src/game";

/** Petite case de couleur, aux couleurs du thème (mêmes classes que la grille). */
function Swatch({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded-sm border ${className}`}
    />
  );
}

/**
 * Les règles, tirées du code : longueur des mots (`WORD_LEN`), essais (`MAX_TRIES`), mots du jour
 * (`WORDS_PER_DAY`), couleurs (`evaluate`), et pas de lettre double dans les solutions
 * (`data/solutions.json`, vérifié par un test).
 */
function RulesList() {
  return (
    <ul className="space-y-2 text-sm leading-snug text-zinc-300">
      <li>
        Trouve les <b>{WORDS_PER_DAY} mots du jour</b>, des mots de {WORD_LEN} lettres, les mêmes
        pour tout le monde. Ils se jouent dans l&apos;ordre.
      </li>
      <li className="text-zinc-100">
        <b>Chaque lettre n&apos;apparaît qu&apos;une seule fois dans un mot, jamais deux.</b>
      </li>
      <li>
        <b>{MAX_TRIES} essais</b> par mot. Chaque essai doit être un vrai mot de {WORD_LEN} lettres.
      </li>
      <li className="space-y-1">
        <span className="flex gap-2">
          <Swatch className="bg-good border-good" /> bonne lettre, à la bonne place
        </span>
        <span className="flex gap-2">
          <Swatch className="bg-near border-near" /> lettre dans le mot, mais ailleurs
        </span>
        <span className="flex gap-2">
          <Swatch className="bg-miss border-miss" /> lettre absente du mot
        </span>
      </li>
      <li>
        Tu peux tenter un mot avec une lettre en double : elle se colore à chaque fois, comme les
        autres.
      </li>
      <li>Nouveaux mots chaque jour à minuit (heure de Paris).</li>
    </ul>
  );
}

/**
 * Encart « Règles » : panneau à gauche de la grille sur très grand écran (`panel`), bloc repliable
 * au-dessus du jeu ailleurs (`fold`).
 */
export function Rules({ variant }: { variant: "panel" | "fold" }) {
  if (variant === "panel") {
    return (
      <section
        aria-label="Règles de TROIS"
        className="w-full rounded-2xl border border-zinc-800 bg-[#0c0c10] p-4"
      >
        <h2 className="mb-3 text-sm font-black tracking-[0.2em] text-zinc-100">RÈGLES</h2>
        <RulesList />
      </section>
    );
  }
  return (
    <details className="rounded-2xl border border-zinc-800 bg-[#0c0c10] px-4 py-2.5">
      <summary className="cursor-pointer text-sm font-semibold text-zinc-100">
        Règles <span className="font-normal text-zinc-400">· jamais deux fois la même lettre</span>
      </summary>
      <div className="mt-3 mb-1">
        <RulesList />
      </div>
    </details>
  );
}
