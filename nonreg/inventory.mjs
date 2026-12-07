// Inventaire de l'existant, lu depuis les exports de production (jamais modifiés).
import fs from "node:fs";
import path from "node:path";
import yauzl from "yauzl";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Dernier export correspondant au motif (ex. grippy-files-*.zip) à la racine du dépôt. */
export function latestExport(prefix) {
  const names = fs
    .readdirSync(ROOT)
    .filter((n) => n.startsWith(prefix) && n.endsWith(".zip"))
    .sort();
  if (!names.length) throw new Error(`Aucun export ${prefix}*.zip à la racine du dépôt`);
  return path.join(ROOT, names.at(-1));
}

/** Liste les entrées d'un zip et lit en mémoire celles demandées. */
export function readZip(zipPath, wanted = () => false) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      const entries = [];
      const contents = {};
      zip.on("entry", (entry) => {
        entries.push({ name: entry.fileName, size: entry.uncompressedSize, mtime: entry.getLastModDate() });
        if (!wanted(entry.fileName)) return zip.readEntry();
        zip.openReadStream(entry, (e, stream) => {
          if (e) return reject(e);
          const chunks = [];
          stream.on("data", (c) => chunks.push(c));
          stream.on("end", () => {
            contents[entry.fileName] = Buffer.concat(chunks);
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve({ entries, contents }));
      zip.on("error", reject);
      zip.readEntry();
    });
  });
}

/**
 * Inventaire : fichiers stockés, métadonnées et routes mock.
 * `mocksRaw` est le texte exact de l'export des routes.
 */
export async function loadInventory({ filesZip, mocksZip } = {}) {
  filesZip ??= latestExport("grippy-files-");
  mocksZip ??= latestExport("grippy-mocks-");

  const files = await readZip(filesZip, (n) => n === "metadata.json");
  const metadata = JSON.parse(files.contents["metadata.json"]?.toString("utf8") ?? "{}");
  const stored = files.entries.filter((e) => e.name !== "metadata.json");

  const mocks = await readZip(mocksZip, (n) => n.endsWith(".json"));
  const [mocksName] = Object.keys(mocks.contents);
  const mocksRaw = mocks.contents[mocksName].toString("utf8");

  return { filesZip, mocksZip, stored, metadata, mocksRaw, mocks: JSON.parse(mocksRaw) };
}
