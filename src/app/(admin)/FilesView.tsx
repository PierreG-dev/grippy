"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useFeedback } from "@/components/Feedback";
import { IconLink, IconSearch, IconTrash, IconUpload } from "@/components/Icons";
import { formatDateTime, formatSize } from "@/lib/format";
import { createFolderAction, deleteFilesAction, deleteFolderAction, moveFilesAction, renameFolderAction } from "./actions";

export interface FileItem {
  name: string;
  label: string;
  hasOriginal: boolean;
  type: string;
  size: number;
  uploadedAt: number;
  folder: string | null;
  origin: "ui" | "learn" | null;
}

interface Query {
  q: string;
  type: string;
  origine: string;
  dossier: string;
  sort: string;
  order: string;
}

interface Props {
  files: FileItem[];
  folders: { id: number; name: string; count: number }[];
  counts: { all: number; none: number };
  total: number;
  page: number;
  pages: number;
  perPage: number;
  query: Query;
  categories: { value: string; label: string }[];
}

const ORIGINS: Record<string, { label: string; cls: string }> = {
  ui: { label: "Interface", cls: "pill" },
  learn: { label: "learn (API)", cls: "pill info" },
};

const EMPTY = new Set<string>();

const SORTS = [
  { value: "date-desc", label: "Plus récents" },
  { value: "date-asc", label: "Plus anciens" },
  { value: "name-asc", label: "Nom" },
  { value: "size-desc", label: "Taille" },
  { value: "type-asc", label: "Type" },
];

export function FilesView({ files, folders, counts, total, page, pages, perPage, query, categories }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast, confirm, copy } = useFeedback();
  // La sélection et le dossier d'envoi suivent la page affichée (réinitialisés quand elle change).
  const filesKey = files.map((f) => f.name).join("|");
  const [selection, setSelection] = useState({ key: filesKey, names: new Set<string>() });
  const selected = selection.key === filesKey ? selection.names : EMPTY;
  const setSelected = (update: Set<string> | ((s: Set<string>) => Set<string>)) =>
    setSelection((cur) => {
      const base = cur.key === filesKey ? cur.names : EMPTY;
      return { key: filesKey, names: typeof update === "function" ? update(base) : update };
    });
  const [search, setSearch] = useState(query.q);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState<{ done: number; total: number; pct: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const currentFolder = /^\d+$/.test(query.dossier) ? Number(query.dossier) : null;
  const [uploadChoice, setUploadChoice] = useState<{ folder: number | null; value: string } | null>(null);
  const uploadFolder = uploadChoice?.folder === currentFolder ? uploadChoice.value : currentFolder ? String(currentFolder) : "";
  const setUploadFolder = (value: string) => setUploadChoice({ folder: currentFolder, value });
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const hrefWith = (changes: Partial<Query & { page: string }>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string> = { ...query, page: "", ...changes };
    if (merged.sort === "date" && merged.order === "desc") {
      merged.sort = "";
      merged.order = "";
    }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `${pathname}?${s}` : pathname;
  };
  const navigate = (changes: Partial<Query & { page: string }>) => startTransition(() => router.replace(hrefWith(changes)));

  // Recherche au fil de la frappe.
  useEffect(() => {
    if (search === query.q) return;
    const t = setTimeout(() => navigate({ q: search }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const fileUrl = (name: string) => `${window.location.origin}/files/${name}`;

  // --- Envoi
  function upload(list: FileList | File[]) {
    const all = Array.from(list);
    if (!all.length) return;
    const form = new FormData();
    for (const f of all) form.append("files", f, f.name);
    if (uploadFolder) form.append("dossier", uploadFolder);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/admin/api/files");
    setUploading({ done: 0, total: all.length, pct: 0 });
    xhr.upload.onprogress = (e) => e.lengthComputable && setUploading({ done: 0, total: all.length, pct: Math.round((e.loaded / e.total) * 100) });
    xhr.onload = () => {
      setUploading(null);
      let res: { files?: { url: string }[]; error?: string } = {};
      try {
        res = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status !== 200 || !res.files) return toast(res.error ?? "Échec de l'envoi", "err");
      if (res.files.length === 1) {
        copy(res.files[0].url, "Fichier envoyé, lien copié");
      } else toast(`${res.files.length} fichiers envoyés`);
      router.refresh();
    };
    xhr.onerror = () => {
      setUploading(null);
      toast("Échec de l'envoi (connexion interrompue)", "err");
    };
    xhr.send(form);
  }

  // --- Sélection
  const allSelected = files.length > 0 && files.every((f) => selected.has(f.name));
  const toggle = (name: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(files.map((f) => f.name)));

  async function removeFiles(names: string[]) {
    const one = names.length === 1 ? files.find((f) => f.name === names[0]) : null;
    const ok = await confirm({
      title: one ? "Supprimer ce fichier ?" : `Supprimer ${names.length} fichiers ?`,
      message: (
        <p style={{ margin: 0 }}>
          {one ? <strong>{one.label}</strong> : "Les fichiers sélectionnés"} ne seront plus téléchargeables : les liens déjà partagés renverront une erreur.
        </p>
      ),
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    const res = await deleteFilesAction(names);
    if (!res.ok) return toast(res.error, "err");
    toast(names.length === 1 ? "Fichier supprimé" : `${names.length} fichiers supprimés`);
    router.refresh();
  }

  async function move(folderId: number | null) {
    const names = [...selected];
    const res = await moveFilesAction(names, folderId);
    setMoveOpen(false);
    if (!res.ok) return toast(res.error, "err");
    toast(`${names.length} fichier${names.length > 1 ? "s" : ""} classé${names.length > 1 ? "s" : ""}`);
    router.refresh();
  }

  const zipParams = new URLSearchParams();
  for (const n of selected) zipParams.append("n", n);

  // --- Dossiers
  async function submitNewFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolder?.trim()) return setNewFolder(null);
    const res = await createFolderAction(newFolder);
    if (!res.ok) return toast(res.error, "err");
    setNewFolder(null);
    toast("Dossier créé");
    router.refresh();
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!currentFolder || !renaming?.trim()) return setRenaming(null);
    const res = await renameFolderAction(currentFolder, renaming);
    if (!res.ok) return toast(res.error, "err");
    setRenaming(null);
    router.refresh();
  }

  async function removeFolder() {
    const f = folders.find((x) => x.id === currentFolder);
    if (!f) return;
    const ok = await confirm({
      title: `Supprimer le dossier « ${f.name} » ?`,
      message: <p style={{ margin: 0 }}>Ses {f.count} fichiers ne sont pas supprimés : ils passent dans « Sans dossier ». Leurs liens ne changent pas.</p>,
      confirmLabel: "Supprimer le dossier",
      danger: true,
    });
    if (!ok) return;
    const res = await deleteFolderAction(f.id);
    if (!res.ok) return toast(res.error, "err");
    router.replace(hrefWith({ dossier: "" }));
  }

  const folderLinks = [
    { key: "", label: "Tous", count: counts.all },
    { key: "sans", label: "Sans dossier", count: counts.none },
    ...folders.map((f) => ({ key: String(f.id), label: f.name, count: f.count })),
  ];
  const from = total ? (page - 1) * perPage + 1 : 0;
  const to = Math.min(total, page * perPage);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1 className="title">Fichiers</h1>
          <p className="subtitle">
            {counts.all} fichiers · les liens actuels <code className="chip-code">/files/&lt;id&gt;.ext</code> ne changent pas
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => fileInput.current?.click()} disabled={!!uploading}>
          + Ajouter des fichiers
        </button>
      </div>

      <input ref={fileInput} type="file" multiple hidden onChange={(e) => (e.target.files && upload(e.target.files), (e.target.value = ""))} />

      <div
        className={`dropzone ${dragOver ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          upload(e.dataTransfer.files);
        }}
      >
        <IconUpload />
        {uploading ? (
          <span role="status">
            Envoi de {uploading.total} fichier{uploading.total > 1 ? "s" : ""}… {uploading.pct} %
          </span>
        ) : (
          <span>
            Déposez vos fichiers ici, ou{" "}
            <button type="button" className="linkish" style={{ fontSize: "inherit" }} onClick={() => fileInput.current?.click()}>
              choisissez-les
            </button>
            .
          </span>
        )}
        <label className="row" style={{ gap: 6, fontSize: 14 }}>
          Dossier
          <select className="select" style={{ padding: 6 }} value={uploadFolder} onChange={(e) => setUploadFolder(e.target.value)}>
            <option value="">Aucun (facultatif)</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="hint" style={{ marginTop: -8 }}>
        Envoi depuis learn par la route dédiée (jeton admin) : inchangé. Sans dossier précisé, le fichier arrive dans « Sans dossier ». Le dossier
        n&apos;est qu&apos;un classement : il ne change jamais l&apos;URL du fichier.
      </p>

      <div className="layout-side">
        <aside className="card side" aria-label="Dossiers">
          <span className="side-title">Dossiers · facultatifs</span>
          {folderLinks.map((f) => (
            <Link key={f.key || "tous"} href={hrefWith({ dossier: f.key })} aria-current={query.dossier === f.key ? "true" : undefined}>
              <span style={{ overflowWrap: "anywhere" }}>{f.label}</span>
              <span className="count">{f.count}</span>
            </Link>
          ))}
          {newFolder === null ? (
            <button type="button" className="side-item linkish" style={{ textDecoration: "none" }} onClick={() => setNewFolder("")}>
              + Nouveau dossier
            </button>
          ) : (
            <form onSubmit={submitNewFolder} className="row" style={{ padding: 6, gap: 6 }}>
              <input
                className="input grow"
                autoFocus
                aria-label="Nom du nouveau dossier"
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setNewFolder(null)}
                style={{ padding: 7 }}
              />
              <button className="btn btn-sm" type="submit">
                Créer
              </button>
            </form>
          )}
          {currentFolder && (
            <div style={{ borderTop: "1px solid var(--line)", marginTop: 6, paddingTop: 6 }}>
              {renaming === null ? (
                <div className="row" style={{ padding: "4px 10px", gap: 12 }}>
                  <button type="button" className="linkish" onClick={() => setRenaming(folders.find((f) => f.id === currentFolder)?.name ?? "")}>
                    Renommer
                  </button>
                  <button type="button" className="linkish" onClick={removeFolder}>
                    Supprimer le dossier
                  </button>
                </div>
              ) : (
                <form onSubmit={submitRename} className="row" style={{ padding: 6, gap: 6 }}>
                  <input
                    className="input grow"
                    autoFocus
                    aria-label="Nouveau nom du dossier"
                    value={renaming}
                    onChange={(e) => setRenaming(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                    style={{ padding: 7 }}
                  />
                  <button className="btn btn-sm" type="submit">
                    OK
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>

        <div className="main-col">
          <div className="row">
            <label className="search">
              <IconSearch />
              <input type="search" placeholder="Rechercher un fichier…" aria-label="Rechercher un fichier" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <select aria-label="Type" className="select" value={query.type} onChange={(e) => navigate({ type: e.target.value })}>
              <option value="">Tous les types</option>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
              <option value="autres">Autres</option>
            </select>
            <select
              aria-label="Tri"
              className="select"
              value={`${query.sort}-${query.order}`}
              onChange={(e) => {
                const [sort, order] = e.target.value.split("-");
                navigate({ sort, order });
              }}
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
              {!SORTS.some((s) => s.value === `${query.sort}-${query.order}`) && <option value={`${query.sort}-${query.order}`}>Tri personnalisé</option>}
            </select>
            <select aria-label="Origine" className="select" value={query.origine} onChange={(e) => navigate({ origine: e.target.value })}>
              <option value="">Toutes origines</option>
              <option value="ui">Interface</option>
              <option value="learn">learn (API)</option>
              <option value="none">Anciens fichiers (—)</option>
            </select>
          </div>

          {selected.size > 0 && (
            <div className="selbar" role="region" aria-label="Actions sur la sélection">
              <strong>
                {selected.size} sélectionné{selected.size > 1 ? "s" : ""}
              </strong>
              <span className="grow" />
              <a className="btn btn-peach" href={`/admin/api/files/zip?${zipParams}`}>
                Télécharger (.zip)
              </a>
              <button type="button" className="btn btn-peach" onClick={() => setMoveOpen(true)}>
                Classer dans…
              </button>
              <button type="button" className="btn btn-ghost-light" onClick={() => removeFiles([...selected])}>
                Supprimer
              </button>
            </div>
          )}

          <div className="card table-wrap" aria-busy={pending}>
            <table className="table" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>
                    <input type="checkbox" aria-label="Tout sélectionner" checked={allSelected} onChange={toggleAll} />
                  </th>
                  <th>Fichier</th>
                  <th>Dossier</th>
                  <th>Origine</th>
                  <th>Taille</th>
                  <th>Ajouté</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.name} className={selected.has(f.name) ? "selected" : undefined}>
                    <td>
                      <input type="checkbox" aria-label={`Sélectionner ${f.label}`} checked={selected.has(f.name)} onChange={() => toggle(f.name)} />
                    </td>
                    <td>
                      <div className="cell-file">
                        <span className="ext">{f.type === "inconnu" ? "?" : f.type}</span>
                        <div style={{ minWidth: 0 }}>
                          <div className="name">
                            <a href={`/files/${f.name}`} style={{ color: "inherit", textDecoration: "none" }}>
                              {f.label}
                            </a>
                          </div>
                          <div className="url">/files/{f.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className={f.folder ? "" : "faint"} style={{ whiteSpace: "nowrap" }}>
                      {f.folder ?? "—"}
                    </td>
                    <td>{f.origin ? <span className={ORIGINS[f.origin].cls}>{ORIGINS[f.origin].label}</span> : <span className="faint">—</span>}</td>
                    <td className="muted">{formatSize(f.size)}</td>
                    <td className="muted">{formatDateTime(f.uploadedAt)}</td>
                    <td>
                      <div className="actions">
                        <button type="button" className="icon-btn" aria-label={`Copier le lien de ${f.label}`} title="Copier le lien" onClick={() => copy(fileUrl(f.name))}>
                          <IconLink />
                        </button>
                        <button type="button" className="icon-btn danger" aria-label={`Supprimer ${f.label}`} title="Supprimer" onClick={() => removeFiles([f.name])}>
                          <IconTrash />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!files.length && <p className="empty">Aucun fichier ne correspond.</p>}
          </div>

          <div className="pager">
            <span>{total ? `${from}–${to} sur ${total}` : "0 fichier"}</span>
            {pages > 1 && <Pager page={page} pages={pages} href={(p) => hrefWith({ page: p > 1 ? String(p) : "" })} />}
          </div>
        </div>
      </div>

      {moveOpen && <MoveDialog folders={folders} count={selected.size} onMove={move} onClose={() => setMoveOpen(false)} onCreate={createFolderAction} />}
    </main>
  );
}

function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  return (
    <nav className="pager-links" aria-label="Pages">
      {shown.map((p, i) => (
        <span key={p} style={{ display: "contents" }}>
          {i > 0 && p - shown[i - 1] > 1 && <span aria-hidden="true">…</span>}
          <Link href={href(p)} aria-current={p === page ? "page" : undefined} aria-label={`Page ${p}`}>
            {p}
          </Link>
        </span>
      ))}
    </nav>
  );
}

function MoveDialog({
  folders,
  count,
  onMove,
  onClose,
  onCreate,
}: {
  folders: { id: number; name: string }[];
  count: number;
  onMove: (id: number | null) => void;
  onClose: () => void;
  onCreate: typeof createFolderAction;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState(folders[0] ? String(folders[0].id) : "new");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => ref.current?.showModal(), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (choice === "none") return onMove(null);
    if (choice !== "new") return onMove(Number(choice));
    const res = await onCreate(name);
    if (!res.ok || !res.id) return setError(res.ok ? "Création impossible" : res.error);
    onMove(res.id);
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="move-title" onClose={onClose}>
      <form className="dialog-body" onSubmit={submit}>
        <h2 id="move-title" className="dialog-title">
          Classer {count} fichier{count > 1 ? "s" : ""}
        </h2>
        <label className="field">
          Dossier
          <select className="select" value={choice} onChange={(e) => setChoice(e.target.value)} autoFocus>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value="none">Sans dossier</option>
            <option value="new">Nouveau dossier…</option>
          </select>
        </label>
        {choice === "new" && (
          <label className="field">
            Nom du nouveau dossier
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
        )}
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <p className="hint">Le classement ne change pas les liens des fichiers.</p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary">
            Classer
          </button>
        </div>
      </form>
    </dialog>
  );
}
