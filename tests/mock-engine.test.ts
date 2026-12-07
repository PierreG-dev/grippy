import { describe, expect, it } from "vitest";
import { resolveMock, type MockRoute, type RouteOptions } from "@/lib/mock-engine";
import { validateRouteInput } from "@/lib/route-validation";

const heros = {
  agence: "Héros & Associés",
  heros: [
    { id: 1, nom: "Gaston", specialite: "Vampires", tarifJour: 420, note: 4.5 },
    { id: 2, nom: "Éloïse", specialite: "Dragons", tarifJour: 380, note: 3.9 },
    { id: 3, nom: "Bernard", specialite: "Vampires", tarifJour: 510, note: 4.8 },
    { id: 4, nom: "Zoé", specialite: "Fantômes", tarifJour: 300, note: 4.1 },
  ],
};
const body = JSON.stringify(heros, null, 2);

const collection = (over: Partial<NonNullable<RouteOptions["collection"]>> = {}): RouteOptions => ({
  collection: { enabled: true, source: ["heros"], idField: "id", byId: true, filters: true, search: true, sort: true, paginate: true, pageSize: 2, ...over },
});

function setup(routes: Partial<MockRoute>[]) {
  return new Map(routes.map((r) => [r.path!, { method: "GET", body, legacy: false, options: null, ...r } as MockRoute]));
}

const call = (routes: Map<string, MockRoute>, url: string, method = "GET", random = () => 0.99) => {
  const u = new URL(url, "http://x");
  const r = resolveMock(routes, method, u.pathname, u.searchParams, random);
  return { ...r, json: (() => { try { return JSON.parse(r.body); } catch { return undefined; } })() };
};

describe("routes existantes (format legacy)", () => {
  const routes = setup([{ path: "/api/mock/old", legacy: true, body: '{"b":1,"a":"é","n":1.0}' }]);

  it("clés triées, ASCII, retour à la ligne", () => {
    const r = call(routes, "/api/mock/old?id=3");
    expect(r.status).toBe(200);
    expect(r.contentType).toBe("application/json");
    expect(r.body).toBe('{"a":"\\u00e9","b":1,"n":1.0}\n');
  });

  it("400 NOT FOUND : inconnue, mauvaise méthode, slash final", () => {
    for (const [url, m] of [["/api/mock/nope", "GET"], ["/api/mock/old", "POST"], ["/api/mock/old/", "GET"], ["/api/mock/old/1", "GET"]]) {
      const r = call(routes, url, m);
      expect(r.status).toBe(400);
      expect(r.body).toBe('{"error":"NOT FOUND"}\n');
    }
  });

  it("HEAD se comporte comme GET, « // » fusionnés", () => {
    expect(call(routes, "/api/mock/old", "HEAD").status).toBe(200);
    expect(call(routes, "/api/mock//old").status).toBe(200);
  });
});

describe("nouvelles routes statiques", () => {
  it("JSON renvoyé tel que saisi", () => {
    const routes = setup([{ path: "/api/mock/s", body: '{ "z": 1, "é": "à" }' }]);
    const r = call(routes, "/api/mock/s?x=1");
    expect(r.body).toBe('{ "z": 1, "é": "à" }');
    expect(r.contentType).toContain("charset=utf-8");
  });

  it("une sous-adresse d'une route statique reste une 400 générale", () => {
    const routes = setup([{ path: "/api/mock/s" }]);
    expect(call(routes, "/api/mock/s/1").status).toBe(400);
  });
});

describe("Collection", () => {
  const routes = setup([{ path: "/api/mock/heros", options: collection() }]);

  it("sans paramètre : JSON saisi, X-Total-Count", () => {
    const r = call(routes, "/api/mock/heros");
    expect(r.body).toBe(body);
    expect(r.headers?.["X-Total-Count"]).toBe("4");
  });

  it("accès par identifiant, 404 si absent", () => {
    expect(call(routes, "/api/mock/heros/3").json).toMatchObject({ id: 3, nom: "Bernard" });
    const missing = call(routes, "/api/mock/heros/999");
    expect(missing.status).toBe(404);
  });

  it("filtres égalité, _gte, _lte ; paramètres inconnus ignorés", () => {
    expect(call(routes, "/api/mock/heros?specialite=Vampires").json.heros.map((h: { id: number }) => h.id)).toEqual([1, 3]);
    expect(call(routes, "/api/mock/heros?note_gte=4.5&inconnu=1").json.heros.map((h: { id: number }) => h.id)).toEqual([1, 3]);
    const r = call(routes, "/api/mock/heros?tarifJour_lte=400");
    expect(r.json.heros.map((h: { id: number }) => h.id)).toEqual([2, 4]);
    expect(r.headers?.["X-Total-Count"]).toBe("2");
    expect(r.json.agence).toBe("Héros & Associés");
  });

  it("recherche texte sans accents ni casse", () => {
    expect(call(routes, "/api/mock/heros?q=eloise").json.heros.map((h: { id: number }) => h.id)).toEqual([2]);
  });

  it("tri et pagination", () => {
    const sorted = call(routes, "/api/mock/heros?_sort=tarifJour&_order=desc");
    expect(sorted.json.heros.map((h: { id: number }) => h.id)).toEqual([3, 1, 2, 4]);
    const page = call(routes, "/api/mock/heros?_sort=id&_page=2");
    expect(page.json.heros.map((h: { id: number }) => h.id)).toEqual([3, 4]);
    expect(page.headers?.["X-Total-Count"]).toBe("4");
    expect(call(routes, "/api/mock/heros?_page=1&_limit=3").json.heros).toHaveLength(3);
  });

  it("options décochées : paramètres ignorés", () => {
    const off = setup([{ path: "/api/mock/h", options: collection({ filters: false, sort: false, paginate: false, byId: false }) }]);
    expect(call(off, "/api/mock/h?specialite=Vampires&_page=1").body).toBe(body);
    expect(call(off, "/api/mock/h/1").status).toBe(404);
  });

  it("tableau racine", () => {
    const root = setup([{ path: "/api/mock/r", body: JSON.stringify(heros.heros), options: collection({ source: [] }) }]);
    expect(call(root, "/api/mock/r?specialite=Dragons").json).toHaveLength(1);
    expect(call(root, "/api/mock/r/4").json.nom).toBe("Zoé");
  });
});

describe("Comportement", () => {
  const beh = (over: object = {}): RouteOptions => ({ behavior: { enabled: true, delayMs: 200, status: null, failRate: 0, allowUrlOverrides: true, ...over } });

  it("délai par défaut et paramètres d'URL autorisés", () => {
    const routes = setup([{ path: "/api/mock/b", options: beh() }]);
    expect(call(routes, "/api/mock/b").delayMs).toBe(200);
    expect(call(routes, "/api/mock/b?_delay=1500").delayMs).toBe(1500);
    expect(call(routes, "/api/mock/b?_delay=999999").delayMs).toBe(10_000);
    expect(call(routes, "/api/mock/b?_status=503").status).toBe(503);
    expect(call(routes, "/api/mock/b?_fail=100").status).toBe(500);
  });

  it("paramètres ignorés quand l'interrupteur est coupé", () => {
    const routes = setup([{ path: "/api/mock/b", options: beh({ allowUrlOverrides: false }) }]);
    const r = call(routes, "/api/mock/b?_delay=1500&_status=500&_fail=100");
    expect(r.status).toBe(200);
    expect(r.delayMs).toBe(200);
  });

  it("code forcé et taux d'échec", () => {
    expect(call(setup([{ path: "/api/mock/b", options: beh({ status: 401 }) }]), "/api/mock/b").status).toBe(401);
    const flaky = setup([{ path: "/api/mock/b", options: beh({ failRate: 30 }) }]);
    expect(call(flaky, "/api/mock/b", "GET", () => 0.1).status).toBe(500);
    expect(call(flaky, "/api/mock/b", "GET", () => 0.5).status).toBe(200);
  });

  it("une route legacy n'a jamais d'options", () => {
    const routes = setup([{ path: "/api/mock/l", legacy: true, body: "{}", options: beh({ status: 500 }) }]);
    expect(call(routes, "/api/mock/l").status).toBe(200);
  });
});

describe("validation du formulaire", () => {
  const form = { path: "x", group: "", method: "GET", body: "{}", options: null };

  it("chemin, méthode et JSON", () => {
    expect(validateRouteInput({ ...form, path: "" }, null).ok).toBe(false);
    expect(validateRouteInput({ ...form, path: "a/" }, null).ok).toBe(false);
    expect(validateRouteInput({ ...form, path: "é" }, null).ok).toBe(false);
    expect(validateRouteInput({ ...form, method: "PUT" }, null).ok).toBe(false);
    const bad = validateRouteInput({ ...form, body: '{\n  "a": 1,\n}' }, null);
    expect(bad.ok === false && bad.error).toMatch(/ligne 3/);
    const ok = validateRouteInput({ ...form, path: "/api/mock/dossier/route" }, null);
    expect(ok.ok && ok.input.path).toBe("/api/mock/dossier/route");
  });

  it("une route existante reste legacy, sans options", () => {
    const prev = { path: "/api/mock/x", method: "GET", body: "{}", legacy: true, options: null, group: null, createdAt: "", updatedAt: "" };
    const r = validateRouteInput({ ...form, options: { behavior: { enabled: true, delayMs: 1, status: null, failRate: 0, allowUrlOverrides: true } } }, prev);
    expect(r.ok && r.input.legacy).toBe(true);
    expect(r.ok && r.input.options).toBe(null);
  });

  it("bornes du comportement", () => {
    const r = validateRouteInput({ ...form, options: { behavior: { enabled: true, delayMs: 99999, status: 999, failRate: 150, allowUrlOverrides: true } } }, null);
    expect(r.ok && r.input.options?.behavior).toMatchObject({ delayMs: 10_000, status: null, failRate: 100 });
  });
});
