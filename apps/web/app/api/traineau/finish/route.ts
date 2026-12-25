import { requireMember } from "@app/core";
import { finishRun, getTraineauState } from "@app/traineau";
import { errorResponse, json } from "@/lib/route";

/**
 * Traîneau express : finit une partie avec la distance parcourue. Le serveur la refuse si elle est
 * impossible dans le temps écoulé depuis le départ, et donne les boosters de l'event (2 au plus).
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    const body = (await request.json().catch(() => ({}))) as {
      runId?: unknown;
      distance?: unknown;
    };
    const result = await finishRun({
      userId: user.id,
      runId: body.runId as string,
      distance: body.distance as number,
    });
    return json({ result, state: await getTraineauState({ userId: user.id }) });
  } catch (error) {
    return errorResponse(error);
  }
}
