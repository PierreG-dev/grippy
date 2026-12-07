import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db } from "./db";
import { paths } from "./config";
import { fileType, mimeType, werkzeugEtag } from "./werkzeug";
import { pyDumpIndent } from "./pyjson";

export type FileOrigin = "ui" | "learn";

export interface FileRow {
  name: string;
  original_name: string | null;
  size: number;
  uploaded_at: number;
  folder_id: number | null;
  origin: FileOrigin | null;
  content_type: string | null;
  etag: string | null;
}

export interface FileInfo extends FileRow {
  folder_name: string | null;
  type: string;
}

export interface Folder {
  id: number;
  name: string;
  created_at: string;
  count: number;
}

/** Nom réservé : l'ancienne version exposait son fichier de métadonnées à cette adresse. */
export const METADATA_NAME = "metadata.json";

export const filePath = (name: string) => path.join(paths.uploads(), name);

/** Le nom est servi tel quel depuis le dossier : pas de séparateur ni de nom spécial. */
export function isSafeName(name: string): boolean {
  return !!name && !/[/\\\0]/.test(name) && name !== "." && name !== ".." && name !== METADATA_NAME;
}

export function getFile(name: string): FileRow | undefined {
  return db().prepare("SELECT * FROM files WHERE name = ?").get(name) as FileRow | undefined;
}

export function contentTypeOf(f: FileRow) {
  return f.content_type ?? mimeType(f.name);
}

export function etagOf(f: FileRow) {
  return f.etag ?? werkzeugEtag(f.uploaded_at, f.size, filePath(f.name));
}

export const newFileId = () => crypto.randomUUID().replaceAll("-", "");

export function insertFile(row: Omit<FileRow, "content_type" | "etag">) {
  db()
    .prepare(
      `INSERT INTO files (name, original_name, size, uploaded_at, folder_id, origin)
       VALUES (@name, @original_name, @size, @uploaded_at, @folder_id, @origin)`,
    )
    .run(row);
}

/** Supprime le fichier et sa ligne. Renvoie false s'il n'existait pas. */
export function deleteFile(name: string): boolean {
  if (!isSafeName(name)) return false;
  const existed = db().prepare("DELETE FROM files WHERE name = ?").run(name).changes > 0;
  try {
    fs.unlinkSync(filePath(name));
    return true;
  } catch {
    return existed;
  }
}

export type SortKey = "date" | "name" | "size" | "type";

/** Familles de types proposées dans le filtre. */
export const CATEGORIES: Record<string, { label: string; exts: string[] }> = {
  archives: { label: "Archives (zip, 7z, gz…)", exts: ["zip", "7z", "gz", "tgz", "rar", "tar", "bz2", "xz"] },
  images: { label: "Images", exts: ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "ico", "bmp"] },
  pdf: { label: "PDF", exts: ["pdf"] },
  audio: { label: "Audio", exts: ["mp3", "wav", "ogg", "flac", "m4a"] },
  video: { label: "Vidéo", exts: ["mp4", "webm", "mov", "avi", "mkv"] },
};

export interface ListQuery {
  q?: string;
  /** Famille (archives, images…) ou "autres". */
  category?: string;
  /** "ui", "learn" ou "none" (anciens fichiers). */
  origin?: string;
  folder?: number | "none" | null;
  sort?: SortKey;
  order?: "asc" | "desc";
  page?: number;
  perPage?: number;
}

const SORT_SQL: Record<SortKey, string> = {
  date: "f.uploaded_at",
  // Le nom affiché est le nom d'origine (le nom stocké est aléatoire).
  name: "lower(coalesce(f.original_name, f.name))",
  size: "f.size",
  type: "lower(f.name)",
};

/** Liste filtrée, triée et paginée. `perPage: 0` renvoie tout. */
export function listFiles(query: ListQuery = {}) {
  const where: string[] = [];
  const params: Record<string, unknown> = {};
  if (query.q) {
    where.push("(coalesce(f.original_name, '') LIKE @q ESCAPE '\\' OR f.name LIKE @q ESCAPE '\\')");
    params.q = `%${query.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  }
  if (query.folder === "none") where.push("f.folder_id IS NULL");
  else if (typeof query.folder === "number") {
    where.push("f.folder_id = @folder");
    params.folder = query.folder;
  }
  if (query.origin === "none") where.push("f.origin IS NULL");
  else if (query.origin === "ui" || query.origin === "learn") {
    where.push("f.origin = @origin");
    params.origin = query.origin;
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const sort = query.sort ?? "date";
  const order = query.order === "asc" ? "ASC" : "DESC";

  const rows = db()
    .prepare(
      `SELECT f.*, d.name AS folder_name FROM files f LEFT JOIN folders d ON d.id = f.folder_id
       ${whereSql} ORDER BY ${SORT_SQL[sort]} ${order}, f.uploaded_at DESC`,
    )
    .all(params) as (FileRow & { folder_name: string | null })[];

  let files: FileInfo[] = rows.map((r) => ({ ...r, type: fileType(r.name) }));
  // Le type n'est pas une colonne : filtré et trié ici.
  if (query.category) {
    const known = Object.values(CATEGORIES).flatMap((c) => c.exts);
    const exts = CATEGORIES[query.category]?.exts;
    files = files.filter((f) => (exts ? exts.includes(f.type) : !known.includes(f.type)));
  }
  if (sort === "type") {
    files.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) * (order === "ASC" ? 1 : -1));
  }

  const total = files.length;
  const perPage = query.perPage ?? 50;
  const pages = perPage ? Math.max(1, Math.ceil(total / perPage)) : 1;
  const page = Math.min(Math.max(1, query.page ?? 1), pages);
  if (perPage) files = files.slice((page - 1) * perPage, page * perPage);
  return { files, total, page, pages, perPage };
}

export function totals() {
  return db().prepare("SELECT count(*) AS count, coalesce(sum(size), 0) AS size FROM files").get() as { count: number; size: number };
}

// --- Dossiers

export function listFolders(): Folder[] {
  return db()
    .prepare(
      `SELECT d.id, d.name, d.created_at, count(f.name) AS count
       FROM folders d LEFT JOIN files f ON f.folder_id = d.id
       GROUP BY d.id ORDER BY d.name COLLATE NOCASE`,
    )
    .all() as Folder[];
}

export function createFolder(name: string): number {
  return Number(db().prepare("INSERT INTO folders (name, created_at) VALUES (?, ?)").run(name, new Date().toISOString()).lastInsertRowid);
}

export function renameFolder(id: number, name: string) {
  db().prepare("UPDATE folders SET name = ? WHERE id = ?").run(name, id);
}

/** Supprime le dossier ; ses fichiers passent dans « Sans dossier ». */
export function deleteFolder(id: number) {
  db().prepare("DELETE FROM folders WHERE id = ?").run(id);
}

export function moveFiles(names: string[], folderId: number | null) {
  const stmt = db().prepare("UPDATE files SET folder_id = ? WHERE name = ?");
  db().transaction(() => names.forEach((n) => stmt.run(folderId, n)))();
}

// --- Compatibilité : contenu de l'ancien uploads/metadata.json

/** Reconstitue metadata.json comme l'ancienne version l'écrivait (json.dump, indent=2). */
export function legacyMetadataJson(): string {
  const out: Record<string, unknown> = {};
  const orphans = db().prepare("SELECT name, data FROM metadata_orphans").all() as { name: string; data: string }[];
  const files = db().prepare("SELECT name, original_name FROM files WHERE original_name IS NOT NULL ORDER BY uploaded_at").all() as {
    name: string;
    original_name: string;
  }[];
  for (const o of orphans) out[o.name] = JSON.parse(o.data);
  for (const f of files) out[f.name] = { original_name: f.original_name };
  return pyDumpIndent(out);
}
