import { bumpCounter, evaluateSafely, type Trigger, type UnlockView } from "@app/achievements";
import { getGame as getMorpionGame } from "@app/morpion";

/*
 * Hauts-faits après une action serveur : évaluation pour TOUS les membres concernés (les
 * déblocages s'enregistrent dès maintenant), affichage réservé aux admins (`achievementsVisible`,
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
  const results = await Promise.all(ids.map((id) => evaluateSafely(id, trigger)));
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
