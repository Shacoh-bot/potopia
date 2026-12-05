import { sessionCookiePrefix } from "@app/core/cookies";
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Contrôle optimiste : sans cookie de session, redirection vers /login (401 JSON pour les routes
 * /api). Il ne vérifie pas la session (pas d'accès base ici) : les vrais contrôles sont
 * requireMember / requireAdmin dans chaque layout, page, server action et route handler.
 */
export function proxy(request: NextRequest) {
  // même nom de cookie que Better Auth (propre au port en développement local)
  const cookiePrefix = sessionCookiePrefix(process.env.BETTER_AUTH_URL);
  if (!getSessionCookie(request, { cookiePrefix })) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return Response.json({ error: "Connexion requise." }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

// Hors du contrôle : connexion, fichiers de Next, et les médias décoratifs de public/ (logo,
// sprites d'avatar, images, sons et sprites des thèmes et du header) : rien de privé, et le proxy
// Les images de /pose/*.webp aussi (la page /pose, elle, reste protégée) : sinon un invité reçoit
// une redirection vers /login avec le cache d'un jour de next.config.ts, gardée par le navigateur.
// n'a pas à s'exécuter pour chacun d'eux (le cache du navigateur les garde, next.config.ts).
export const config = {
  matcher: [
    "/((?!login|refused|api/auth|_next/static|_next/image|favicon.ico|brand/|avatar-assets/|apothicaire/|apps/|audio/|tcg/|spyro/|pose/[^/]+[.]webp|emeralds/|jojo/|luffy/|onepiece/|orb/|sonic/|morpion-assets/).*)",
  ],
};
