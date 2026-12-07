import { cookies } from "next/headers";
import { config } from "./config";
import { SESSION_COOKIE, safeEqual, verifySession } from "./auth";
import { jsonifyBody } from "./pyjson";
import { FLASK_404, flaskRedirectBody } from "./werkzeug";

/**
 * Réponse aux en-têtes de l'ancienne version, Content-Length compris.
 * Next.js retire Content-Length (et Content-Encoding) : ils passent sous un nom interne que server.mjs rétablit.
 */
export function rawResponse(
  body: string | Buffer | ReadableStream | null,
  { status = 200, headers = {}, length, head = false }: { status?: number; headers?: Record<string, string>; length?: number; head?: boolean },
) {
  const bytes = typeof body === "string" ? Buffer.from(body, "utf8") : body;
  const size = length ?? (Buffer.isBuffer(bytes) ? bytes.length : undefined);
  const out: Record<string, string> = { "x-grippy-raw": "1" };
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    out[lower === "content-encoding" || lower === "content-length" ? `x-grippy-${lower}` : k] = v;
  }
  if (size !== undefined) out["x-grippy-content-length"] = String(size);
  const payload = head || bytes === null ? null : Buffer.isBuffer(bytes) ? new Uint8Array(bytes) : bytes;
  return new Response(payload, { status, headers: out });
}

/** Réponse JSON au format Flask jsonify (clés triées, ASCII, retour à la ligne final). */
export function legacyJson(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return rawResponse(jsonifyBody(value), { status, headers: { "Content-Type": "application/json", ...headers } });
}

export const flask404 = () => rawResponse(FLASK_404, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });

/** Redirection 302 relative, comme Flask. */
export const flaskRedirect = (location: string) =>
  rawResponse(flaskRedirectBody(location), { status: 302, headers: { "Content-Type": "text/html; charset=utf-8", Location: location } });

/** Jeton Bearer de l'API (learn). */
export function hasApiToken(request: Request) {
  return !!config.apiToken && safeEqual(request.headers.get("authorization") ?? "", `Bearer ${config.apiToken}`);
}

export const unauthorized = () => legacyJson({ error: "Unauthorized" }, 401);

/** Utilisateur connecté (cookie de session), ou null. */
export async function sessionUser() {
  return verifySession(config.secretKey, (await cookies()).get(SESSION_COOKIE)?.value);
}

/** Vérifie la session dans un gestionnaire ; renvoie la redirection à répondre sinon. */
export async function requireSession(): Promise<Response | null> {
  return (await sessionUser()) ? null : flaskRedirect("/login");
}

/** JSON de l'interface v2. */
export const json = (value: unknown, status = 200) => Response.json(value, { status });
export const jsonError = (message: string, status = 400) => Response.json({ error: message }, { status });
