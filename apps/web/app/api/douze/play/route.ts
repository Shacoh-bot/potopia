import { requireMember } from "@app/core";
import { playRound } from "@app/douze";
import { trackAchievements } from "@/lib/achievements";
import { errorResponse, json } from "@/lib/route";

/**
 * DOUZE : joue l'épreuve en cours. Le corps porte la journée (`date`), l'épreuve (`slot`) et la
 * réponse du joueur ; les points sont calculés par le jeu, jamais envoyés par le client.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    const body = (await request.json().catch(() => ({}))) as {
      date?: unknown;
      slot?: unknown;
      answer?: unknown;
    };
    const result = await playRound({
      userId: user.id,
      date: body.date,
      slot: body.slot,
      answer: body.answer,
    });
    await trackAchievements(user.id, "douze");
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
