import { db } from "./db";
import { MOCK_PREFIX, type MockRoute, type RouteOptions } from "./mock-engine";
import { parseLossless } from "./pyjson";

export interface RouteRow {
  path: string;
  method: string;
  body: string;
  legacy: number;
  group_name: string | null;
  options: string | null;
  created_at: string;
  updated_at: string;
}

export interface Route extends MockRoute {
  group: string | null;
  createdAt: string;
  updatedAt: string;
}

export const toRoute = (r: RouteRow): Route => ({
  path: r.path,
  method: r.method,
  body: r.body,
  legacy: !!r.legacy,
  options: r.options ? (JSON.parse(r.options) as RouteOptions) : null,
  group: r.group_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listRoutes(): Route[] {
  return (db().prepare("SELECT * FROM routes ORDER BY path").all() as RouteRow[]).map(toRoute);
}

export function getRoute(path: string): Route | undefined {
  const row = db().prepare("SELECT * FROM routes WHERE path = ?").get(path) as RouteRow | undefined;
  return row && toRoute(row);
}

// Petite table : relue à chaque appel, donc toujours à jour.
export function routeMap(): Map<string, MockRoute> {
  return new Map(listRoutes().map((r) => [r.path, r]));
}

export interface RouteInput {
  path: string;
  method: string;
  body: string;
  legacy: boolean;
  group: string | null;
  options: RouteOptions | null;
}

export function upsertRoute(input: RouteInput, previousPath?: string) {
  const now = new Date().toISOString();
  db().transaction(() => {
    const prev = getRoute(previousPath ?? input.path);
    if (previousPath && previousPath !== input.path) db().prepare("DELETE FROM routes WHERE path = ?").run(previousPath);
    db()
      .prepare(
        `INSERT INTO routes (path, method, body, legacy, group_name, options, created_at, updated_at)
         VALUES (@path, @method, @body, @legacy, @group, @options, @created, @now)
         ON CONFLICT(path) DO UPDATE SET method = excluded.method, body = excluded.body, legacy = excluded.legacy,
           group_name = excluded.group_name, options = excluded.options, updated_at = excluded.updated_at`,
      )
      .run({
        ...input,
        legacy: input.legacy ? 1 : 0,
        options: input.options ? JSON.stringify(input.options) : null,
        created: prev?.createdAt ?? now,
        now,
      });
  })();
}

export function deleteRoute(path: string): boolean {
  return db().prepare("DELETE FROM routes WHERE path = ?").run(path).changes > 0;
}

/** Contenu de l'ancien /admin/mocks.json : { "<chemin>": { method, response } }. */
export function legacyMocksObject(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const r of listRoutes()) {
    out[r.path] = { method: r.method, response: parseLossless(r.body) };
  }
  return out;
}

/** Chemin relatif affiché (sans /api/mock/). */
export const shortPath = (path: string) => (path.startsWith(MOCK_PREFIX) ? path.slice(MOCK_PREFIX.length) : path);
