import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { flaskRedirectBody } from "@/lib/werkzeug";

// Partie publique : fichiers, API (protégée par jeton dans chaque route), ressources statiques, connexion.
const PUBLIC = [/^\/files\//, /^\/api\//, /^\/static\//, /^\/_next\//, /^\/fonts\//, /^\/favicon\.ico$/, /^\/login$/, /^\/auth\/login$/, /^\/logout$/];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Le formulaire de connexion s'envoie en POST sur /login, comme avant.
  if (pathname === "/login" && request.method === "POST") {
    return NextResponse.rewrite(new URL("/auth/login", request.url));
  }
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();

  // Le reste est l'administration : redirection vers /login, identique à Flask (302).
  // Next exige une URL absolue ici et la rend relative (« /login ») car l'hôte est le même.
  const user = await verifySession(process.env.SECRET_KEY ?? "", request.cookies.get(SESSION_COOKIE)?.value);
  if (user) return NextResponse.next();
  return new NextResponse(flaskRedirectBody("/login"), {
    status: 302,
    headers: { Location: new URL("/login", request.url).toString(), "Content-Type": "text/html; charset=utf-8" },
  });
}

// Le proxy ne voit pas les adresses qui reçoivent des fichiers : Next.js y mettrait le corps
// en mémoire (et le tronquerait au-delà de 10 Mo). Elles vérifient jeton ou session elles-mêmes.
export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|files/|static/|admin/api/).*)"],
};
