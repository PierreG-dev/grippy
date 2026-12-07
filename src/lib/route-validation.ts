import { findArrays, LIMITS, MOCK_PREFIX, type BehaviorOptions, type CollectionOptions, type RouteOptions } from "./mock-engine";
import { JsonSyntaxError, parseLossless } from "./pyjson";
import type { Route, RouteInput } from "./routes";

/** Données du formulaire de route. */
export interface RouteForm {
  /** Chemin sous /api/mock/ (avec ou sans ce préfixe). */
  path: string;
  group: string;
  method: string;
  body: string;
  options: RouteOptions | null;
}

export const METHODS = ["GET", "POST"] as const;

/** Retire le préfixe /api/mock/ et les « / » superflus. */
export function normalizeRoutePath(path: string) {
  return path
    .trim()
    .replace(/^\/+/, "")
    .replace(/^api\/mock\/+/, "")
    .replace(/\/{2,}/g, "/");
}

/** Position lisible d'une erreur JSON. */
export function jsonErrorMessage(text: string, err: JsonSyntaxError) {
  const before = text.slice(0, err.position);
  const line = before.split("\n").length;
  const col = err.position - before.lastIndexOf("\n");
  return `JSON invalide, ligne ${line}, colonne ${col} : ${err.message}`;
}

function cleanCollection(c: CollectionOptions, doc: unknown): CollectionOptions | string {
  const arrays = findArrays(doc);
  const found = arrays.find((a) => a.source.join("\u0000") === c.source.join("\u0000"));
  if (!found) return "Collection : le tableau choisi n'existe pas dans le JSON.";
  return {
    enabled: true,
    source: found.source,
    idField: String(c.idField || "id"),
    byId: !!c.byId,
    filters: !!c.filters,
    search: !!c.search,
    sort: !!c.sort,
    paginate: !!c.paginate,
    pageSize: Math.min(LIMITS.maxLimit, Math.max(1, Math.floor(Number(c.pageSize) || 10))),
  };
}

function cleanBehavior(b: BehaviorOptions): BehaviorOptions {
  const status = b.status == null ? null : Math.floor(Number(b.status));
  return {
    enabled: true,
    delayMs: Math.min(LIMITS.maxDelayMs, Math.max(0, Math.floor(Number(b.delayMs) || 0))),
    status: status && status >= 100 && status <= 599 ? status : null,
    failRate: Math.min(100, Math.max(0, Math.round(Number(b.failRate) || 0))),
    allowUrlOverrides: !!b.allowUrlOverrides,
  };
}

/** Valide le formulaire. Une route existante (legacy) garde son format et n'a pas d'options. */
export function validateRouteInput(form: RouteForm, previous: Route | null): { ok: true; input: RouteInput } | { ok: false; error: string } {
  const legacy = previous?.legacy ?? false;
  const rel = normalizeRoutePath(form.path);
  const path = MOCK_PREFIX + rel;

  if (!rel) return { ok: false, error: "Le chemin est obligatoire." };
  const unchanged = previous && previous.path === path;
  if (!unchanged) {
    if (rel.endsWith("/")) return { ok: false, error: "Le chemin ne doit pas finir par « / »." };
    if (!/^[A-Za-z0-9._~\-/]+$/.test(rel)) {
      return { ok: false, error: "Chemin : lettres sans accent, chiffres, « - », « _ », « . », « ~ » et « / » seulement." };
    }
  }

  const method = form.method.toUpperCase();
  if (!(METHODS as readonly string[]).includes(method) && !(legacy && method === previous?.method)) {
    return { ok: false, error: "Méthode : GET ou POST." };
  }

  let doc: unknown;
  try {
    parseLossless(form.body);
    doc = JSON.parse(form.body);
  } catch (err) {
    if (err instanceof JsonSyntaxError) return { ok: false, error: jsonErrorMessage(form.body, err) };
    return { ok: false, error: "JSON invalide." };
  }

  let options: RouteOptions | null = null;
  if (!legacy && form.options) {
    const out: RouteOptions = {};
    const c = form.options.collection;
    if (c?.enabled) {
      const cleaned = cleanCollection(c, doc);
      if (typeof cleaned === "string") return { ok: false, error: cleaned };
      out.collection = cleaned;
    }
    if (form.options.behavior?.enabled) out.behavior = cleanBehavior(form.options.behavior);
    options = Object.keys(out).length ? out : null;
  }

  return {
    ok: true,
    input: { path, method, body: form.body, legacy, group: form.group.trim().slice(0, 80) || null, options },
  };
}
