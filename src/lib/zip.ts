import { Readable } from "node:stream";
import yazl from "yazl";

export interface ZipEntry {
  name: string;
  /** Chemin d'un fichier sur disque, ou contenu en mémoire. */
  file?: string;
  data?: Buffer | string;
  mtime?: Date;
}

/** Archive produite en flux, sans fichier temporaire. Les fichiers sont stockés sans compression. */
export function zipStream(entries: Iterable<ZipEntry>, { compress = false } = {}): ReadableStream {
  const zip = new yazl.ZipFile();
  for (const e of entries) {
    const opts = { mtime: e.mtime ?? new Date(), compress };
    if (e.file) zip.addFile(e.file, e.name, opts);
    else zip.addBuffer(Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data ?? "", "utf8"), e.name, { ...opts, compress: true });
  }
  zip.end();
  return Readable.toWeb(zip.outputStream as Readable) as ReadableStream;
}

export function zipResponse(stream: ReadableStream, filename: string) {
  return new Response(stream, {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename=${filename}` },
  });
}
