import { requireMember } from "@app/core";
import { startRun } from "@app/traineau";
import { errorResponse, json } from "@/lib/route";

/** Traîneau express : démarre une partie (heure de départ et graine des obstacles côté serveur). */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    return json(await startRun({ userId: user.id }));
  } catch (error) {
    return errorResponse(error);
  }
}
