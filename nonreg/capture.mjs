#!/usr/bin/env node
// Capture des réponses de référence (production par défaut).
//
//   node nonreg/capture.mjs                         # partie publique, sans jeton
//   node nonreg/capture.mjs --resume                # complète une capture interrompue
//   GRIPPY_API_TOKEN=… node nonreg/capture.mjs --token [--with-upload]
//
// --token       ajoute les cas authentifiés en lecture seule (le jeton est lu dans l'environnement,
//               jamais écrit dans la capture)
// --with-upload envoie un petit fichier texte puis le supprime (seule écriture en production)
// --resume      ne refait que les cas absents ou en échec de la capture existante
// --base URL    serveur à capturer (défaut : production)
// --out NOM     nom de la capture (défaut : prod)
//
// L'hébergeur actuel bloque une IP qui enchaîne trop de requêtes (429) : la capture va
// doucement et s'arrête au premier 429. Relancer avec --resume quelques minutes plus tard.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadInventory } from "./inventory.mjs";
import { buildCases, buildTokenCases } from "./cases.mjs";
import { runAll, run } from "./http.mjs";

const { values: args } = parseArgs({
  options: {
    base: { type: "string", default: "https://grippy.learn.pierre-godino.com" },
    out: { type: "string", default: "prod" },
    token: { type: "boolean", default: false },
    "with-upload": { type: "boolean", default: false },
    resume: { type: "boolean", default: false },
    concurrency: { type: "string", default: "2" },
    delay: { type: "string", default: "300" },
  },
});

const token = process.env.GRIPPY_API_TOKEN;
if (args.token && !token) {
  console.error("--token demande la variable d'environnement GRIPPY_API_TOKEN");
  process.exit(1);
}

const outDir = path.join(import.meta.dirname, "captures");
const outFile = path.join(outDir, `${args.out}.json`);

const inventory = await loadInventory();
const cases = buildCases(inventory);
if (args.token) cases.push(...buildTokenCases({ withUpload: args["with-upload"] }));

// Reprise : on garde les résultats déjà valides.
const previous = new Map();
if (args.resume && fs.existsSync(outFile)) {
  for (const c of JSON.parse(fs.readFileSync(outFile, "utf8")).cases) {
    if (c.result && !c.result.error && c.result.status !== 429) previous.set(c.id, c.result);
  }
}
const todo = cases.filter((c) => !previous.has(c.id));

console.log(`Capture de ${todo.length} cas sur ${args.base}${previous.size ? ` (${previous.size} déjà capturés)` : ""}`);
console.log(`  exports : ${path.basename(inventory.filesZip)}, ${path.basename(inventory.mocksZip)}`);

const results = await runAll(args.base, todo, { token, delayMs: Number(args.delay), stopOn429: true }, Number(args.concurrency), (done, total) => {
  if (done % 25 === 0 || done === total) process.stdout.write(`\r  ${done}/${total}`);
});
console.log();
todo.forEach((c, i) => results[i] && previous.set(c.id, results[i]));

// Nettoyage de l'envoi de test.
for (const c of todo) {
  const r = previous.get(c.id);
  if (!c.cleanup || !r?.body) continue;
  const { filename } = JSON.parse(Buffer.from(r.body, "base64").toString("utf8"));
  const del = await run(args.base, { method: "DELETE", path: `/api/delete/${filename}`, auth: true }, { token });
  console.log(`  fichier de test ${filename} supprimé : HTTP ${del.status}`);
}

const missing = cases.filter((c) => !previous.has(c.id)).length;
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  outFile,
  JSON.stringify(
    {
      base: args.base,
      capturedAt: new Date().toISOString(),
      complete: missing === 0,
      exports: { files: path.basename(inventory.filesZip), mocks: path.basename(inventory.mocksZip) },
      cases: cases.map((c) => ({ ...c, result: previous.get(c.id) ?? null })),
    },
    null,
    1,
  ),
);
console.log(`Écrit : ${path.relative(process.cwd(), outFile)}`);
if (missing) {
  console.warn(`  ${missing} cas manquants (blocage 429 de l'hébergeur ?) : relancer plus tard avec --resume`);
  process.exit(2);
}
