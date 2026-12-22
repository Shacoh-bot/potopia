import { type Card, pickVictorySounds, VICTORY_RARITIES } from "@app/tcg";
import type { Pack } from "@/app/(platform)/admin/boosters/pack";
import { memberPackOf } from "@/lib/member-cards";

type Player = { id: string; discordId: string | null };

/**
 * Paquet de membre PRÉPARÉ, prêt à afficher, sans rien ouvrir : cartes illustrées, « NEW » de
 * chaque carte (`isNew`), empreinte (`token`) et sons de victoire choisis pour ses SR/SSR (sans son
 * propre), joués au retournement mais notés découverts seulement à la validation de l'ouverture
 * (`validateMemberBoosterAction`). Une panne du choix des sons laisse les bruitages de rareté.
 */
export async function preparedPack(
  player: Player,
  cards: Card[],
  setSize: number,
  extra: { token: string; isNew: readonly boolean[] },
): Promise<Pack> {
  const pack = await memberPackOf(cards, setSize);
  const slots = pack.cards.flatMap((c, i) =>
    !c.revealSoundUrl && VICTORY_RARITIES.includes(c.card.rarity) ? [i] : [],
  );
  const sounds = await pickVictorySounds(player, slots.length).catch((error: unknown) => {
    console.error("Sons de victoire :", error);
    return [];
  });
  const withNew = pack.cards.map((c, i) => ({ ...c, isNew: extra.isNew[i] === true }));
  slots.forEach((slot, i) => {
    const sound = sounds[i];
    const card = withNew[slot];
    if (sound && card) withNew[slot] = { ...card, victorySoundUrl: sound.url };
  });
  return { ...pack, cards: withNew, token: extra.token, soundIds: sounds.map((s) => s.id) };
}
