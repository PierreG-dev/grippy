import { Readable } from "node:stream";
import yauzl from "yauzl";

export interface UnzipEntry {
  name: string;
  size: number;
  mtime: Date;
  open: () => Promise<Readable>;
  read: () => Promise<Buffer>;
}

/** Parcourt les entrées d'une archive, une à la fois (le callback est attendu avant la suivante). */
export function eachZipEntry(zipPath: string, onEntry: (e: UnzipEntry) => Promise<void> | void): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName.endsWith("/")) return zip.readEntry();
        const open = () =>
          new Promise<Readable>((res, rej) => zip.openReadStream(entry, (e, s) => (e || !s ? rej(e) : res(s))));
        const read = async () => {
          const chunks: Buffer[] = [];
          for await (const c of await open()) chunks.push(c as Buffer);
          return Buffer.concat(chunks);
        };
        Promise.resolve(onEntry({ name: entry.fileName, size: entry.uncompressedSize, mtime: entry.getLastModDate(), open, read }))
          .then(() => zip.readEntry())
          .catch((e) => {
            zip.close();
            reject(e);
          });
      });
      zip.readEntry();
    });
  });
}
