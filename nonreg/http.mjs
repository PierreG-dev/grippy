import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";

// En-têtes jamais comparés (propres au serveur ou à la connexion).
const IGNORED = new Set(["date", "server", "connection", "keep-alive", "status", "transfer-encoding", "vary", "x-powered-by"]);

/** Requête HTTP brute : aucun décodage du corps (Content-Encoding compris), aucune redirection suivie. */
function rawRequest(url, { method, headers, body }) {
  const lib = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, { method, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(120_000, () => req.destroy(new Error("timeout")));
    if (body) req.end(body);
    else req.end();
  });
}

function multipartBody(part) {
  const boundary = `----nonreg${crypto.randomBytes(8).toString("hex")}`;
  const chunks = [];
  if (part) {
    chunks.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="${part.field}"; filename="${part.filename}"\r\nContent-Type: text/plain\r\n\r\n`,
      part.content,
      "\r\n",
    );
  }
  chunks.push(`--${boundary}--\r\n`);
  return { body: Buffer.from(chunks.join(""), "utf8"), contentType: `multipart/form-data; boundary=${boundary}` };
}

/** Exécute un cas contre `base` et renvoie une réponse sérialisable. */
export async function run(base, c, { token } = {}) {
  const headers = { "accept-encoding": "identity", ...(c.headers ?? {}) };
  if (c.auth) headers.authorization = `Bearer ${token}`;

  let body = c.body;
  if (c.multipart !== undefined) {
    const mp = multipartBody(c.multipart);
    body = mp.body;
    headers["content-type"] = mp.contentType;
  }
  if (body) headers["content-length"] = String(Buffer.byteLength(body));

  const started = performance.now();
  const res = await rawRequest(new URL(c.path, base), { method: c.method, headers, body });
  const ms = Math.round(performance.now() - started);

  const kept = {};
  for (const [k, v] of Object.entries(res.headers)) if (!IGNORED.has(k)) kept[k] = Array.isArray(v) ? v.join(", ") : v;

  return {
    status: res.status,
    headers: kept,
    size: res.body.length,
    sha256: crypto.createHash("sha256").update(res.body).digest("hex"),
    // Corps gardé en entier s'il est petit (routes, erreurs), sinon seulement l'empreinte.
    body: res.body.length <= 256 * 1024 ? res.body.toString("base64") : null,
    ms,
  };
}

/**
 * Exécute une liste de cas avec une concurrence limitée.
 * opts.delayMs : pause entre deux requêtes d'un même fil.
 * opts.stopOn429 : arrête tout au premier 429 (anti-abus de l'hébergeur) ; les cas restants restent vides.
 */
export async function runAll(base, cases, opts = {}, concurrency = 4, onProgress = () => {}) {
  const results = new Array(cases.length);
  let next = 0;
  let done = 0;
  let stopped = false;
  async function worker() {
    while (next < cases.length && !stopped) {
      const i = next++;
      try {
        results[i] = await run(base, cases[i], opts);
      } catch (err) {
        results[i] = { error: String(err?.code ?? err?.message ?? err) };
      }
      if (opts.stopOn429 && results[i].status === 429) {
        stopped = true;
        results[i] = undefined;
      }
      onProgress(++done, cases.length);
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

/** Remplace l'origine du serveur pour comparer des réponses venant d'hôtes différents. */
export function neutralize(text, base) {
  // Le schéma compte (learn stocke les liens renvoyés) : seule l'origine exacte est neutralisée.
  return text.replaceAll(new URL(base).origin, "<BASE>");
}
