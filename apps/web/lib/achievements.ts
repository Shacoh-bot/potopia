import {
  bumpCounter,
  evaluateSafely,
  recordSeen,
  type Trigger,
  type UnlockView,
  VICTORY_SOUND_COUNTER,
} from "@app/achievements";
import { getIdeaAuthorIds } from "@app/ideas";
import { getGame as getMorpionGame } from "@app/morpion";
import { getCard } from "@app/tcg";

/*
 * Hauts-faits après une action serveur : évaluation pour TOUS les membres concernés (les
 * déblocages s'enregistrent une fois les hauts-faits démarrés par un admin ; éteints, le module
 * n'écrit rien), affichage réservé aux admins (`achievementsVisible`,
 * vérifié par les server actions de lecture). Après l'action, hors de sa transaction : apps/*
 * n'ouvre pas de transaction (pas d'accès à @app/db) ; l'évaluation est idempotente et le
 * recalcul admin rattrape un échec. Ne lève jamais : une évaluation en échec est journalisée et
 * ne fait pas échouer l'action.
 */
export async function trackAchievements(
  userIds: string | readonly string[],
  trigger: Trigger,
): Promise<UnlockView[]> {
  const ids = [...new Set(typeof userIds === "string" ? [userIds] : userIds)].filter(Boolean);
  const results = await Promise.all(
    ids.map(async (id) => {
      const unlocks = await evaluateSafely(id, trigger);
      // PotoCoins versés : le solde a changé, les hauts-faits de monnaie sont réévalués
      if (trigger !== "economy" && unlocks.some((u) => u.coins > 0)) {
        unlocks.push(...(await evaluateSafely(id, "economy")));
      }
      return unlocks;
    }),
  );
  return results.flat();
}

/**
 * Morpion : un abandon (`cancel`) s'ajoute au compteur du membre (le jeu ne garde pas qui a
 * abandonné) ; une partie finie évalue les deux joueurs.
 */
export async function trackMorpionAction(
  userId: string,
  gameId: string,
  action: "accept" | "cancel" | "move",
): Promise<void> {
  try {
    if (action === "accept") return;
    if (action === "cancel") await bumpCounter({ userId, key: "morpion:abandons" });
    const game = await getMorpionGame(userId, gameId);
    if (action === "cancel" || game.status === "WON" || game.status === "DRAW") {
      await trackAchievements(
        game.players.map((p) => p.id),
        "morpion",
      );
    }
  } catch (error) {
    console.error("[hauts-faits] suivi du Morpion impossible", error);
  }
}

/**
 * Phrase de profil écrite ou changée (non vide) : compteur `avatar-phrase` (« Le mot de la fin »).
 * L'évaluation suit (déclencheur `avatar` de l'action). Ne lève jamais.
 */
export async function trackAvatarPhrase(userId: string): Promise<void> {
  try {
    await bumpCounter({ userId, key: "avatar-phrase" });
  } catch (error) {
    console.error("[hauts-faits] suivi de la phrase impossible", error);
  }
}

/**
 * Sons de victoire tirés à l'ouverture d'un booster (chaque son tiré est joué) : une écoute de
 * plus par son, compteur `victory-sound:<id>` (« Disque rayé »). L'évaluation suit (déclencheur
 * `tcg` de l'action). Ne lève jamais.
 */
export async function trackVictorySounds(
  userId: string,
  soundIds: readonly string[],
): Promise<void> {
  const counts = new Map<string, number>();
  for (const id of soundIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, by] of counts) {
    try {
      await bumpCounter({ userId, key: `${VICTORY_SOUND_COUNTER}${id}`, by });
    } catch (error) {
      console.error("[hauts-faits] suivi des sons de victoire impossible", error);
    }
  }
}

/**
 * Page « Ma monnaie » affichée : solde à 0, elle est notée vue (`wallet-empty`, « Courant
 * d'air »), puis évaluée. Ne lève jamais : la page s'affiche quoi qu'il arrive.
 */
export async function trackWalletVisit(userId: string, balance: number): Promise<void> {
  if (balance !== 0) return;
  try {
    if (await recordSeen({ userId, kind: "wallet-empty", item: "visit" })) {
      await trackAchievements(userId, "economy");
    }
  } catch (error) {
    console.error("[hauts-faits] suivi de « Ma monnaie » impossible", error);
  }
}

/**
 * Cartes créées ou rangées dans un set par l'admin : les auteurs des idées dont elles sont nées
 * sont évalués (« De l'idée à la carte »). Ne lève jamais.
 */
export async function trackIdeaCards(
  admin: { discordId: string | null },
  cardIds: readonly string[],
): Promise<void> {
  try {
    const cards = await Promise.all([...new Set(cardIds)].map((id) => getCard(admin, id)));
    const ideaIds = cards.flatMap((c) => (c?.ideaId && c.setId && !c.deletedAt ? [c.ideaId] : []));
    if (ideaIds.length === 0) return;
    const authors = await getIdeaAuthorIds(admin, [...new Set(ideaIds)]);
    await trackAchievements([...authors.values()], "tcg");
  } catch (error) {
    console.error("[hauts-faits] suivi des cartes nées d'idées impossible", error);
  }
}
