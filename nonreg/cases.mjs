// Liste des requêtes rejouées contre l'ancienne et la nouvelle version.
//
// Chaque cas : { id, method, path, headers?, body?, compare }
//   compare.body : "exact" (octets), "sha256" (gros fichiers) ou "none" (HTML d'interface)
//   compare.headers : en-têtes comparés strictement

const MOCK_HEADERS = [
  "content-type",
  "content-length",
  "access-control-allow-origin",
  "access-control-allow-methods",
  "access-control-allow-headers",
];
const FILE_HEADERS = [
  "content-type",
  "content-length",
  "content-disposition",
  "content-encoding",
  "cache-control",
  "access-control-allow-origin",
  "access-control-expose-headers",
  "last-modified",
  "etag",
];
const JSON_HEADERS = ["content-type", "content-length"];

const mockCase = (id, method, path, extra = {}) => ({
  id,
  method,
  path,
  compare: { body: "exact", headers: MOCK_HEADERS },
  ...extra,
});

/** Différences voulues (signalées, non bloquantes), par identifiant de cas. */
export const KNOWN_CHANGES = {
  "admin GET /admin/mocks/download sans session": "lien cassé (404) réparé : protégé par la connexion comme le reste de l'administration",
  "login POST identifiants faux": "échec de connexion : redirection vers /login avec le message, au lieu d'une page 200",
  "mock HEAD route existante":
    "HEAD : la production répond 400 (code Flask) ou 200 (cache de l'hébergeur) selon les appels ; la v2 répond comme GET (200)",
  "file GET metadata.json": "l'ancien fichier de métadonnées (noms d'origine de tous les fichiers) n'est plus public : 404",
};

/** Comparaisons corrigées après coup (appliquées au rejeu d'une capture existante), par identifiant. */
export const COMPARE_OVERRIDES = {
  // Page 404 servie par Apache chez l'hébergeur actuel, pas par l'application.
  "mock GET slash encodé": { body: "none", headers: ["content-type"] },
};

/**
 * Comparaison appliquée au rejeu d'un cas.
 * Changement voulu : les fichiers compressés (.gz…) ne sont plus servis avec Content-Encoding
 * (le navigateur les décompressait en gardant le nom .gz). Contenu et autres en-têtes : identiques.
 * Changement voulu : fichiers mis en cache un an (Cache-Control immutable au lieu de no-cache)
 * et requêtes Range acceptées (Content-Range et Accept-Ranges exposés en CORS).
 */
const FILE_HEADERS_CHANGED = ["cache-control", "access-control-expose-headers"];

export function compareFor(c) {
  if (COMPARE_OVERRIDES[c.id]) return COMPARE_OVERRIDES[c.id];
  if (c.id.startsWith("file GET ")) {
    const gz = /\.(gz|bz2|xz|br|Z)$/.test(c.path);
    const skip = (h) => FILE_HEADERS_CHANGED.includes(h) || (gz && h === "content-encoding");
    return { ...c.compare, headers: c.compare.headers.filter((h) => !skip(h)) };
  }
  return c.compare;
}

export function buildCases(inventory) {
  const cases = [];
  const routes = Object.keys(inventory.mocks).sort();

  // --- A2. Routes mock existantes
  for (const route of routes) {
    const { method } = inventory.mocks[route];
    const other = method === "GET" ? "POST" : "GET";
    cases.push(mockCase(`mock ${method} ${route}`, method, route));
    cases.push(mockCase(`mock ${other} ${route} (mauvaise méthode)`, other, route));
    cases.push(mockCase(`mock OPTIONS ${route}`, "OPTIONS", route));
    cases.push(mockCase(`mock ${method} ${route}?id=3 (paramètres ignorés)`, method, `${route}?id=3`));
    cases.push(mockCase(`mock ${method} ${route}/ (slash final)`, method, `${route}/`));
  }

  // --- A2. Cas d'erreur
  const first = routes[0];
  const nested = routes.find((r) => r.slice("/api/mock/".length).includes("/"));
  cases.push(
    mockCase("mock GET route inconnue", "GET", "/api/mock/route-qui-n-existe-pas"),
    mockCase("mock POST route inconnue", "POST", "/api/mock/route-qui-n-existe-pas", {
      headers: { "content-type": "application/json" },
      body: "{}",
    }),
    mockCase("mock GET sous-chemin inconnu", "GET", "/api/mock/a/b/c"),
    mockCase("mock OPTIONS route inconnue", "OPTIONS", "/api/mock/route-qui-n-existe-pas"),
    mockCase("mock HEAD route existante", "HEAD", first),
    mockCase("mock GET majuscules", "GET", first.toUpperCase().replace("/API/MOCK/", "/api/mock/")),
    mockCase("mock GET double slash", "GET", first.replace("/api/mock/", "/api/mock//")),
    mockCase("mock GET /api/mock/ vide", "GET", "/api/mock/", { compare: { body: "none", headers: ["content-type"] } }),
    mockCase("mock GET /api/mock sans slash", "GET", "/api/mock", { compare: { body: "none", headers: ["content-type"] } }),
  );
  if (nested) {
    cases.push(mockCase("mock GET slash encodé", "GET", nested.replace(/\/(?=[^/]*$)/, "%2F"), { compare: { body: "none", headers: ["content-type"] } }));
  }

  // --- A1. Fichiers
  for (const entry of inventory.stored) {
    cases.push({
      id: `file GET ${entry.name}`,
      method: "GET",
      path: `/files/${entry.name}`,
      compare: { body: "sha256", headers: FILE_HEADERS },
    });
  }
  const orphans = Object.keys(inventory.metadata).filter((n) => !inventory.stored.some((e) => e.name === n));
  for (const name of orphans) {
    cases.push({ id: `file GET ${name} (métadonnée sans fichier)`, method: "GET", path: `/files/${name}`, compare: { body: "none", headers: [] } });
  }
  const sample = inventory.stored[0]?.name;
  cases.push(
    { id: "file GET inconnu", method: "GET", path: "/files/00000000000000000000000000000000.zip", compare: { body: "none", headers: [] } },
    { id: "file GET metadata.json", method: "GET", path: "/files/metadata.json", compare: { body: "none", headers: ["content-type", "content-disposition", "access-control-allow-origin"] } },
    { id: "file GET majuscules", method: "GET", path: `/files/${sample.toUpperCase()}`, compare: { body: "none", headers: [] } },
    { id: "file GET avec paramètres", method: "GET", path: `/files/${sample}?v=1`, compare: { body: "sha256", headers: FILE_HEADERS } },
  );

  // --- A3. Icônes
  for (const icon of ["zip", "pdf", "file", "image", "audio", "png"]) {
    cases.push({ id: `icône ${icon}`, method: "GET", path: `/static/icons/${icon}.png`, compare: { body: "none", headers: [] } });
  }

  // --- E. API à jeton, sans jeton : 401, aucune action
  const unauthorized = { body: "exact", headers: JSON_HEADERS };
  cases.push(
    { id: "api POST /api/upload sans jeton", method: "POST", path: "/api/upload", compare: unauthorized },
    { id: "api GET /api/files sans jeton", method: "GET", path: "/api/files", compare: unauthorized },
    { id: "api DELETE /api/delete sans jeton", method: "DELETE", path: "/api/delete/00000000000000000000000000000000.zip", compare: unauthorized },
    { id: "api GET /api/backup sans jeton", method: "GET", path: "/api/backup", compare: unauthorized },
    { id: "api POST /api/admin/mock sans jeton", method: "POST", path: "/api/admin/mock", compare: unauthorized },
    { id: "api DELETE /api/admin/mock sans jeton", method: "DELETE", path: "/api/admin/mock/route-qui-n-existe-pas", compare: unauthorized },
    { id: "api mauvais jeton", method: "GET", path: "/api/files", headers: { authorization: "Bearer mauvais-jeton" }, compare: unauthorized },
  );

  // --- B. Administration sans session : redirection vers /login, aucune action
  const redirect = { body: "none", headers: ["location"] };
  for (const [method, path] of [
    ["GET", "/"],
    ["GET", "/?sort=size&order=asc"],
    ["GET", "/mocks"],
    ["GET", "/admin/mocks.json"],
    ["POST", "/admin/mock"],
    ["DELETE", "/admin/mock/route-qui-n-existe-pas"],
    ["GET", "/logout"],
  ]) {
    cases.push({ id: `admin ${method} ${path} sans session`, method, path, compare: redirect });
  }
  cases.push(
    { id: "login GET", method: "GET", path: "/login", compare: { body: "none", headers: [] } },
    {
      id: "login POST identifiants faux",
      method: "POST",
      path: "/login",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "username=nonreg-inconnu&password=nonreg-faux",
      compare: { body: "none", headers: [] },
    },
    { id: "admin GET /admin/mocks/download sans session", method: "GET", path: "/admin/mocks/download", compare: { body: "none", headers: [] } },
  );

  return cases;
}

/**
 * Cas authentifiés, lancés seulement par Pierre avec GRIPPY_API_TOKEN.
 * Lecture seule, sauf `withUpload` : envoi d'un petit fichier puis suppression.
 */
export function buildTokenCases({ withUpload }) {
  const cases = [
    { id: "api GET /api/files", method: "GET", path: "/api/files", auth: true, compare: { body: "none", headers: ["content-type"] } },
    { id: "api DELETE /api/delete inconnu", method: "DELETE", path: "/api/delete/00000000000000000000000000000000.zip", auth: true, compare: { body: "exact", headers: JSON_HEADERS } },
    { id: "api DELETE /api/admin/mock inconnu", method: "DELETE", path: "/api/admin/mock/route-qui-n-existe-pas", auth: true, compare: { body: "exact", headers: JSON_HEADERS } },
    { id: "api POST /api/upload sans fichier", method: "POST", path: "/api/upload", auth: true, multipart: null, compare: { body: "exact", headers: JSON_HEADERS } },
    { id: "api POST /api/admin/mock sans corps", method: "POST", path: "/api/admin/mock", auth: true, headers: { "content-type": "application/json" }, body: "{}", compare: { body: "exact", headers: JSON_HEADERS } },
  ];
  if (withUpload) {
    cases.push({
      id: "api POST /api/upload (envoi puis suppression)",
      method: "POST",
      path: "/api/upload",
      auth: true,
      multipart: { field: "file", filename: "Test nonreg été (1).txt", content: "grippy nonreg\n" },
      cleanup: true,
      compare: { body: "upload", headers: JSON_HEADERS },
    });
  }
  return cases;
}
