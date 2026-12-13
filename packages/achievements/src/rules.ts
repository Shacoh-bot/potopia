import { CARD_RARITIES } from "@app/tcg";
import type { Source, Stats } from "./sources";

/*
 * Règles des hauts-faits évalués côté serveur : pour chacun, les sources de statistiques dont il
 * dépend et sa valeur (un nombre comparé aux seuils des paliers, ou vrai/faux pour un haut-fait
 * simple). Un haut-fait absent d'ici n'est pas évalué (`tracking: "client"` dans le catalogue).
 * Le script qui génère `catalog.ts` lit les clés de RULES : une clé par ligne, `  "<id>": rule(`.
 *
 * Rien n'est rétroactif : les statistiques ne comptent que l'après-déploiement (`since`). Les
 * hauts-faits qui ne mesurent qu'un état actuel ou une donnée non datée ne sont donc pas évalués
 * en PR 1 : « Tirelire » et le solde palindrome (solde actuel), la phrase de profil, l'ancienneté,
 * « De l'idée à la carte » (entrée dans un set non datée), « Disque rayé » (écoutes non datées).
 */

type Value = number | boolean;

/** Ce que la règle sait de l'évaluation en cours. */
export type RuleContext = { now: Date };

export type Rule = {
  sources: readonly Source[];
  value: (s: Stats, ctx: RuleContext) => Value;
  /** Palier à seuil dynamique (`dynamic` dans le catalogue) : atteint ou non. */
  dynamic?: (s: Stats) => boolean;
  /** Évalué quel que soit le déclencheur (ancienneté…). */
  anyTrigger?: boolean;
};

/** Règle typée : la valeur ne peut lire que les sources déclarées. */
function rule<S extends Source>(
  sources: readonly S[],
  value: (s: Pick<Stats, S>, ctx: RuleContext) => Value,
  extra?: { dynamic?: (s: Pick<Stats, S>) => boolean; anyTrigger?: boolean },
): Rule {
  return { sources, value, ...extra } as Rule;
}

const GAMES = ["douze", "pose", "trois", "morpion", "agents"] as const;
type Games = Pick<Stats, (typeof GAMES)[number]>;

/** Jours joués de chaque jeu. */
const gameDays = (s: Games): string[][] => [
  s.douze.days,
  s.pose.days,
  s.trois.days,
  s.morpion.days,
  s.agents.days,
];

/** Dates présentes dans toutes les listes. */
function commonDays(lists: readonly (readonly string[])[]): string[] {
  const [first = [], ...rest] = lists;
  return first.filter((d) => rest.every((list) => list.includes(d)));
}

const has = (s: Pick<Stats, "inventory">, itemId: string) =>
  s.inventory.items.some((i) => i.itemId === itemId);

const EMERALD_COUNT = 7;
const SPEEDRUN_MS = 10 * 60_000;

export const RULES: Readonly<Record<string, Rule>> = {
  // ─── DOUZE ───
  "douze-premier": rule(["douze"], (s) => s.douze.completedDays.length > 0),
  "douze-jours": rule(["douze"], (s) => s.douze.completedDays.length),
  "douze-parfait": rule(["douze"], (s) => s.douze.perfectDays),
  "douze-epreuve-12": rule(["douze"], (s) => s.douze.trials12),
  "douze-zero": rule(["douze"], (s) => s.douze.zero),
  "douze-titres": rule(["douze"], (s) => s.douze.titles),
  "douze-roi-jour": rule(["douze"], (s) => s.douze.dayWins),
  "douze-semaine": rule(["douze"], (s) => s.douze.weekWin),
  "douze-mois": rule(["douze"], (s) => s.douze.monthWin),
  "douze-serie": rule(["douze"], (s) => s.douze.bestStreak >= 12),

  // ─── Pose JoJo ───
  "pose-premiere": rule(["pose"], (s) => s.pose.rounds > 0),
  "pose-jours": rule(["pose"], (s) => s.pose.completedDays.length),
  "pose-90": rule(["pose"], (s) => s.pose.above90),
  "pose-100": rule(["pose"], (s) => s.pose.perfect),
  "pose-nulle": rule(["pose"], (s) => s.pose.under10),
  "pose-trio": rule(["pose"], (s) => s.pose.trio80),
  "pose-roi-jour": rule(["pose"], (s) => s.pose.dayWins),
  "pose-serie": rule(["pose"], (s) => s.pose.bestStreak >= 7),

  // ─── TROIS ───
  "trois-premier": rule(["trois"], (s) => s.trois.wordsFound > 0),
  "trois-mots": rule(["trois"], (s) => s.trois.wordsFound),
  "trois-parfait": rule(["trois"], (s) => s.trois.perfectDays),
  "trois-premier-essai": rule(["trois"], (s) => s.trois.firstTry),
  "trois-dernier-essai": rule(["trois"], (s) => s.trois.lastTry),
  "trois-serie": rule(["trois"], (s) => s.trois.maxStreak),
  "trois-perdu": rule(["trois"], (s) => s.trois.lost > 0),
  "trois-sans-faute-lettres": rule(["trois"], (s) => s.trois.blankThenWon),

  // ─── Morpion ───
  "morpion-victoire": rule(["morpion"], (s) => s.morpion.wins > 0),
  "morpion-victoires": rule(["morpion"], (s) => s.morpion.wins),
  "morpion-nuls": rule(["morpion"], (s) => s.morpion.draws),
  "morpion-abandon": rule(["counters"], (s) => (s.counters["morpion:abandons"] ?? 0) > 0),
  "morpion-adversaires": rule(["morpion"], (s) => s.morpion.opponents >= 5),
  "morpion-revanche": rule(["morpion"], (s) => s.morpion.revenge),

  // ─── Agents Doubles ───
  "agents-premiere": rule(["agents"], (s) => s.agents.won > 0),
  "agents-missions": rule(["agents"], (s) => s.agents.won),
  "agents-zero-faute": rule(["agents"], (s) => s.agents.flawless),
  "agents-eclair": rule(["agents"], (s) => s.agents.fast),
  "agents-binomes": rule(["agents"], (s) => s.agents.partners >= 5),
  "agents-echec": rule(["agents"], (s) => s.agents.lost > 0),
  "agents-duo": rule(["agents"], (s) => s.agents.duoStreak3),

  // ─── GOTY Party ───
  "goty-premiere": rule(["goty"], (s) => s.goty.partied),
  "goty-pronostic": rule(["goty"], (s) => s.goty.correctPredictions),

  // ─── Jeux : tous ───
  "jeux-touche-a-tout": rule(GAMES, (s) => gameDays(s).every((days) => days.length > 0)),
  "jeux-triathlon": rule(
    ["douze", "pose", "trois"],
    (s) => commonDays([s.douze.completedDays, s.pose.completedDays, s.trois.completedDays]).length,
  ),
  "jeux-marathon": rule(GAMES, (s) => commonDays(gameDays(s)).length > 0),

  // ─── Cartes ───
  "tcg-premiere": rule(["tcg"], (s) => s.tcg.totalObtained > 0),
  "tcg-communes": rule(["tcg"], (s) => s.tcg.distinctByRarity.common),
  "tcg-peu-communes": rule(["tcg"], (s) => s.tcg.distinctByRarity.uncommon),
  "tcg-rares": rule(["tcg"], (s) => s.tcg.distinctByRarity.rare),
  "tcg-epiques": rule(["tcg"], (s) => s.tcg.distinctByRarity.epic),
  "tcg-legendaires": rule(["tcg"], (s) => s.tcg.distinctByRarity.legendary),
  "tcg-sr": rule(["tcg"], (s) => s.tcg.distinctByRarity.sr),
  "tcg-ssr": rule(["tcg"], (s) => s.tcg.distinctByRarity.ssr),
  "tcg-arc-en-ciel": rule(["tcg"], (s) => s.tcg.raritiesObtained >= CARD_RARITIES.length),
  "tcg-aa": rule(["tcg"], (s) => s.tcg.altArts),
  "tcg-ssr-aa": rule(["tcg"], (s) => s.tcg.ssrAltArt),
  "tcg-doublons": rule(["tcg"], (s) => s.tcg.maxSameCard),
  "tcg-total": rule(["tcg"], (s) => s.tcg.totalObtained),
  "tcg-set-moitie": rule(["tcg"], (s) => s.tcg.bestSetPercent >= 50),
  "tcg-set-complet": rule(["tcg"], (s) => s.tcg.bestSetPercent >= 100),
  "tcg-set-aa": rule(["tcg"], (s) => s.tcg.setAltArtComplete),
  "tcg-holo": rule(["tcg"], (s) => s.tcg.effects.includes("holo")),
  "tcg-parallaxe": rule(["tcg"], (s) => s.tcg.effects.includes("parallaxe")),
  "tcg-glitch": rule(["tcg"], (s) => s.tcg.effects.includes("glitch")),
  "tcg-narcisse": rule(["tcg", "ideas"], (s) => s.tcg.ownIdeaObtained),
  "potodex-pourcent": rule(["tcg"], (s) => s.tcg.potodexPercent),

  // ─── Boosters (hors paquets de test) ───
  "booster-premier": rule(["tcg"], (s) => s.tcg.boosters.opened > 0),
  "booster-nombre": rule(["tcg"], (s) => s.tcg.boosters.opened),
  "booster-ssr": rule(["tcg"], (s) => s.tcg.boosters.withSsr > 0),
  "booster-double-sr": rule(["tcg"], (s) => s.tcg.boosters.doubleSrPlus),
  "booster-pitie-sr": rule(["tcg"], (s) => s.tcg.boosters.pitySr),
  "booster-pitie-ssr": rule(["tcg"], (s) => s.tcg.boosters.pitySsr),
  "booster-neuf": rule(["tcg"], (s) => s.tcg.boosters.allNew),
  "booster-maudit": rule(["tcg"], (s) => s.tcg.boosters.allSeen),
  "booster-communes": rule(["tcg"], (s) => s.tcg.boosters.noBetterThanRare),

  // ─── Sons de victoire ───
  "sons-distincts": rule(["tcg"], (s) => s.tcg.victorySounds.distinct, {
    dynamic: (s) => s.tcg.victorySounds.allActive,
  }),

  // ─── Émeraudes ───
  emeraudes: rule(
    ["inventory"],
    (s) => s.inventory.items.filter((i) => i.itemId.startsWith("emerald-")).length,
  ),
  "emeraude-verte": rule(["inventory"], (s) => has(s, "emerald-green")),
  "emeraude-rouge": rule(["inventory"], (s) => has(s, "emerald-red")),
  "emeraude-bleue": rule(["inventory"], (s) => has(s, "emerald-blue")),
  "emeraude-jaune": rule(["inventory"], (s) => has(s, "emerald-yellow")),
  "emeraude-cyan": rule(["inventory"], (s) => has(s, "emerald-cyan")),
  "emeraude-blanche": rule(["inventory"], (s) => has(s, "emerald-white")),
  "emeraude-violette": rule(["inventory"], (s) => has(s, "emerald-purple")),
  "emeraudes-speedrun": rule(["inventory"], (s) => {
    const found = s.inventory.items.filter((i) => i.itemId.startsWith("emerald-"));
    const first = found[0];
    const last = found[found.length - 1];
    return (
      found.length >= EMERALD_COUNT &&
      first !== undefined &&
      last !== undefined &&
      last.foundAt.getTime() - first.foundAt.getTime() < SPEEDRUN_MS
    );
  }),

  // ─── PotoCoins (lecture seule : aucun crédit ici) ───
  "coins-premier": rule(["economy"], (s) => s.economy.credits > 0),
  "coins-gagnes": rule(["economy"], (s) => s.economy.fromAchievements),

  // ─── Profil et idées ───
  "avatar-premier": rule(["core"], (s) => s.core.avatarUpdates > 0),
  "avatar-modifs": rule(["core"], (s) => s.core.avatarUpdates),
  idees: rule(["ideas"], (s) => s.ideas.ideas),
  "idee-image": rule(["ideas"], (s) => s.ideas.withImage),
  "idee-doublon": rule(["ideas"], (s) => s.ideas.duplicate),
  "idee-legendaire": rule(["ideas"], (s) => s.ideas.legendary),
  "idee-effet": rule(["ideas"], (s) => s.ideas.withEffect),

  // ─── Fidélité et calendrier ───
  "cal-vendredi13": rule(["tcg"], (s) => s.tcg.boosters.friday13),
  "cal-nouvel-an": rule(GAMES, (s) =>
    gameDays(s).some((days) => days.some((d) => d.endsWith("-01-01"))),
  ),

  // ─── Absurde ───
  "abs-defaites": rule(["trois", "morpion", "agents"], (s) => {
    const perDay = new Map<string, number>();
    for (const losses of [s.trois.lossesByDay, s.morpion.lossesByDay, s.agents.lossesByDay]) {
      for (const [day, n] of Object.entries(losses)) perDay.set(day, (perDay.get(day) ?? 0) + n);
    }
    return Math.max(0, ...perDay.values()) >= 10;
  }),
};
