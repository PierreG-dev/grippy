"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useFeedback } from "@/components/Feedback";
import type { BackupSettings, ImportPreview } from "@/lib/backup";
import { formatDateTime, formatSize } from "@/lib/format";
import { saveBackupSettingsAction } from "../actions";

interface Props {
  counts: { files: number; bytes: number; routes: number };
  settings: BackupSettings;
  lastAuto: number | null;
  backups: { name: string; size: number; createdAt: string }[];
}

export function BackupView({ counts, settings, lastAuto, backups }: Props) {
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [withFiles, setWithFiles] = useState(true);
  const [withRoutes, setWithRoutes] = useState(true);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [overwriteFiles, setOverwriteFiles] = useState<Set<string>>(new Set());
  const [overwriteRoutes, setOverwriteRoutes] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [freq, setFreq] = useState(settings.frequency);
  const [keep, setKeep] = useState(settings.keep);
  const input = useRef<HTMLInputElement>(null);

  const exportHref = `/admin/api/backup/export?files=${withFiles ? 1 : 0}&routes=${withRoutes ? 1 : 0}`;
  const today = new Date().toISOString().slice(0, 10);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (preview) await fetch(`/admin/api/backup/import?id=${preview.id}`, { method: "DELETE" });
    setPreview(null);
    setBusy(`Lecture de ${file.name}…`);
    const form = new FormData();
    form.append("archive", file, file.name);
    const res = await fetch("/admin/api/backup/import", { method: "POST", body: form }).catch(() => null);
    setBusy(null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !data) return toast(data?.error ?? "Archive illisible", "err");
    setPreview(data);
    setOverwriteFiles(new Set());
    setOverwriteRoutes(new Set());
  }

  async function apply() {
    if (!preview) return;
    if (mode === "replace") {
      const ok = await confirm({
        title: "Tout remplacer ?",
        message: (
          <p style={{ margin: 0 }}>
            Les {counts.files} fichiers et {counts.routes} routes actuels seront remplacés par le contenu de l&apos;archive. Une sauvegarde de l&apos;état actuel est
            faite avant, sur le serveur.
          </p>
        ),
        confirmLabel: "Tout remplacer",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy("Import en cours…");
    const res = await fetch("/admin/api/backup/import/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: preview.id, mode, overwriteFiles: [...overwriteFiles], overwriteRoutes: [...overwriteRoutes] }),
    }).catch(() => null);
    setBusy(null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) return toast(data?.error ?? "Import impossible", "err");
    setPreview(null);
    toast(data.safety ? `Import terminé. État précédent sauvegardé : ${data.safety}` : "Import terminé");
    router.refresh();
  }

  async function backupNow() {
    setBusy("Sauvegarde sur le serveur…");
    const res = await fetch("/admin/api/backup/server", { method: "POST" }).catch(() => null);
    setBusy(null);
    if (!res?.ok) return toast("Sauvegarde impossible", "err");
    toast("Sauvegarde faite sur le serveur");
    router.refresh();
  }

  async function saveSettings(next: BackupSettings) {
    setFreq(next.frequency);
    setKeep(next.keep);
    const res = await saveBackupSettingsAction(next);
    if (!res.ok) toast(res.error, "err");
    else toast("Réglage enregistré");
  }

  const toggleIn = (set: Set<string>, value: string) => {
    const n = new Set(set);
    if (n.has(value)) n.delete(value);
    else n.add(value);
    return n;
  };

  return (
    <main className="page">
      <div>
        <h1 className="title">Sauvegarde</h1>
        <p className="subtitle">Une seule archive contient tout : les fichiers, les routes et leurs options. Elle se restaure en un clic.</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: 20 }}>
        <section className="card card-pad" style={{ padding: 22, gap: 16 }}>
          <h2 className="h2" style={{ fontSize: 18 }}>
            Exporter
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 15 }}>
            <label className="check" style={{ fontSize: 15 }}>
              <input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} /> Fichiers{" "}
              <span className="hint">
                ({counts.files}, {formatSize(counts.bytes)})
              </span>
            </label>
            <label className="check" style={{ fontSize: 15 }}>
              <input type="checkbox" checked={withRoutes} onChange={(e) => setWithRoutes(e.target.checked)} /> Routes et options{" "}
              <span className="hint">({counts.routes})</span>
            </label>
          </div>
          <pre className="tree">
            {`grippy-sauvegarde-${today}.zip\n├── manifest.json   `}
            <em>version, date, inventaire</em>
            {`\n├── files.json      `}
            <em>métadonnées, dossiers</em>
            {`\n├── mocks.json      `}
            <em>routes + options</em>
            {`\n└── files/          `}
            <em>les fichiers</em>
          </pre>
          <div>
            {withFiles || withRoutes ? (
              <a href={exportHref} className="btn btn-primary">
                Télécharger la sauvegarde
              </a>
            ) : (
              <button type="button" className="btn btn-primary" disabled>
                Télécharger la sauvegarde
              </button>
            )}
          </div>
          <p className="hint">
            Anciens exports toujours disponibles : <a href="/admin/mocks/download">mocks.json</a> (routes au format de l&apos;ancienne version).
          </p>
        </section>

        <section className="card card-pad" style={{ padding: 22, gap: 16 }}>
          <h2 className="h2" style={{ fontSize: 18 }}>
            Importer
          </h2>
          <input ref={input} type="file" accept=".zip,.json,application/zip,application/json" hidden onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
          <div
            className={`dropzone ${dragOver ? "over" : ""}`}
            style={{ padding: 22 }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              upload(e.dataTransfer.files[0]);
            }}
          >
            <span>
              Déposez une archive <strong>grippy-sauvegarde-*.zip</strong> (ou un ancien backup.zip, ou l&apos;export des routes de l&apos;ancienne version), ou{" "}
              <button type="button" className="linkish" style={{ fontSize: "inherit" }} onClick={() => input.current?.click()}>
                choisissez-la
              </button>
              .
            </span>
          </div>
          <div role="radiogroup" aria-label="Mode d'import" style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 15 }}>
            <label className="check" style={{ alignItems: "flex-start", fontSize: 15 }}>
              <input type="radio" name="mode" checked={mode === "merge"} onChange={() => setMode("merge")} style={{ marginTop: 2 }} />
              <span>
                <strong>Fusionner</strong>
                <br />
                <span className="hint">Ajoute ce qui manque, demande avant d&apos;écraser.</span>
              </span>
            </label>
            <label className="check" style={{ alignItems: "flex-start", fontSize: 15 }}>
              <input type="radio" name="mode" checked={mode === "replace"} onChange={() => setMode("replace")} style={{ marginTop: 2 }} />
              <span>
                <strong>Tout remplacer</strong>
                <br />
                <span className="hint">Une sauvegarde automatique de l&apos;état actuel est faite avant.</span>
              </span>
            </label>
          </div>

          <div style={{ background: "var(--card)", borderRadius: 8, padding: 14, fontSize: 14, display: "flex", flexDirection: "column", gap: 6 }} aria-live="polite">
            <strong className="h2" style={{ fontSize: 12 }}>
              Aperçu avant import
            </strong>
            {busy && <span>{busy}</span>}
            {!busy && !preview && <span className="hint">Choisissez une archive pour voir ce qui sera importé.</span>}
            {preview && (
              <>
                {preview.manifest && (
                  <span className="hint">
                    Sauvegarde du {formatDateTime(Date.parse(preview.manifest.createdAt) / 1000)}
                    {preview.kind === "ancien" ? " (ancien format)" : ""}
                  </span>
                )}
                {preview.kind === "ancien" && <span className="hint">Ancien backup.zip : fichiers et noms d&apos;origine, sans routes.</span>}
                {preview.kind === "ancien-routes" && <span className="hint">Export des routes de l&apos;ancienne version : routes seulement, sans fichiers.</span>}
                <span>
                  <span className="stat-ok">{preview.files.added.length}</span> fichiers nouveaux ·{" "}
                  <span className="stat-warn">{preview.files.identical.length + preview.files.conflicts.length}</span> déjà présents (
                  {preview.files.identical.length} identiques ignorés)
                </span>
                <span>
                  <span className="stat-ok">{preview.routes.added.length}</span> routes nouvelles · <span className="stat-warn">{preview.routes.conflicts.length}</span>{" "}
                  routes en conflit · {preview.routes.identical.length} identiques
                </span>
                {mode === "merge" && (preview.files.conflicts.length > 0 || preview.routes.conflicts.length > 0) && (
                  <fieldset style={{ border: "1px solid var(--line)", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                    <legend className="hint" style={{ padding: "0 4px" }}>
                      Conflits : cochez ce qu&apos;il faut écraser (sinon la version actuelle est gardée)
                    </legend>
                    {preview.files.conflicts.map((f) => (
                      <label key={f.name} className="check">
                        <input type="checkbox" checked={overwriteFiles.has(f.name)} onChange={() => setOverwriteFiles(toggleIn(overwriteFiles, f.name))} />
                        <span>
                          Fichier {f.label} <code className="hint">({f.name})</code>
                        </span>
                      </label>
                    ))}
                    {preview.routes.conflicts.map((p) => (
                      <label key={p} className="check">
                        <input type="checkbox" checked={overwriteRoutes.has(p)} onChange={() => setOverwriteRoutes(toggleIn(overwriteRoutes, p))} />
                        <span>
                          Route <code>{p}</code>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </>
            )}
          </div>
          <div>
            <button type="button" className="btn btn-primary" disabled={!preview || !!busy} onClick={apply}>
              Importer
            </button>
          </div>
        </section>
      </div>

      <section className="card card-pad" style={{ padding: 22, gap: 16 }}>
        <div className="row" style={{ gap: 16 }}>
          <div className="grow" style={{ flexBasis: 320 }}>
            <h2 className="h2">Sauvegarde automatique</h2>
            <p className="hint" style={{ marginTop: 4, fontSize: 14 }}>
              {freq === "off"
                ? "Désactivée."
                : `Une archive ${freq === "daily" ? "par jour" : "par semaine"} sur le serveur, les ${keep} dernières conservées.`}{" "}
              {lastAuto ? `Dernière : ${formatDateTime(lastAuto / 1000)}.` : "Aucune pour l'instant."}
            </p>
          </div>
          <select aria-label="Fréquence" className="select" value={freq} onChange={(e) => saveSettings({ frequency: e.target.value as BackupSettings["frequency"], keep })}>
            <option value="weekly">Chaque semaine</option>
            <option value="daily">Chaque jour</option>
            <option value="off">Désactivée</option>
          </select>
          <label className="row" style={{ gap: 6, fontSize: 14 }}>
            Garder
            <select className="select" value={keep} onChange={(e) => saveSettings({ frequency: freq, keep: Number(e.target.value) })}>
              {[2, 4, 8, 12].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-sm" onClick={backupNow} disabled={!!busy}>
            Sauvegarder maintenant
          </button>
        </div>
        {backups.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Archive sur le serveur</th>
                  <th>Taille</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.name}>
                    <td style={{ overflowWrap: "anywhere" }}>
                      <a href={`/admin/api/backup/server/${b.name}`}>{b.name}</a>
                    </td>
                    <td className="muted">{formatSize(b.size)}</td>
                    <td className="muted">{formatDateTime(Date.parse(b.createdAt) / 1000)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
