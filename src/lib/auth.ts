// Session admin : cookie signé (HMAC-SHA256), sans état côté serveur.
// Utilisable dans proxy.ts comme dans les gestionnaires de route (Web Crypto uniquement).

export const SESSION_COOKIE = "grippy_session";
export const SESSION_HOURS = 12;
export const REMEMBER_DAYS = 30;

const encoder = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array) {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSession(secret: string, user: string, remember: boolean) {
  const exp = Date.now() + (remember ? REMEMBER_DAYS * 24 : SESSION_HOURS) * 3600_000;
  const payload = b64url(encoder.encode(JSON.stringify({ u: user, exp })));
  return { value: `${payload}.${await hmac(secret, payload)}`, maxAge: remember ? REMEMBER_DAYS * 24 * 3600 : undefined };
}

export async function verifySession(secret: string, value: string | undefined): Promise<string | null> {
  if (!value || !secret) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig || !timingSafeEqual(sig, await hmac(secret, payload))) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u: string; exp: number };
    return exp > Date.now() ? u : null;
  } catch {
    return null;
  }
}

/** Comparaison à temps constant de deux secrets (identifiants, jeton). */
export function safeEqual(a: string, b: string) {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
