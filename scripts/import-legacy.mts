// Reprise des données de l'ancienne version, depuis ses exports (jamais modifiés).
//
//   npx tsx scripts/import-legacy.mts [--files grippy-files-….zip] [--mocks grippy-mocks-….zip]
//                                    [--capture nonreg/captures/prod.json] [--data data]
//
// La capture de production (facultative mais recommandée) apporte ce que l'export n'a pas :
// date d'envoi exacte (horodatage de l'ETag), Content-Type et ETag servis. Elle sert aussi à
// vérifier l'empreinte de chaque fichier et le corps de chaque route.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    files: { type: "string" },
    mocks: { type: "string" },
    capture: { type: "string", default: "nonreg/captures/prod.json" },
    data: { type: "string", default: "data" },
  },
});
process.env.GRIPPY_DATA_DIR = path.resolve(args.data!);

const { db } = await import("../src/lib/db");
const { paths, config } = await import("../src/lib/config");
const { eachZipEntry } = await import("../src/lib/unzip");
const { parseLossless, pyDumpIndent, jsonifyBody } = await import("../src/lib/pyjson");
const { MOCK_PREFIX } = await import("../src/lib/mock-engine");

const latest = (prefix: string) => {
  const names = fs.readdirSync(".").filter((n) => n.startsWith(prefix) && n.endsWith(".zip")).sort();
  if (!names.length) throw new Error(`Aucun export ${prefix}*.zip trouvé`);
  return names.at(-1)!;
};
const filesZip = args.files ?? latest("grippy-files-");
const mocksZip = args.mocks ?? latest("grippy-mocks-");

interface Captured {
  status: number;
  headers: Record<string, string>;
  sha256: string;
  body: string | null;
}
const captured = new Map<string, Captured>();
if (fs.existsSync(args.capture!)) {
  const capture = JSON.parse(fs.readFileSync(args.capture!, "utf8")) as { cases: { method: string; path: string; result: Captured }[] };
  for (const c of capture.cases) if (c.method === "GET") captured.set(c.path, c.result);
  console.log(`Capture : ${args.capture} (${captured.size} réponses GET)`);
} else {
  console.warn(`Pas de capture (${args.capture}) : dates à 2 secondes près (zip), types et ETag recalculés.`);
}

const database = db();
const existing = (database.prepare("SELECT (SELECT count(*) FROM files) + (SELECT count(*) FROM routes) AS n").get() as { n: number }).n;
if (existing) {
  console.error(`La base ${paths.db()} contient déjà des données : reprise annulée (utiliser un dossier --data vide).`);
  process.exit(1);
}

const warnings: string[] = [];

// --- Fichiers et métadonnées
let metadata: Record<string, Record<string, unknown>> = {};
const entries: { name: string; size: number; mtime: Date; sha256: string }[] = [];
fs.mkdirSync(paths.uploads(), { recursive: true });
fs.mkdirSync(path.join(config.dataDir, "legacy"), { recursive: true });

await eachZipEntry(filesZip, async (e) => {
  if (e.name === "metadata.json") {
    const raw = await e.read();
    fs.writeFileSync(path.join(config.dataDir, "legacy", "metadata.json"), raw);
    metadata = JSON.parse(raw.toString("utf8"));
    return;
  }
  if (e.name.includes("/")) {
    warnings.push(`entrée ignorée (sous-dossier) : ${e.name}`);
    return;
  }
  const hash = crypto.createHash("sha256");
  const out = fs.createWriteStream(path.join(paths.uploads(), e.name));
  const src = await e.open();
  src.on("data", (c: Buffer) => hash.update(c));
  await pipeline(src, out);
  entries.push({ name: e.name, size: e.size, mtime: e.mtime, sha256: hash.digest("hex") });
});

const insert = database.prepare(
  `INSERT INTO files (name, original_name, size, uploaded_at, folder_id, origin, content_type, etag)
   VALUES (@name, @original_name, @size, @uploaded_at, NULL, NULL, @content_type, @etag)`,
);
let exactDates = 0;
database.transaction(() => {
  for (const e of entries) {
    const cap = captured.get(`/files/${e.name}`);
    if (cap && cap.status === 200 && cap.sha256 !== e.sha256) warnings.push(`empreinte différente de la production : ${e.name}`);
    if (captured.size && !cap) warnings.push(`absent de la capture : ${e.name}`);
    const etag = cap?.headers.etag ?? null;
    const m = etag && /^"(\d+(?:\.\d+)?)-(\d+)-\d+"$/.exec(etag);
    if (m) exactDates++;
    const original = metadata[e.name]?.original_name;
    insert.run({
      name: e.name,
      original_name: typeof original === "string" ? original : null,
      size: e.size,
      uploaded_at: m ? Number(m[1]) : e.mtime.getTime() / 1000,
      content_type: cap?.headers["content-type"] ?? null,
      etag,
    });
  }
  const names = new Set(entries.map((e) => e.name));
  const orphan = database.prepare("INSERT INTO metadata_orphans (name, data) VALUES (?, ?)");
  for (const [name, data] of Object.entries(metadata)) if (!names.has(name)) orphan.run(name, JSON.stringify(data));
})();

// --- Routes
let mocksRaw = "";
await eachZipEntry(mocksZip, async (e) => {
  if (e.name.endsWith(".json")) mocksRaw = (await e.read()).toString("utf8");
});
fs.writeFileSync(path.join(config.dataDir, "legacy", "mocks.json"), mocksRaw);
const mocks = parseLossless(mocksRaw) as Record<string, { method: string; response: unknown }>;
const now = new Date().toISOString();
const insertRoute = database.prepare(
  `INSERT INTO routes (path, method, body, legacy, group_name, options, created_at, updated_at)
   VALUES (?, ?, ?, 1, NULL, NULL, ?, ?)`,
);
let routesChecked = 0;
database.transaction(() => {
  for (const [p, def] of Object.entries(mocks)) {
    if (!p.startsWith(MOCK_PREFIX)) warnings.push(`route hors /api/mock/ : ${p}`);
    insertRoute.run(p, def.method, pyDumpIndent(def.response, false), now, now);
    const cap = captured.get(p);
    if (cap?.body != null) {
      routesChecked++;
      const expected = Buffer.from(cap.body, "base64").toString("utf8");
      const body = jsonifyBody(parseLossless(pyDumpIndent(def.response, false)));
      if (body !== expected) warnings.push(`corps différent de la production : ${p}`);
    }
  }
})();

const orphans = (database.prepare("SELECT count(*) AS n FROM metadata_orphans").get() as { n: number }).n;
const noName = entries.filter((e) => typeof metadata[e.name]?.original_name !== "string").length;
console.log(`Fichiers : ${entries.length} repris (${exactDates} dates exactes depuis la capture, ${noName} sans nom d'origine)`);
console.log(`Métadonnées sans fichier gardées : ${orphans}`);
console.log(`Routes : ${Object.keys(mocks).length} reprises, ${routesChecked} vérifiées contre la production`);
for (const w of warnings) console.warn(`  ! ${w}`);
console.log(warnings.length ? `${warnings.length} avertissement(s)` : "Aucune différence.");
