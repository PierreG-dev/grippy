"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useFeedback } from "@/components/Feedback";
import { IconCopy, IconLock } from "@/components/Icons";
import { findArrays, LIMITS, type BehaviorOptions, type CollectionOptions, type RouteOptions } from "@/lib/mock-engine";
import { formatSize } from "@/lib/format";
import { saveRouteAction } from "../../actions";

export interface EditorInit {
  mode: "new" | "edit" | "duplicate";
  previousPath: string | null;
  sourcePath?: string;
  path: string;
  group: string;
  method: string;
  body: string;
  legacy: boolean;
  options: RouteOptions | null;
}

interface Props {
  init: EditorInit;
  groups: string[];
  sources: { path: string; rel: string; body: string }[];
}

const DEFAULT_COLLECTION: CollectionOptions = {
  enabled: false,
  source: [],
  idField: "id",
  byId: true,
  filters: true,
  search: false,
  sort: true,
  paginate: true,
  pageSize: 10,
};
const DEFAULT_BEHAVIOR: BehaviorOptions = { enabled: false, delayMs: 0, status: null, failRate: 0, allowUrlOverrides: true };
const STATUSES = [
  { value: "", label: "Normal (200 / 404)" },
  { value: "400", label: "400 Requête invalide" },
  { value: "401", label: "401 Non authentifié" },
  { value: "403", label: "403 Interdit" },
  { value: "404", label: "404 Introuvable" },
  { value: "429", label: "429 Trop de requêtes" },
  { value: "500", label: "500 Erreur serveur" },
  { value: "503", label: "503 Service indisponible" },
];

const sourceKey = (s: string[]) => s.join("\u0000");
const sourceLabel = (s: string[]) => (s.length ? s.join(".") : "racine");

function parse(body: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(body) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "JSON invalide" };
  }
}

export function RouteEditor({ init, groups, sources }: Props) {
  const router = useRouter();
  const { toast, copy } = useFeedback();
  const [path, setPath] = useState(init.path);
  const [group, setGroup] = useState(init.group);
  const [method, setMethod] = useState(init.method);
  const [body, setBody] = useState(init.body);
  const [collection, setCollection] = useState<CollectionOptions>({ ...DEFAULT_COLLECTION, ...init.options?.collection });
  const [behavior, setBehavior] = useState<BehaviorOptions>({ ...DEFAULT_BEHAVIOR, ...init.options?.behavior });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const legacy = init.legacy;

  const parsed = useMemo(() => parse(body), [body]);
  const arrays = useMemo(() => (parsed.ok ? findArrays(parsed.value) : []), [parsed]);
  const chosen = arrays.find((a) => sourceKey(a.source) === sourceKey(collection.source)) ?? arrays[0];
  const fields = chosen?.fields ?? [];
  const rel = path.trim().replace(/^\/+/, "").replace(/^api\/mock\/+/, "");
  const size = new Blob([body]).size;
  const dirty =
    path !== init.path ||
    group !== init.group ||
    method !== init.method ||
    body !== init.body ||
    JSON.stringify(currentOptions()) !== JSON.stringify(init.options ?? null);

  function currentOptions(): RouteOptions | null {
    if (legacy) return null;
    const out: RouteOptions = {};
    if (collection.enabled && chosen) out.collection = { ...collection, source: chosen.source, idField: fields.includes(collection.idField) ? collection.idField : (fields[0] ?? "id") };
    if (behavior.enabled) out.behavior = behavior;
    return Object.keys(out).length ? out : null;
  }

  async function save() {
    setError(null);
    if (!parsed.ok) return setError(`JSON invalide : ${parsed.error}`);
    setSaving(true);
    const res = await saveRouteAction({ path, group, method, body, options: currentOptions() }, init.previousPath);
    setSaving(false);
    if (!res.ok) return setError(res.error);
    toast(init.mode === "edit" ? "Route enregistrée" : "Route créée");
    router.push("/mocks");
    router.refresh();
  }

  function startFrom(p: string) {
    setFrom(p);
    const src = sources.find((s) => s.path === p);
    if (src) setBody(src.body);
    else if (p === "__vide") setBody("{}");
  }

  function format() {
    if (parsed.ok) setBody(JSON.stringify(parsed.value, null, 2));
  }

  // --- Aperçu : URL utilisables
  const base = typeof window === "undefined" ? "" : window.location.origin;
  const url = `/api/mock/${rel || "…"}`;
  const firstItem = chosen && parsed.ok ? (atPath(parsed.value, chosen.source) as unknown[])[0] : undefined;
  const sampleId = firstItem && typeof firstItem === "object" ? (firstItem as Record<string, unknown>)[collection.idField] : undefined;
  const sampleField = fields.find((f) => f !== collection.idField && typeof (firstItem as Record<string, unknown>)?.[f] !== "object");
  const sampleValue = sampleField ? String((firstItem as Record<string, unknown>)[sampleField]) : "";
  const numField = fields.find((f) => typeof (firstItem as Record<string, unknown>)?.[f] === "number" && f !== collection.idField);

  const urls: { url: string; hint: string }[] = [{ url, hint: "liste" }];
  if (!legacy && collection.enabled && chosen) {
    if (collection.byId) urls.push({ url: `${url}/${sampleId ?? 1}`, hint: "un élément" });
    if (collection.filters && sampleField) urls.push({ url: `${url}?${sampleField}=${encodeURIComponent(sampleValue)}`, hint: "filtre" });
    if (collection.filters && numField) urls.push({ url: `${url}?${numField}_gte=…`, hint: "comparaison" });
    if (collection.search) urls.push({ url: `${url}?q=…`, hint: "recherche" });
    if (collection.sort) urls.push({ url: `${url}?_sort=${numField ?? sampleField ?? collection.idField}&_order=desc`, hint: "tri" });
    if (collection.paginate) urls.push({ url: `${url}?_page=2&_limit=${collection.pageSize}`, hint: "page" });
  }
  if (!legacy && behavior.enabled && behavior.allowUrlOverrides) urls.push({ url: `${url}?_delay=1500&_status=500`, hint: "simuler" });

  function sheet() {
    const lines = [`### ${rel}`, "", `- **Méthode** : \`${method}\``, `- **URL** : \`${base}${url}\``];
    for (const u of urls.slice(1)) lines.push(`- ${u.hint[0].toUpperCase()}${u.hint.slice(1)} : \`${base}${u.url}\``);
    if (!legacy && collection.enabled && collection.paginate) lines.push("- Nombre total d'éléments : en-tête `X-Total-Count`");
    const sample = parsed.ok ? JSON.stringify(parsed.value, null, 2).split("\n") : [];
    lines.push("", "Exemple de réponse :", "", "```json", ...sample.slice(0, 25), ...(sample.length > 25 ? ["…"] : []), "```");
    copy(lines.join("\n"), "Fiche copiée (Markdown)");
  }

  const title = init.mode === "edit" ? "Modifier la route" : init.mode === "duplicate" ? "Dupliquer la route" : "Nouvelle route";

  return (
    <main className="page" style={{ gap: 16 }}>
      <div className="breadcrumb">
        <Link href="/mocks">Routes</Link>
        {group && <> › {group}</>} › <strong>{init.mode === "edit" ? init.path : "nouvelle route"}</strong>
      </div>
      <div className="page-head" style={{ alignItems: "center" }}>
        <h1 className="title">{title}</h1>
        <div className="row" style={{ gap: 8 }}>
          <Link href="/mocks" className="btn">
            Annuler
          </Link>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !parsed.ok}>
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {legacy && (
        <div className="banner">
          <IconLock />
          <span>
            <strong>Route existante</strong> : vous pouvez modifier son contenu, mais elle garde l&apos;ancien format de réponse (clés triées, accents échappés,
            400 si l&apos;adresse est inconnue) et n&apos;a pas d&apos;options dynamiques. Pour la rendre dynamique,{" "}
            <Link href={`/mocks/edition?depuis=${encodeURIComponent(init.previousPath ?? "")}`}>dupliquez-la</Link> sous un nouveau nom.
          </span>
        </div>
      )}
      {init.mode === "duplicate" && (
        <p className="hint">
          Copie de <code className="chip-code">{init.sourcePath}</code> : la route d&apos;origine n&apos;est pas modifiée. La copie est une nouvelle route, elle peut
          être dynamique.
        </p>
      )}

      <div className="editor">
        <div className="editor-form">
          <section className="card card-pad">
            <h2 className="h2">1 · Base</h2>
            <div className="grid-2">
              <label className="field">
                Chemin
                <span className="prefixed">
                  <span>/api/mock/</span>
                  <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="produits" spellCheck={false} autoCapitalize="off" required />
                </span>
              </label>
              <label className="field">
                Groupe <span style={{ fontWeight: 400, color: "var(--muted)" }}>(facultatif)</span>
                <input className="input" value={group} onChange={(e) => setGroup(e.target.value)} list="groups" />
                <datalist id="groups">
                  {groups.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </label>
            </div>
            <div className="from-json">
              <label className="row" style={{ gap: 8, fontSize: 13, fontWeight: 700 }}>
                Partir du JSON de
                <select className="select" style={{ padding: 8 }} value={from} onChange={(e) => startFrom(e.target.value)}>
                  <option value="">Choisir une route…</option>
                  {sources.map((s) => (
                    <option key={s.path} value={s.path}>
                      {s.rel}
                    </option>
                  ))}
                  <option value="__vide">Vide</option>
                </select>
              </label>
              <span className="hint">Copie le contenu. La route d&apos;origine n&apos;est pas modifiée.</span>
            </div>
            <div className="field">
              <span id="method-label">Méthode</span>
              <div role="group" aria-labelledby="method-label" className="method-group">
                {[...new Set(["GET", "POST", method])].map((m) => (
                  <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              Réponse JSON
              <textarea
                className="textarea"
                rows={14}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                spellCheck={false}
                aria-invalid={!parsed.ok}
                aria-describedby="json-status"
              />
            </label>
            <div id="json-status" className="row" style={{ gap: 8, fontSize: 13 }}>
              {parsed.ok ? <span className="pill ok">JSON valide</span> : <span className="pill err">JSON invalide : {parsed.error}</span>}
              <span className="hint">
                {legacy ? "Servie au format de l'ancienne version" : "Ordre des clés et accents conservés tels quels"} · {formatSize(size)}
              </span>
              {parsed.ok && (
                <button type="button" className="linkish" onClick={format}>
                  Mettre en forme
                </button>
              )}
            </div>
          </section>

          <OptionCard
            title="2 · Collection"
            desc="Expose un tableau du JSON comme une vraie ressource REST."
            on={!legacy && collection.enabled}
            disabled={legacy || !arrays.length}
            disabledHint={legacy ? "Réservé aux nouvelles routes." : "Le JSON ne contient aucun tableau."}
            onToggle={() => setCollection({ ...collection, enabled: !collection.enabled })}
          >
            <div className="grid-2">
              <label className="field">
                Tableau à exposer
                <select
                  className="select"
                  value={chosen ? sourceKey(chosen.source) : ""}
                  onChange={(e) => setCollection({ ...collection, source: arrays.find((a) => sourceKey(a.source) === e.target.value)?.source ?? [] })}
                >
                  {arrays.map((a) => (
                    <option key={sourceKey(a.source)} value={sourceKey(a.source)}>
                      {sourceLabel(a.source)} ({a.length} éléments)
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Champ identifiant
                <select className="select" value={collection.idField} onChange={(e) => setCollection({ ...collection, idField: e.target.value })}>
                  {(fields.includes(collection.idField) ? fields : [collection.idField, ...fields]).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <Check checked={collection.byId} onChange={(v) => setCollection({ ...collection, byId: v })}>
                Accès par identifiant <code className="chip-code">/:id</code>
              </Check>
              <Check checked={collection.filters} onChange={(v) => setCollection({ ...collection, filters: v })}>
                Filtres par champ <code className="chip-code">?{numField ?? "note"}_gte=4</code>
              </Check>
              <Check checked={collection.search} onChange={(v) => setCollection({ ...collection, search: v })}>
                Recherche texte <code className="chip-code">?q=</code>
              </Check>
              <Check checked={collection.sort} onChange={(v) => setCollection({ ...collection, sort: v })}>
                Tri <code className="chip-code">?_sort=</code>
              </Check>
              <label className="check">
                <input type="checkbox" checked={collection.paginate} onChange={(e) => setCollection({ ...collection, paginate: e.target.checked })} />
                Pagination, par défaut
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={LIMITS.maxLimit}
                  value={collection.pageSize}
                  onChange={(e) => setCollection({ ...collection, pageSize: Number(e.target.value) })}
                  aria-label="Éléments par page"
                  style={{ width: 64, padding: 6 }}
                />
                / page
              </label>
            </div>
            <p className="hint">
              Sans paramètre, la réponse reste le JSON saisi. Un identifiant absent renvoie une 404. Le nombre total est dans l&apos;en-tête{" "}
              <code>X-Total-Count</code>.
            </p>
          </OptionCard>

          <OptionCard
            title="3 · Comportement"
            desc="Latence, codes d'erreur, pannes aléatoires."
            on={!legacy && behavior.enabled}
            disabled={legacy}
            disabledHint="Réservé aux nouvelles routes."
            onToggle={() => setBehavior({ ...behavior, enabled: !behavior.enabled })}
          >
            <div className="grid-3">
              <label className="field">
                Délai (ms)
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={LIMITS.maxDelayMs}
                  step={100}
                  value={behavior.delayMs}
                  onChange={(e) => setBehavior({ ...behavior, delayMs: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                Code de retour
                <select
                  className="select"
                  value={behavior.status ? String(behavior.status) : ""}
                  onChange={(e) => setBehavior({ ...behavior, status: e.target.value ? Number(e.target.value) : null })}
                >
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Taux d&apos;échec : {behavior.failRate} %
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={behavior.failRate}
                  onChange={(e) => setBehavior({ ...behavior, failRate: Number(e.target.value) })}
                  style={{ marginTop: 10 }}
                />
              </label>
            </div>
            <label className="check" style={{ alignItems: "flex-start", background: "var(--peach-pale)", borderRadius: 8, padding: 12 }}>
              <input
                type="checkbox"
                checked={behavior.allowUrlOverrides}
                onChange={(e) => setBehavior({ ...behavior, allowUrlOverrides: e.target.checked })}
                style={{ marginTop: 2 }}
              />
              <span>
                Les stagiaires peuvent forcer <code>_delay</code>, <code>_status</code> et <code>_fail</code> dans l&apos;URL.
                <br />
                <span className="hint">À décocher pour un exercice noté : réponses toujours identiques. Délai plafonné à {LIMITS.maxDelayMs / 1000} s.</span>
              </span>
            </label>
          </OptionCard>
        </div>

        <aside className="editor-aside">
          <section className="urls-panel" aria-label="URL pour les stagiaires">
            <h2>URL pour les stagiaires</h2>
            {urls.map((u) => (
              <div key={u.url + u.hint} className="url-line">
                <span className="u">{u.url}</span>
                <span className="h">{u.hint}</span>
                <button type="button" aria-label={`Copier l'URL ${u.hint}`} title="Copier" onClick={() => copy(base + u.url, "URL copiée")}>
                  <IconCopy size={14} />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-peach" style={{ fontFamily: "var(--font-title)", fontSize: 12, padding: 11 }} onClick={sheet} disabled={!rel}>
              Copier la fiche (Markdown)
            </button>
          </section>

          <Tester defaultUrl={`/${rel}`} method={method} saved={init.mode === "edit" && !dirty} />
        </aside>
      </div>
    </main>
  );
}

function atPath(value: unknown, keys: string[]): unknown {
  return keys.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), value);
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> <span>{children}</span>
    </label>
  );
}

function OptionCard({
  title,
  desc,
  on,
  disabled,
  disabledHint,
  onToggle,
  children,
}: {
  title: string;
  desc: string;
  on: boolean;
  disabled: boolean;
  disabledHint: string;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = title.replace(/\W+/g, "-");
  return (
    <section className="card" style={{ overflow: "hidden" }}>
      <div className="opt-head">
        <div>
          <h2 className="h2" id={id}>
            {title}
          </h2>
          <p className="hint" style={{ marginTop: 4 }}>
            {disabled ? disabledHint : desc}
          </p>
        </div>
        <button type="button" role="switch" className="switch" aria-checked={on} aria-labelledby={id} disabled={disabled} onClick={onToggle}>
          <span />
        </button>
      </div>
      {on && <div className="opt-body">{children}</div>}
    </section>
  );
}

function Tester({ defaultUrl, method, saved }: { defaultUrl: string; method: string; saved: boolean }) {
  const [url, setUrl] = useState(defaultUrl);
  const [result, setResult] = useState<{ status: number; ms: number; type: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const t0 = performance.now();
    try {
      const target = `/api/mock/${url.replace(/^\/+/, "")}`;
      const res = await fetch(target, { method, cache: "no-store", ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {}) });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {}
      const total = res.headers.get("x-total-count");
      setResult({
        status: res.status,
        ms: Math.round(performance.now() - t0),
        type: (res.headers.get("content-type") ?? "").split(";")[0] + (total ? ` · X-Total-Count: ${total}` : ""),
        body: pretty,
      });
    } catch {
      setResult({ status: 0, ms: Math.round(performance.now() - t0), type: "erreur réseau", body: "" });
    }
    setBusy(false);
  }

  return (
    <section className="card card-pad" style={{ padding: 18, gap: 10 }}>
      <h2 className="h2" style={{ fontSize: 15 }}>
        Tester
      </h2>
      <form className="row" style={{ gap: 6, flexWrap: "nowrap" }} onSubmit={send}>
        <input className="input grow mono" style={{ fontSize: 12 }} value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL à tester (après /api/mock)" />
        <button type="submit" className="btn btn-primary" style={{ fontSize: 12, padding: "9px 14px" }} disabled={busy}>
          Envoyer
        </button>
      </form>
      {!saved && <p className="hint">Le testeur interroge la version enregistrée de la route.</p>}
      {result && (
        <>
          <div className="row" style={{ gap: 6, fontSize: 12 }}>
            <span className={`pill ${result.status >= 200 && result.status < 300 ? "ok" : "err"}`} style={{ fontWeight: 700, borderRadius: 4 }}>
              {result.status || "—"}
            </span>
            <span className="pill" style={{ borderRadius: 4 }}>
              {result.ms} ms
            </span>
            <span className="pill" style={{ borderRadius: 4 }}>
              {result.type}
            </span>
          </div>
          <pre className="code-out">{result.body}</pre>
        </>
      )}
    </section>
  );
}
