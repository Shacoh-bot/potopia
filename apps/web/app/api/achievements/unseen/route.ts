import { achievementsVisible, listUnseenUnlocks } from "@app/achievements";
import { isAdmin, requireMember } from "@app/core";
import { errorResponse, json } from "@/lib/route";

/**
 * Hauts-faits pas encore montrés au membre connecté, lus par le toast après chaque action (voir
 * AchievementToasterHost). GET : lecture seule, jamais compté comme une action par le toast.
 * [] si les hauts-faits sont fermés pour ce membre ou éteints.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    if (!achievementsVisible({ isAdmin: isAdmin(user.discordId) })) return json([]);
    return json(await listUnseenUnlocks(user.id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
