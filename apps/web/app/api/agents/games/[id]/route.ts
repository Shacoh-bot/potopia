import { getGame, playMove } from "@app/agents";
import { requireMember } from "@app/core";
import { trackAchievements } from "@/lib/achievements";
import { errorResponse, json } from "@/lib/route";

type Params = { params: Promise<{ id: string }> };

/** Agents Doubles : la partie vue par le joueur (jamais la carte du partenaire avant la fin). */
export async function GET(request: Request, { params }: Params): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    return json(await getGame({ userId: user.id, gameId: (await params).id }));
  } catch (error) {
    return errorResponse(error);
  }
}

/** Un coup : indice, mot touché, fin du tour ou abandon. Les règles sont appliquées par le jeu. */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    const move = await request.json().catch(() => ({}));
    const game = await playMove({ userId: user.id, gameId: (await params).id, move });
    // mission finie : les deux agents sont évalués
    if (game.status === "won" || game.status === "lost") {
      await trackAchievements([game.me.id, game.partner.id], "agents");
    }
    return json(game);
  } catch (error) {
    return errorResponse(error);
  }
}
