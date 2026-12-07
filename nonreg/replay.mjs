#!/usr/bin/env node
// Rejoue une capture contre un serveur et compare strictement.
// Code de sortie 1 à la moindre différence : bloque la mise en ligne.
//
//   node nonreg/replay.mjs --base http://localhost:3000 [--capture prod] [--only mock]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { runAll, neutralize } from "./http.mjs";
import { compareFor, KNOWN_CHANGES } from "./cases.mjs";

const { values: args } = parseArgs({
  options: {
    base: { type: "string", default: "http://localhost:3000" },
    capture: { type: "string", default: "prod" },
    only: { type: "string" },
    concurrency: { type: "string", default: "8" },
    verbose: { type: "boolean", short: "v", default: false },
  },
});

const capture = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "captures", `${args.capture}.json`), "utf8"));
const uncaptured = capture.cases.filter((c) => !c.result).length;
if (uncaptured) console.warn(`Attention : ${uncaptured} cas non capturés (capture incomplète), ignorés.`);
let cases = capture.cases
  .filter((c) => c.result && (!c.auth || process.env.GRIPPY_API_TOKEN))
  .map((c) => ({ ...c, compare: compareFor(c) }));
if (args.only) cases = cases.filter((c) => c.id.includes(args.only));

console.log(`Rejeu de ${cases.length} cas (capture ${args.capture} du ${capture.capturedAt}) sur ${args.base}`);
const results = await runAll(args.base, cases, { token: process.env.GRIPPY_API_TOKEN }, Number(args.concurrency));

const decode = (r, base) => (r.body == null ? null : neutralize(Buffer.from(r.body, "base64").toString("utf8"), base));

function compareUpload(expected, actual) {
  const shape = (o) => ({
    keys: Object.keys(o).join(","),
    message: o.message,
    url: o.url?.replace(/[0-9a-f]{32}/, "<ID>"),
    filename: o.filename?.replace(/[0-9a-f]{32}/, "<ID>"),
    idOk: /^[0-9a-f]{32}$/.test(o.id) && o.url?.endsWith(`/files/${o.filename}`) && o.filename?.startsWith(o.id),
  });
  return JSON.stringify(shape(expected)) === JSON.stringify(shape(actual));
}

const failures = [];
for (const [i, c] of cases.entries()) {
  const exp = c.result;
  const act = results[i];
  const diffs = [];
  if (act.error) diffs.push(`erreur réseau : ${act.error}`);
  else {
    if (exp.status !== act.status) diffs.push(`code ${exp.status} ≠ ${act.status}`);
    for (const h of c.compare.headers) {
      const e = exp.headers[h] && neutralize(exp.headers[h], capture.base);
      const a = act.headers[h] && neutralize(act.headers[h], args.base);
      if (e !== a) diffs.push(`en-tête ${h} : ${JSON.stringify(e)} ≠ ${JSON.stringify(a)}`);
    }
    if (c.compare.body === "sha256" && exp.sha256 !== act.sha256) diffs.push(`contenu différent (${exp.size} ≠ ${act.size} octets)`);
    if (c.compare.body === "exact") {
      const e = decode(exp, capture.base);
      const a = decode(act, args.base);
      if (e !== a) diffs.push(`corps :\n      attendu ${JSON.stringify(e?.slice(0, 300))}\n      obtenu  ${JSON.stringify(a?.slice(0, 300))}`);
    }
    if (c.compare.body === "upload") {
      const parse = (r, b) => JSON.parse(decode(r, b) ?? "{}");
      if (!compareUpload(parse(exp, capture.base), parse(act, args.base))) {
        diffs.push(`réponse d'envoi : ${decode(exp, capture.base)} ≠ ${decode(act, args.base)}`);
      }
    }
  }
  if (diffs.length) failures.push({ c, diffs });
  else if (args.verbose) console.log(`  ok  ${c.id}`);
}

const known = failures.filter((f) => KNOWN_CHANGES[f.c.id]);
const blocking = failures.filter((f) => !KNOWN_CHANGES[f.c.id]);
for (const { c, diffs } of known) console.log(`  ~   ${c.id} (changement voulu : ${KNOWN_CHANGES[c.id]})\n      ${diffs.join("\n      ")}`);
for (const { c, diffs } of blocking) console.log(`  ✗   ${c.id}\n      ${diffs.join("\n      ")}`);

console.log(`\n${cases.length - failures.length}/${cases.length} identiques, ${known.length} changement(s) voulu(s), ${blocking.length} différence(s) bloquante(s)`);
process.exit(blocking.length ? 1 : 0);
