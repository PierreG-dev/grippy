// Calcul de la réponse d'une route mock. Module pur : aucune entrée/sortie, testable seul.
import { jsonifyBody, parseLossless } from "./pyjson";

export const MOCK_PREFIX = "/api/mock/";

/** Options d'une nouvelle route. Tout est facultatif : sans options, la route est statique. */
export interface RouteOptions {
  collection?: CollectionOptions;
  behavior?: BehaviorOptions;
  // Plus tard, sans migration : sandbox, auth, templates…
  [future: string]: unknown;
}

export interface CollectionOptions {
  enabled: boolean;
  /** Chemin des clés jusqu'au tableau exposé ; [] : la racine. */
  source: string[];
  idField: string;
  byId: boolean;
  filters: boolean;
  search: boolean;
  sort: boolean;
  paginate: boolean;
  pageSize: number;
}

export interface BehaviorOptions {
  enabled: boolean;
  delayMs: number;
  /** Code forcé ; null : normal. */
  status: number | null;
  /** Taux d'échec aléatoire, en pourcentage. */
  failRate: number;
  /** Autorise _delay, _status et _fail dans l'URL. */
  allowUrlOverrides: boolean;
}

export interface MockRoute {
  path: string;
  method: string;
  body: string;
  legacy: boolean;
  options: RouteOptions | null;
}

export interface MockResult {
  status: number;
  body: string;
  contentType: string;
  headers?: Record<string, string>;
  delayMs?: number;
}

export const LIMITS = { maxDelayMs: 10_000, maxLimit: 1000 };

const RESERVED = new Set(["q", "_sort", "_order", "_page", "_limit", "_delay", "_status", "_fail"]);

const LEGACY_NOT_FOUND: MockResult = { status: 400, body: jsonifyBody({ error: "NOT FOUND" }), contentType: "application/json" };

const json = (status: number, value: unknown, headers?: Record<string, string>): MockResult => ({
  status,
  body: JSON.stringify(value, null, 2),
  contentType: "application/json; charset=utf-8",
  headers,
});

const STATUS_TEXT: Record<number, string> = {
  400: "Requête invalide",
  401: "Non authentifié",
  403: "Interdit",
  404: "Introuvable",
  409: "Conflit",
  418: "Je suis une théière",
  422: "Données invalides",
  429: "Trop de requêtes",
  500: "Erreur serveur",
  502: "Mauvaise passerelle",
  503: "Service indisponible",
  504: "Délai dépassé",
};

/** Corps renvoyé par une erreur simulée. */
export const errorBody = (status: number) => ({ error: STATUS_TEXT[status] ?? `Erreur ${status}`, status });

/** Valeur au bout d'un chemin de clés. */
function at(value: unknown, keys: string[]): unknown {
  return keys.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), value);
}

function replaceAt(value: unknown, keys: string[], replacement: unknown): unknown {
  if (!keys.length) return replacement;
  const [k, ...rest] = keys;
  const obj = value as Record<string, unknown>;
  return { ...obj, [k]: replaceAt(obj[k], rest, replacement) };
}

/** Tableaux trouvés dans le JSON (jusqu'à 3 niveaux), pour l'interface. */
export function findArrays(value: unknown, keys: string[] = [], depth = 0): { source: string[]; length: number; fields: string[] }[] {
  const out: { source: string[]; length: number; fields: string[] }[] = [];
  if (Array.isArray(value)) {
    const first = value.find((x) => x && typeof x === "object" && !Array.isArray(x)) as Record<string, unknown> | undefined;
    out.push({ source: keys, length: value.length, fields: first ? Object.keys(first) : [] });
  } else if (value && typeof value === "object" && depth < 3) {
    for (const [k, v] of Object.entries(value)) out.push(...findArrays(v, [...keys, k], depth + 1));
  }
  return out;
}

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function containsText(value: unknown, needle: string): boolean {
  if (value == null) return false;
  if (typeof value === "object") return Object.values(value).some((v) => containsText(v, needle));
  return normalize(String(value)).includes(needle);
}

function compare(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "fr", { numeric: true, sensitivity: "base" });
}

/** Compare une valeur à un paramètre d'URL (nombre si les deux le sont). */
function compareParam(value: unknown, param: string): number {
  const n = Number(param);
  if (typeof value === "number" && param.trim() !== "" && !Number.isNaN(n)) return value - n;
  return compare(value, param);
}

const fieldOf = (el: unknown, field: string) => at(el, field.split("."));

function applyCollection(items: unknown[], c: CollectionOptions, query: URLSearchParams) {
  let list = items;
  const fields = new Set(items.flatMap((x) => (x && typeof x === "object" ? Object.keys(x) : [])));
  const known = (f: string) => fields.has(f.split(".")[0]);

  if (c.filters) {
    for (const key of new Set(query.keys())) {
      if (RESERVED.has(key)) continue;
      const values = query.getAll(key);
      const range = /^(.+)_(gte|lte)$/.exec(key);
      if (range && known(range[1])) {
        const [, field, op] = range;
        list = list.filter((el) => {
          const v = fieldOf(el, field);
          if (v == null) return false;
          const d = compareParam(v, values[0]);
          return op === "gte" ? d >= 0 : d <= 0;
        });
      } else if (known(key)) {
        list = list.filter((el) => values.some((p) => String(fieldOf(el, key)) === p));
      }
    }
  }

  const q = query.get("q");
  if (c.search && q) {
    const needle = normalize(q);
    list = list.filter((el) => containsText(el, needle));
  }

  const sortField = query.get("_sort");
  if (c.sort && sortField && known(sortField)) {
    const dir = query.get("_order")?.toLowerCase() === "desc" ? -1 : 1;
    list = [...list].sort((a, b) => dir * compare(fieldOf(a, sortField), fieldOf(b, sortField)));
  }

  const total = list.length;
  if (c.paginate && query.has("_page")) {
    const limit = clampInt(query.get("_limit"), 1, LIMITS.maxLimit, c.pageSize || 10);
    const page = clampInt(query.get("_page"), 1, Number.MAX_SAFE_INTEGER, 1);
    list = list.slice((page - 1) * limit, page * limit);
  }
  return { list, total };
}

function clampInt(raw: string | null, min: number, max: number, fallback: number) {
  const n = raw == null || raw.trim() === "" ? NaN : Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Réponse d'une nouvelle route ; `rest` est la partie d'URL après le chemin de la route ("" ou "/<id>"). */
function respondNew(route: MockRoute, rest: string, query: URLSearchParams, random: () => number): MockResult {
  const o = route.options ?? {};
  const beh = o.behavior?.enabled ? o.behavior : null;
  const col = o.collection?.enabled ? o.collection : null;

  // Comportement : délai, code forcé, échec aléatoire.
  let delayMs = beh ? clampInt(String(beh.delayMs), 0, LIMITS.maxDelayMs, 0) : 0;
  let status = beh?.status ?? null;
  let failRate = beh ? beh.failRate : 0;
  if (beh?.allowUrlOverrides) {
    if (query.has("_delay")) delayMs = clampInt(query.get("_delay"), 0, LIMITS.maxDelayMs, delayMs);
    if (query.has("_status")) {
      const s = clampInt(query.get("_status"), 100, 599, 0);
      if (s) status = s;
    }
    if (query.has("_fail")) failRate = clampInt(query.get("_fail"), 0, 100, failRate);
  }
  const withDelay = (r: MockResult): MockResult => ({ ...r, delayMs });

  if (failRate > 0 && random() * 100 < failRate) return withDelay(json(500, errorBody(500)));
  if (status && status >= 400) return withDelay(json(status, errorBody(status)));

  if (!col) {
    if (rest) return LEGACY_NOT_FOUND;
    return withDelay({ status: status ?? 200, body: route.body, contentType: "application/json; charset=utf-8" });
  }

  const doc = JSON.parse(route.body) as unknown;
  const items = at(doc, col.source);
  if (!Array.isArray(items)) return withDelay(json(500, { error: "Le tableau exposé est introuvable dans le JSON de la route" }));

  if (rest) {
    const id = decodeURIComponent(rest.slice(1));
    if (!col.byId || id.includes("/")) return withDelay(json(404, errorBody(404)));
    const item = items.find((el) => el && typeof el === "object" && String((el as Record<string, unknown>)[col.idField]) === id);
    return withDelay(item === undefined ? json(404, errorBody(404)) : json(status ?? 200, item));
  }

  const { list, total } = applyCollection(items, col, query);
  const unchanged = list.length === items.length && list.every((x, i) => x === items[i]);
  const headers = { "X-Total-Count": String(total), "Access-Control-Expose-Headers": "X-Total-Count" };
  // Sans paramètre utile, la réponse reste le JSON saisi, à l'identique.
  if (unchanged) return withDelay({ status: status ?? 200, body: route.body, contentType: "application/json; charset=utf-8", headers });
  return withDelay(json(status ?? 200, replaceAt(doc, col.source, list), headers));
}

/**
 * Trouve la route et calcule la réponse.
 * `pathname` est le chemin brut de la requête (/api/mock/...), sans la chaîne de requête.
 */
export function resolveMock(
  routes: Map<string, MockRoute>,
  method: string,
  pathname: string,
  query: URLSearchParams,
  random: () => number = Math.random,
): MockResult {
  // Comme en production : les « // » sont fusionnés.
  const path = pathname.replace(/\/{2,}/g, "/");
  const m = method === "HEAD" ? "GET" : method;

  const exact = routes.get(path);
  if (exact) {
    if (exact.method !== m) return LEGACY_NOT_FOUND;
    if (exact.legacy) return { status: 200, body: jsonifyBody(parseLossless(exact.body)), contentType: "application/json" };
    return respondNew(exact, "", query, random);
  }

  // Accès par identifiant d'une collection : /<route>/<id>.
  const slash = path.lastIndexOf("/");
  const parent = routes.get(path.slice(0, slash));
  if (parent && !parent.legacy && parent.options?.collection?.enabled && path.length > slash + 1) {
    if (parent.method !== m) return LEGACY_NOT_FOUND;
    return respondNew(parent, path.slice(slash), query, random);
  }

  return LEGACY_NOT_FOUND;
}
