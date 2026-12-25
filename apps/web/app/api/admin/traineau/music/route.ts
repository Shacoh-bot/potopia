import { requireAdmin } from "@app/core";
import { errorResponse, json } from "@/lib/route";
import { createTraineauMusicUpload } from "@/lib/traineau-music";

/**
 * Traîneau express : URL d'envoi présignée de la musique (MP3, 10 Mo au plus), admins seulement.
 * Le navigateur envoie ensuite le fichier par PUT directement au stockage.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    await requireAdmin(request.headers);
    const body = await request.json().catch(() => ({}));
    return json(await createTraineauMusicUpload(body));
  } catch (error) {
    return errorResponse(error);
  }
}
