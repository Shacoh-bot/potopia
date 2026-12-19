import { requireMember } from "@app/core";
import { getBalance } from "@app/economy";
import { errorResponse, json } from "@/lib/route";

/**
 * Solde de PotoCoins du membre connecté, relu par le cadre avatar après chaque action du site
 * (voir components/Solde.tsx). GET : lecture seule, jamais comptée comme une écriture.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const user = await requireMember(request.headers);
    return json(
      { balance: await getBalance(user.id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
