import { config } from "@/lib/config";
import { createSession, safeEqual, SESSION_COOKIE } from "@/lib/auth";
import { clearFailures, clientKey, recordFailure, retryAfter } from "@/lib/rate-limit";

// Reçoit le POST du formulaire /login (réécrit par proxy.ts) : mêmes champs que l'ancienne version
// (username, password), plus « remember » facultatif.
export async function POST(request: Request) {
  const key = clientKey(request);
  const back = (erreur: string) => new Response(null, { status: 303, headers: { Location: `/login?erreur=${erreur}` } });

  if (retryAfter(key)) return back("essais");

  const form = await request.formData().catch(() => null);
  const user = String(form?.get("username") ?? "");
  const pass = String(form?.get("password") ?? "");
  const ok = !!config.adminUser && !!config.adminPass && safeEqual(user, config.adminUser) && safeEqual(pass, config.adminPass);
  if (!ok) {
    recordFailure(key);
    return back(retryAfter(key) ? "essais" : "identifiants");
  }

  clearFailures(key);
  const remember = form?.get("remember") != null;
  const session = await createSession(config.secretKey, user, remember);
  const secure = (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "")) === "https";
  const cookie = [
    `${SESSION_COOKIE}=${session.value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    secure ? "Secure" : "",
    session.maxAge ? `Max-Age=${session.maxAge}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  return new Response(null, { status: 302, headers: { Location: "/", "Set-Cookie": cookie } });
}
