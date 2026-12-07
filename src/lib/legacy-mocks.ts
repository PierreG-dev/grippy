// Points d'entrée de l'ancienne gestion des routes (/admin/mock, /api/admin/mock), à l'identique.
import { legacyJson } from "./http";
import { MOCK_PREFIX } from "./mock-engine";
import { JsonSyntaxError, parseLossless, pyDumpIndent, type PyValue, PyNumber } from "./pyjson";
import { deleteRoute, getRoute, upsertRoute } from "./routes";

/** « Vrai » au sens de Python : None, False, 0, "", [] et {} sont faux. */
function pyTruthy(v: PyValue | undefined): boolean {
  if (v == null || v === false || v === "") return false;
  if (v instanceof PyNumber) return Number(v.literal) !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v).length > 0;
  return true;
}

export async function legacyCreateMock(request: Request) {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return legacyJson({ error: "Unsupported Media Type" }, 415);
  }
  let data: PyValue;
  try {
    data = parseLossless(await request.text());
  } catch (err) {
    if (err instanceof JsonSyntaxError) return legacyJson({ error: "Bad Request" }, 400);
    throw err;
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || data instanceof PyNumber) {
    return legacyJson({ error: "Internal Server Error" }, 500);
  }

  const path = data.path;
  const response = data.response;
  if (!pyTruthy(path) || !pyTruthy(response)) return legacyJson({ error: "Path and response are required" }, 400);
  if (typeof path !== "string" || !path.startsWith(MOCK_PREFIX)) return legacyJson({ error: "Path must start with /api/mock/" }, 400);
  const method = typeof data.method === "string" ? data.method.toUpperCase() : "GET";

  // Une route créée par l'ancien point d'entrée garde l'ancien format de réponse.
  const existing = getRoute(path);
  upsertRoute({
    path,
    method,
    body: pyDumpIndent(response, false),
    legacy: true,
    group: existing?.group ?? null,
    options: null,
  });
  return legacyJson({ message: "Mock added", path });
}

export function legacyDeleteMock(segments: string[]) {
  if (deleteRoute(MOCK_PREFIX + segments.join("/"))) return legacyJson({ message: "Mock deleted" });
  return legacyJson({ error: "Mock not found" }, 404);
}
