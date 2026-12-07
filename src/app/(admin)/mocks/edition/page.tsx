import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRoute, listRoutes, shortPath } from "@/lib/routes";
import { suggestGroups } from "@/lib/route-groups";
import { RouteEditor, type EditorInit } from "./RouteEditor";

export const metadata: Metadata = { title: "Route" };

export default async function RouteEditPage({ searchParams }: PageProps<"/mocks/edition">) {
  const sp = await searchParams;
  const chemin = typeof sp.chemin === "string" ? sp.chemin : null;
  const depuis = typeof sp.depuis === "string" ? sp.depuis : null;
  const routes = listRoutes();
  const groups = [...new Set(routes.map((r) => r.group).filter((g): g is string => !!g))].sort();

  let init: EditorInit;
  if (chemin) {
    const r = getRoute(chemin);
    if (!r) notFound();
    init = { mode: "edit", previousPath: r.path, path: shortPath(r.path), group: r.group ?? "", method: r.method, body: r.body, legacy: r.legacy, options: r.options };
  } else if (depuis) {
    const r = getRoute(depuis);
    if (!r) notFound();
    const taken = new Set(routes.map((x) => x.path));
    let rel = `${shortPath(r.path)}-copie`;
    for (let i = 2; taken.has(`/api/mock/${rel}`); i++) rel = `${shortPath(r.path)}-copie-${i}`;
    const group = r.group ?? suggestGroups(routes.map((x) => shortPath(x.path))).get(shortPath(r.path)) ?? "";
    // Une copie est toujours une nouvelle route : elle peut devenir dynamique.
    init = { mode: "duplicate", previousPath: null, sourcePath: r.path, path: rel, group, method: r.method, body: r.body, legacy: false, options: r.legacy ? null : r.options };
  } else {
    init = { mode: "new", previousPath: null, path: "", group: "", method: "GET", body: "{}", legacy: false, options: null };
  }

  return <RouteEditor init={init} groups={groups} sources={routes.map((r) => ({ path: r.path, rel: shortPath(r.path), body: r.body }))} />;
}
