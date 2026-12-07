// Sauvegarde complète : une archive datée avec les fichiers, leurs métadonnées, les routes et un manifeste.
//
//   manifest.json  format, version, date, inventaire
//   files.json     métadonnées des fichiers, dossiers, anciennes métadonnées orphelines
//   mocks.json     routes et options
//   files/<nom>    fichiers, sous leur nom stocké
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Writable } from "node:stream";
import { db, getMeta, setMeta } from "./db";
import { paths } from "./config";
import { filePath, isSafeName, type FileRow } from "./files";
import { MOCK_PREFIX } from "./mock-engine";
import { parseLossless, pyDumpIndent, PyNumber, type PyValue } from "./pyjson";
import { listRoutes, type RouteRow } from "./routes";
import { eachZipEntry } from "./unzip";
import { zipStream, type ZipEntry } from "./zip";

export const BACKUP_FORMAT = "grippy-sauvegarde";
export const BACKUP_VERSION = 1;

export interface BackupSettings {
  frequency: "daily" | "weekly" | "off";
  keep: number;
}

const DEFAULT_SETTINGS: BackupSettings = { frequency: "weekly", keep: 4 };

export const getBackupSettings = () => ({ ...DEFAULT_SETTINGS, ...getMeta<Partial<BackupSettings>>("backup_settings", {}) });

export function setBackupSettings(s: BackupSettings) {
  setMeta("backup_settings", {
    frequency: ["daily", "weekly", "off"].includes(s.frequency) ? s.frequency : "weekly",
    keep: Math.min(52, Math.max(1, Math.floor(s.keep) || 4)),
  });
}

interface FileEntry extends Omit<FileRow, "folder_id"> {
  folder: string | null;
}

interface FilesJson {
  folders: { name: string; created_at: string }[];
  files: FileEntry[];
  metadata_orphans: { name: string; data: string }[];
}

type RouteEntry = Omit<RouteRow, "legacy"> & { legacy: boolean };

export interface Manifest {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  includes: { files: boolean; routes: boolean };
  inventory: { files: number; bytes: number; folders: number; routes: number };
}

const today = () => new Date().toISOString().slice(0, 10);
export const backupName = (date = today()) => `grippy-sauvegarde-${date}.zip`;

/** Entrées de l'archive pour l'état actuel. */
export function backupEntries(includes: { files: boolean; routes: boolean }): ZipEntry[] {
  const d = db();
  const folders = d.prepare("SELECT id, name, created_at FROM folders ORDER BY name").all() as { id: number; name: string; created_at: string }[];
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  const rows = includes.files ? (d.prepare("SELECT * FROM files ORDER BY uploaded_at").all() as FileRow[]) : [];
  const routes = includes.routes ? listRoutes() : [];

  const filesJson: FilesJson = {
    folders: includes.files ? folders.map(({ name, created_at }) => ({ name, created_at })) : [],
    files: rows.map(({ folder_id, ...r }) => ({ ...r, folder: folder_id ? (folderName.get(folder_id) ?? null) : null })),
    metadata_orphans: includes.files ? (d.prepare("SELECT name, data FROM metadata_orphans").all() as FilesJson["metadata_orphans"]) : [],
  };
  const mocksJson: RouteEntry[] = routes.map((r) => ({
    path: r.path,
    method: r.method,
    body: r.body,
    legacy: r.legacy,
    group_name: r.group,
    options: r.options ? JSON.stringify(r.options) : null,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
  }));
  const manifest: Manifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    includes,
    inventory: { files: rows.length, bytes: rows.reduce((s, r) => s + r.size, 0), folders: filesJson.folders.length, routes: routes.length },
  };

  return [
    { name: "manifest.json", data: JSON.stringify(manifest, null, 2) },
    { name: "files.json", data: JSON.stringify(filesJson, null, 2) },
    { name: "mocks.json", data: JSON.stringify(mocksJson, null, 2) },
    ...rows.map((r) => ({ name: `files/${r.name}`, file: filePath(r.name), mtime: new Date(r.uploaded_at * 1000) })),
  ];
}

// --- Sauvegardes sur le serveur

export function listServerBackups() {
  fs.mkdirSync(paths.backups(), { recursive: true });
  return fs
    .readdirSync(paths.backups())
    .filter((n) => n.endsWith(".zip"))
    .map((name) => {
      const st = fs.statSync(path.join(paths.backups(), name));
      return { name, size: st.size, createdAt: st.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Écrit une sauvegarde complète dans data/backups. */
export async function writeServerBackup(label: "auto" | "avant-import"): Promise<string> {
  fs.mkdirSync(paths.backups(), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const name = `grippy-sauvegarde-${stamp}-${label}.zip`;
  const tmp = path.join(paths.backups(), `${name}.part`);
  const web = zipStream(backupEntries({ files: true, routes: true }));
  await pipeline(web as unknown as NodeJS.ReadableStream, fs.createWriteStream(tmp));
  fs.renameSync(tmp, path.join(paths.backups(), name));
  return name;
}

/** Garde les `keep` dernières sauvegardes automatiques. */
export function pruneAutoBackups(keep: number) {
  const autos = listServerBackups().filter((b) => b.name.endsWith("-auto.zip"));
  for (const b of autos.slice(keep)) fs.rmSync(path.join(paths.backups(), b.name), { force: true });
}

const PERIOD_MS = { daily: 24 * 3600_000, weekly: 7 * 24 * 3600_000 };

/** Appelée régulièrement : fait la sauvegarde automatique si elle est due. */
export async function runAutoBackupIfDue(now = Date.now()) {
  const s = getBackupSettings();
  if (s.frequency === "off") return null;
  const last = getMeta<number>("backup_last_auto", 0);
  if (now - last < PERIOD_MS[s.frequency]) return null;
  const name = await writeServerBackup("auto");
  setMeta("backup_last_auto", now);
  pruneAutoBackups(s.keep);
  return name;
}

// --- Import

export interface ImportPreview {
  id: string;
  kind: "grippy" | "ancien" | "ancien-routes";
  manifest: Manifest | null;
  files: { added: string[]; identical: string[]; conflicts: { name: string; label: string }[] };
  routes: { added: string[]; identical: string[]; conflicts: string[] };
  folders: string[];
}

interface ParsedArchive {
  kind: ImportPreview["kind"];
  manifest: Manifest | null;
  files: FilesJson;
  routes: RouteEntry[];
}

const importPath = (id: string) => path.join(paths.tmp(), `import-${id}.zip`);

export async function saveImportUpload(src: string): Promise<string> {
  fs.mkdirSync(paths.tmp(), { recursive: true });
  const id = crypto.randomUUID();
  fs.renameSync(src, importPath(id));
  return id;
}

/**
 * Export des routes de l'ancienne version (grippy-mocks-*.json, ou mocks.json de /admin/mocks/download) :
 * `{ "/api/mock/…": { method, response } }`. Renvoie null si le JSON n'a pas cette forme.
 */
function legacyMocksRoutes(raw: string): RouteEntry[] | null {
  let data: PyValue;
  try {
    data = parseLossless(raw);
  } catch {
    return null;
  }
  const isObject = (v: PyValue): v is { [key: string]: PyValue } => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof PyNumber);
  if (!isObject(data)) return null;
  const entries = Object.entries(data);
  if (!entries.length || !entries.every(([p, def]) => p.startsWith(MOCK_PREFIX) && isObject(def) && "response" in def)) return null;
  const now = new Date().toISOString();
  return entries.map(([p, def]) => {
    const d = def as { [key: string]: PyValue };
    return {
      path: p,
      method: typeof d.method === "string" ? d.method.toUpperCase() : "GET",
      body: pyDumpIndent(d.response, false),
      legacy: true,
      group_name: null,
      options: null,
      created_at: now,
      updated_at: now,
    };
  });
}

const LEGACY_MOCKS_MAX = 50 * 1024 * 1024;

function isZip(file: string) {
  const fd = fs.openSync(file, "r");
  try {
    const head = Buffer.alloc(2);
    fs.readSync(fd, head, 0, 2, 0);
    return head.toString("latin1") === "PK";
  } finally {
    fs.closeSync(fd);
  }
}

async function parseArchive(zipPath: string): Promise<ParsedArchive> {
  const emptyFiles = (): FilesJson => ({ folders: [], files: [], metadata_orphans: [] });

  // Fichier JSON seul (pas une archive) : export des routes de l'ancienne version.
  if (!isZip(zipPath)) {
    const routes = fs.statSync(zipPath).size <= LEGACY_MOCKS_MAX ? legacyMocksRoutes(fs.readFileSync(zipPath, "utf8")) : null;
    if (!routes) throw new Error("Fichier non reconnu : ni archive .zip, ni export des routes de l'ancienne version.");
    return { kind: "ancien-routes", manifest: null, files: emptyFiles(), routes };
  }

  let manifest: Manifest | null = null;
  let files: FilesJson | null = null;
  let routes: RouteEntry[] = [];
  let legacyRoutes: RouteEntry[] | null = null;
  let legacyMetadata: Record<string, { original_name?: string }> | null = null;
  const legacyBlobs = new Map<string, { size: number; mtime: Date }>();

  await eachZipEntry(zipPath, async (e) => {
    if (e.name === "manifest.json") manifest = JSON.parse((await e.read()).toString("utf8"));
    else if (e.name === "files.json") files = JSON.parse((await e.read()).toString("utf8"));
    else if (e.name === "metadata.json") legacyMetadata = JSON.parse((await e.read()).toString("utf8"));
    else if (e.name.startsWith("files/")) return;
    else if (e.name.endsWith(".json") && !e.name.includes("/") && e.size <= LEGACY_MOCKS_MAX) {
      // mocks.json d'une sauvegarde (tableau), ou export des routes de l'ancienne version (objet).
      const raw = (await e.read()).toString("utf8");
      const old = legacyMocksRoutes(raw);
      if (old) legacyRoutes = old;
      else if (e.name === "mocks.json") routes = JSON.parse(raw);
      else legacyBlobs.set(e.name, { size: e.size, mtime: e.mtime });
    } else if (!e.name.includes("/")) legacyBlobs.set(e.name, { size: e.size, mtime: e.mtime });
  });

  if (manifest) {
    const m = manifest as Manifest;
    if (m.format !== BACKUP_FORMAT) throw new Error("Archive non reconnue (manifeste inconnu).");
    if (m.version > BACKUP_VERSION) throw new Error("Sauvegarde faite par une version plus récente de Grippy.");
    return { kind: "grippy", manifest: m, files: files ?? emptyFiles(), routes };
  }

  // Affectés dans le rappel ci-dessus : TypeScript ne le voit pas.
  const oldRoutes = legacyRoutes as RouteEntry[] | null;
  if (oldRoutes && !legacyMetadata && !legacyBlobs.size) {
    return { kind: "ancien-routes", manifest: null, files: emptyFiles(), routes: oldRoutes };
  }

  // Ancien « Télécharger tout » (backup.zip) : fichiers à plat et metadata.json.
  if (legacyMetadata || legacyBlobs.size) {
    const meta = (legacyMetadata as Record<string, { original_name?: string }> | null) ?? {};
    const list: FileEntry[] = [...legacyBlobs].map(([name, b]) => ({
      name,
      original_name: typeof meta[name]?.original_name === "string" ? meta[name].original_name! : null,
      size: b.size,
      uploaded_at: b.mtime.getTime() / 1000,
      folder: null,
      origin: null,
      content_type: null,
      etag: null,
    }));
    return {
      kind: "ancien",
      manifest: null,
      files: { folders: [], files: list, metadata_orphans: [] },
      routes: oldRoutes ?? [],
    };
  }
  throw new Error("Archive non reconnue : ni sauvegarde Grippy, ni ancien backup.zip, ni export des routes.");
}

const blobName = (p: ParsedArchive, name: string) => (p.kind === "ancien" ? name : `files/${name}`);

export async function previewImport(id: string): Promise<ImportPreview> {
  const p = await parseArchive(importPath(id));
  const d = db();
  const fileStmt = d.prepare("SELECT size FROM files WHERE name = ?");
  const routeStmt = d.prepare("SELECT * FROM routes WHERE path = ?");
  const out: ImportPreview = {
    id,
    kind: p.kind,
    manifest: p.manifest,
    files: { added: [], identical: [], conflicts: [] },
    routes: { added: [], identical: [], conflicts: [] },
    folders: p.files.folders.map((f) => f.name),
  };
  for (const f of p.files.files) {
    const cur = fileStmt.get(f.name) as { size: number } | undefined;
    if (!cur) out.files.added.push(f.name);
    else if (cur.size === f.size) out.files.identical.push(f.name);
    else out.files.conflicts.push({ name: f.name, label: f.original_name ?? f.name });
  }
  for (const r of p.routes) {
    const cur = routeStmt.get(r.path) as RouteRow | undefined;
    if (!cur) out.routes.added.push(r.path);
    else if (cur.body === r.body && cur.method === r.method && !!cur.legacy === r.legacy && (cur.options ?? null) === (r.options ?? null))
      out.routes.identical.push(r.path);
    else out.routes.conflicts.push(r.path);
  }
  return out;
}

export interface ApplyOptions {
  mode: "merge" | "replace";
  /** Mode fusion : éléments en conflit à écraser. */
  overwriteFiles?: string[];
  overwriteRoutes?: string[];
}

/** Applique l'import. En mode « Tout remplacer », une sauvegarde de l'état actuel est faite avant. */
export async function applyImport(id: string, opts: ApplyOptions) {
  const zipPath = importPath(id);
  const p = await parseArchive(zipPath);
  let safety: string | null = null;
  const d = db();

  const wantedFiles = new Set<string>();
  const overwriteFiles = new Set(opts.overwriteFiles ?? []);
  const overwriteRoutes = new Set(opts.overwriteRoutes ?? []);
  const exists = d.prepare("SELECT 1 FROM files WHERE name = ?");
  for (const f of p.files.files) {
    if (!isSafeName(f.name)) continue;
    if (opts.mode === "replace" || !exists.get(f.name) || overwriteFiles.has(f.name)) wantedFiles.add(f.name);
  }

  if (opts.mode === "replace") {
    safety = await writeServerBackup("avant-import");
    for (const r of d.prepare("SELECT name FROM files").all() as { name: string }[]) fs.rmSync(filePath(r.name), { force: true });
    d.transaction(() => {
      d.exec("DELETE FROM files; DELETE FROM folders; DELETE FROM metadata_orphans; DELETE FROM routes;");
    })();
  }

  // Fichiers : extraits vers un nom temporaire puis renommés.
  fs.mkdirSync(paths.uploads(), { recursive: true });
  const byBlob = new Map(p.files.files.map((f) => [blobName(p, f.name), f.name]));
  if (wantedFiles.size) await eachZipEntry(zipPath, async (e) => {
    const name = byBlob.get(e.name);
    if (!name || !wantedFiles.has(name)) return;
    const tmp = path.join(paths.uploads(), `.${name}.import`);
    await pipeline(await e.open(), fs.createWriteStream(tmp) as Writable);
    fs.renameSync(tmp, filePath(name));
  });

  d.transaction(() => {
    const folderIds = new Map<string, number>();
    const getFolder = d.prepare("SELECT id FROM folders WHERE name = ?");
    const addFolder = d.prepare("INSERT INTO folders (name, created_at) VALUES (?, ?)");
    const folderId = (name: string | null, createdAt?: string) => {
      if (!name) return null;
      if (folderIds.has(name)) return folderIds.get(name)!;
      const row = getFolder.get(name) as { id: number } | undefined;
      const id = row?.id ?? Number(addFolder.run(name, createdAt ?? new Date().toISOString()).lastInsertRowid);
      folderIds.set(name, id);
      return id;
    };
    for (const f of p.files.folders) folderId(f.name, f.created_at);

    const upsertFile = d.prepare(
      `INSERT INTO files (name, original_name, size, uploaded_at, folder_id, origin, content_type, etag)
       VALUES (@name, @original_name, @size, @uploaded_at, @folder_id, @origin, @content_type, @etag)
       ON CONFLICT(name) DO UPDATE SET original_name = excluded.original_name, size = excluded.size,
         uploaded_at = excluded.uploaded_at, folder_id = excluded.folder_id, origin = excluded.origin,
         content_type = excluded.content_type, etag = excluded.etag`,
    );
    for (const f of p.files.files) {
      if (!wantedFiles.has(f.name) || !fs.existsSync(filePath(f.name))) continue;
      const { folder, ...row } = f;
      upsertFile.run({ ...row, folder_id: folderId(folder) });
    }
    const orphan = d.prepare("INSERT OR IGNORE INTO metadata_orphans (name, data) VALUES (?, ?)");
    for (const o of p.files.metadata_orphans) orphan.run(o.name, o.data);

    const routeExists = d.prepare("SELECT 1 FROM routes WHERE path = ?");
    const upsertRoute = d.prepare(
      `INSERT INTO routes (path, method, body, legacy, group_name, options, created_at, updated_at)
       VALUES (@path, @method, @body, @legacy, @group_name, @options, @created_at, @updated_at)
       ON CONFLICT(path) DO UPDATE SET method = excluded.method, body = excluded.body, legacy = excluded.legacy,
         group_name = excluded.group_name, options = excluded.options, created_at = excluded.created_at, updated_at = excluded.updated_at`,
    );
    for (const r of p.routes) {
      if (opts.mode === "merge" && routeExists.get(r.path) && !overwriteRoutes.has(r.path)) continue;
      upsertRoute.run({ ...r, legacy: r.legacy ? 1 : 0, options: r.options ?? null });
    }
  })();

  fs.rmSync(zipPath, { force: true });
  return { safety, files: wantedFiles.size, routes: p.routes.length };
}

export function discardImport(id: string) {
  fs.rmSync(importPath(id), { force: true });
}

/** Retire les imports abandonnés de plus d'un jour. */
export function cleanTmp() {
  try {
    for (const n of fs.readdirSync(paths.tmp())) {
      const p = path.join(paths.tmp(), n);
      if (Date.now() - fs.statSync(p).mtimeMs > 24 * 3600_000) fs.rmSync(p, { force: true });
    }
  } catch {
    // dossier absent
  }
}
