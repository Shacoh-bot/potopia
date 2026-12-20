import { requireMember } from "@app/core";
import { revealRareCards } from "@app/tcg";
import { errorResponse } from "@/lib/route";

/**
 * Le membre connecté a quitté l'écran d'ouverture des boosters (page quittée, onglet fermé,
 * ouverture refermée) : ses sorties rares entrent dans l'activité récente. Appelé par
 * `navigator.sendBeacon` (corps vide) ; sans appel, elles y entrent seules après un délai.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    await revealRareCards(user);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
