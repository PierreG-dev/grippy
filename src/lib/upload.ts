import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import Busboy from "busboy";
import { config, paths } from "./config";
import { filePath, insertFile, newFileId, type FileOrigin, type FileRow } from "./files";
import { secureFilename, splitext } from "./werkzeug";

export class UploadError extends Error {
  constructor(
    readonly code: "no_file_part" | "no_selected_file" | "too_large" | "bad_request",
    message: string,
  ) {
    super(message);
  }
}

export interface Received {
  field: string;
  filename: string;
  tmpPath: string;
  size: number;
}

/** Lit un corps multipart en flux : les fichiers vont sur disque, les champs texte en mémoire. */
export async function receiveMultipart(request: Request): Promise<{ files: Received[]; fields: Record<string, string> }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data") || !request.body) return { files: [], fields: {} };

  fs.mkdirSync(paths.tmp(), { recursive: true });
  const files: Received[] = [];
  const fields: Record<string, string> = {};
  const writes: Promise<void>[] = [];
  let tooLarge = false;

  const bb = Busboy({ headers: { "content-type": contentType }, limits: { fileSize: config.maxUploadBytes }, defParamCharset: "utf8" });
  bb.on("field", (name, value) => (fields[name] = value));
  bb.on("file", (field, stream, info) => {
    const tmpPath = path.join(paths.tmp(), `${newFileId()}.part`);
    const entry: Received = { field, filename: info.filename ?? "", tmpPath, size: 0 };
    files.push(entry);
    stream.on("data", (c: Buffer) => (entry.size += c.length));
    stream.on("limit", () => (tooLarge = true));
    const write = pipeline(stream, fs.createWriteStream(tmpPath));
    write.catch(() => {}); // erreur reprise par Promise.all ci-dessous
    writes.push(write);
  });

  try {
    await pipeline(Readable.fromWeb(request.body as import("node:stream/web").ReadableStream), bb);
    await Promise.all(writes);
  } catch {
    discard(files);
    throw new UploadError("bad_request", "Corps multipart invalide");
  }
  if (tooLarge) {
    discard(files);
    throw new UploadError("too_large", "Fichier trop volumineux");
  }
  return { files, fields };
}

export function discard(files: Received[]) {
  for (const f of files) fs.rmSync(f.tmpPath, { force: true });
}

/**
 * Nom d'origine et extension d'un fichier reçu.
 * Le nom d'origine est gardé tel quel (accents compris) : il ne sert qu'à l'affichage.
 * L'extension du nom stocké reste sûre pour une URL : celle du nom d'origine si elle est simple
 * (lettres et chiffres, casse conservée comme avant), sinon celle de secure_filename.
 */
export function namesFor(filename: string): { original: string; ext: string } {
  const original = (filename.split(/[/\\]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255);
  const ext = splitext(original)[1];
  return { original, ext: /^\.[A-Za-z0-9]{1,16}$/.test(ext) ? ext : splitext(secureFilename(filename))[1] };
}

/** Enregistre un fichier reçu sous le nom <uuid hex><extension>, comme l'ancienne version. */
export function storeReceived(received: Received, opts: { origin: FileOrigin; folderId?: number | null }): FileRow {
  const { original, ext } = namesFor(received.filename);
  const name = `${newFileId()}${ext}`;
  fs.renameSync(received.tmpPath, filePath(name));
  const row = {
    name,
    original_name: original,
    size: received.size,
    uploaded_at: Date.now() / 1000,
    folder_id: opts.folderId ?? null,
    origin: opts.origin,
  };
  insertFile(row);
  return { ...row, content_type: null, etag: null };
}
