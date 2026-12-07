import type { Metadata } from "next";
import { listRoutes, shortPath } from "@/lib/routes";
import { suggestGroups } from "@/lib/route-groups";
import { RoutesView, type RouteItem } from "./RoutesView";

export const metadata: Metadata = { title: "Routes mock" };

export default async function RoutesPage() {
  const routes = listRoutes();
  const suggestions = suggestGroups(routes.filter((r) => !r.group).map((r) => shortPath(r.path)));

  const items: RouteItem[] = routes.map((r) => ({
    path: r.path,
    rel: shortPath(r.path),
    method: r.method,
    group: r.group,
    suggested: r.group ? null : (suggestions.get(shortPath(r.path)) ?? null),
    legacy: r.legacy,
    options: r.options,
    updatedAt: r.updatedAt,
  }));
  return <RoutesView routes={items} />;
}
