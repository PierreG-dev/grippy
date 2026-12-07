"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useFeedback } from "@/components/Feedback";
import { IconCopy, IconDuplicate, IconEdit, IconLock, IconPlay, IconSearch, IconTrash } from "@/components/Icons";
import type { RouteOptions } from "@/lib/mock-engine";
import { formatIsoDate } from "@/lib/format";
import { deleteRouteAction, setRoutesGroupAction } from "../actions";

export interface RouteItem {
  path: string;
  rel: string;
  method: string;
  group: string | null;
  suggested: string | null;
  legacy: boolean;
  options: RouteOptions | null;
  updatedAt: string;
}

const NO_GROUP = "Sans groupe";
const FOLD_OVER = 8;

export const isDynamic = (r: { options: RouteOptions | null }) => !!(r.options?.collection?.enabled || r.options?.behavior?.enabled);

export function routeTags(r: { legacy: boolean; options: RouteOptions | null }) {
  const tags: { label: string; cls: string }[] = [];
  if (r.legacy) return [{ label: "Statique · inchangée", cls: "pill grey" }];
  tags.push({ label: "Nouvelle", cls: "pill new" });
  const c = r.options?.collection;
  const b = r.options?.behavior;
  if (!c?.enabled && !b?.enabled) tags.push({ label: "Statique", cls: "pill grey" });
  if (c?.enabled) {
    tags.push({ label: "Collection", cls: "pill peach" });
    if (c.byId) tags.push({ label: "/:id", cls: "pill peach" });
    if (c.filters) tags.push({ label: "Filtres", cls: "pill peach" });
    if (c.search) tags.push({ label: "Recherche", cls: "pill peach" });
    if (c.sort) tags.push({ label: "Tri", cls: "pill peach" });
    if (c.paginate) tags.push({ label: "Pagination", cls: "pill peach" });
  }
  if (b?.enabled) {
    if (b.delayMs) tags.push({ label: `Délai ${b.delayMs} ms`, cls: "pill info" });
    if (b.status) tags.push({ label: `Code ${b.status}`, cls: "pill err" });
    if (b.failRate) tags.push({ label: `Échecs ${b.failRate} %`, cls: "pill err" });
    if (b.allowUrlOverrides) tags.push({ label: "_delay/_status/_fail", cls: "pill info" });
  }
  return tags;
}

export function RoutesView({ routes }: { routes: RouteItem[] }) {
  const router = useRouter();
  const { toast, confirm, copy } = useFeedback();
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [kind, setKind] = useState<"all" | "static" | "dynamic">("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const m = new Map<string, RouteItem[]>();
    for (const r of routes) {
      const g = r.group ?? NO_GROUP;
      m.set(g, [...(m.get(g) ?? []), r]);
    }
    return [...m].sort(([a], [b]) => (a === NO_GROUP ? 1 : b === NO_GROUP ? -1 : a.localeCompare(b, "fr")));
  }, [routes]);

  const suggestions = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const r of routes) if (r.suggested) m.set(r.suggested, [...(m.get(r.suggested) ?? []), r.path]);
    return [...m].sort(([a], [b]) => a.localeCompare(b, "fr"));
  }, [routes]);

  const needle = search.trim().toLowerCase();
  const visible = (r: RouteItem) =>
    (!needle || r.rel.toLowerCase().includes(needle) || (r.group ?? "").toLowerCase().includes(needle)) &&
    (kind === "all" || (kind === "dynamic") === isDynamic(r));

  const fullUrl = (path: string) => `${window.location.origin}${path}`;

  async function remove(r: RouteItem) {
    const ok = await confirm({
      title: "Supprimer cette route ?",
      message: (
        <p style={{ margin: 0 }}>
          <code>{r.path}</code> répondra « NOT FOUND » (400), comme une adresse inconnue. Les exercices qui l&apos;utilisent ne fonctionneront plus.
        </p>
      ),
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    const res = await deleteRouteAction(r.path);
    if (!res.ok) return toast(res.error, "err");
    toast("Route supprimée");
    router.refresh();
  }

  async function applySuggestions() {
    for (const [g, paths] of suggestions) {
      const res = await setRoutesGroupAction(paths, g);
      if (!res.ok) return toast(res.error, "err");
    }
    toast("Groupes appliqués");
    router.refresh();
  }

  const shown = groups
    .filter(([g]) => !group || g === group)
    .map(([g, list]) => [g, list.filter(visible)] as const)
    .filter(([, list]) => list.length);
  const filtering = !!needle || kind !== "all" || !!group;

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1 className="title">Routes mock</h1>
          <p className="subtitle">
            {routes.length} routes · {groups.filter(([g]) => g !== NO_GROUP).length} groupes · base <code className="chip-code">/api/mock/</code>
          </p>
        </div>
        <Link href="/mocks/edition" className="btn btn-primary">
          + Nouvelle route
        </Link>
      </div>

      <div className="toolbar">
        <label className="search">
          <IconSearch />
          <input type="search" placeholder="Rechercher une route…" aria-label="Rechercher une route" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="row" style={{ gap: 6 }} role="group" aria-label="Filtrer par groupe">
          <button type="button" className="filter-pill" aria-pressed={!group} onClick={() => setGroup(null)}>
            Toutes <span style={{ opacity: 0.7 }}>{routes.length}</span>
          </button>
          {groups.map(([g, list]) => (
            <button key={g} type="button" className="filter-pill" aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>
              {g} <span style={{ opacity: 0.7 }}>{list.length}</span>
            </button>
          ))}
        </div>
        <select aria-label="Type de route" className="select" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="all">Toutes</option>
          <option value="static">Statiques</option>
          <option value="dynamic">Dynamiques</option>
        </select>
      </div>

      <div className="banner">
        <IconLock />
        <span>
          <strong>Les routes existantes répondent exactement comme avant</strong> : même contenu, même ordre des clés, mêmes codes. Les options dynamiques
          s&apos;appliquent seulement aux routes créées avec la nouvelle interface. Pour rendre une route existante dynamique, on la <strong>duplique</strong> sous
          un nouveau nom.
        </span>
      </div>

      {suggestions.length > 0 && (
        <div className="card card-pad" style={{ gap: 10 }}>
          <span>
            <strong>Groupes suggérés</strong> d&apos;après le début des chemins :{" "}
            {suggestions.map(([g, p], i) => (
              <span key={g}>
                {i > 0 && ", "}
                <code className="chip-code">{g}</code> ({p.length})
              </span>
            ))}
            . Facultatif : un groupe ne sert qu&apos;au classement, il ne change aucune URL.
          </span>
          <div>
            <button type="button" className="btn btn-sm" onClick={applySuggestions}>
              Appliquer ces groupes
            </button>
          </div>
        </div>
      )}

      {shown.map(([g, list]) => {
        const folded = !filtering && list.length > FOLD_OVER && !open[g];
        if (folded) {
          return (
            <div key={g} className="group-folded">
              <span>
                <strong className="group-name">{g}</strong> · {list.length} routes (replié)
              </span>
              <button type="button" className="linkish" style={{ color: "var(--brown)" }} onClick={() => setOpen({ ...open, [g]: true })} aria-expanded="false">
                Déplier
              </button>
            </div>
          );
        }
        const statics = list.filter((r) => r.legacy).length;
        return (
          <section key={g} className="card" style={{ overflow: "hidden" }} aria-label={`Groupe ${g}`}>
            <div className="group-head">
              <div className="row">
                <h2 className="group-name" style={{ margin: 0, fontWeight: 400 }}>
                  {g}
                </h2>
                <span className="hint">
                  {list.length} route{list.length > 1 ? "s" : ""}
                  {statics > 0 && statics < list.length ? ` · ${statics} existante${statics > 1 ? "s" : ""}` : ""}
                </span>
              </div>
              <div className="row">
                {list.length > FOLD_OVER && !filtering && (
                  <button type="button" className="linkish" onClick={() => setOpen({ ...open, [g]: false })} aria-expanded="true">
                    Replier
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => copy(list.map((r) => fullUrl(r.path)).join("\n"), `${list.length} URL copiées`)}>
                  Copier toutes les URL du groupe
                </button>
              </div>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 820 }}>
                <thead>
                  <tr style={{ background: "transparent" }}>
                    <th>Méthode</th>
                    <th>Chemin</th>
                    <th>Comportement</th>
                    <th>Modifiée</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.path}>
                      <td>
                        <span className={`method ${r.method}`}>{r.method}</span>
                      </td>
                      <td className="mono" style={{ overflowWrap: "anywhere" }}>
                        {r.rel}
                      </td>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          {routeTags(r).map((t) => (
                            <span key={t.label} className={t.cls}>
                              {t.label}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="muted">{formatIsoDate(r.updatedAt)}</td>
                      <td>
                        <div className="actions">
                          <a href={r.path} target="_blank" rel="noreferrer" className="icon-btn" aria-label={`Tester ${r.rel}`} title="Tester">
                            <IconPlay />
                          </a>
                          <button type="button" className="icon-btn" aria-label={`Copier l'URL de ${r.rel}`} title="Copier l'URL" onClick={() => copy(fullUrl(r.path), "URL copiée")}>
                            <IconCopy />
                          </button>
                          <Link
                            href={`/mocks/edition?depuis=${encodeURIComponent(r.path)}`}
                            className="icon-btn"
                            aria-label={`Dupliquer ${r.rel}${r.legacy ? " en route dynamique" : ""}`}
                            title={r.legacy ? "Dupliquer en route dynamique" : "Dupliquer"}
                          >
                            <IconDuplicate />
                          </Link>
                          <Link href={`/mocks/edition?chemin=${encodeURIComponent(r.path)}`} className="icon-btn solid" aria-label={`Modifier ${r.rel}`} title="Modifier">
                            <IconEdit />
                          </Link>
                          <button type="button" className="icon-btn danger" aria-label={`Supprimer ${r.rel}`} title="Supprimer" onClick={() => remove(r)}>
                            <IconTrash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      {!shown.length && <p className="empty card">{routes.length ? "Aucune route ne correspond." : "Aucune route pour l'instant."}</p>}
    </main>
  );
}
