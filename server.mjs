// Serveur de Grippy : Next.js, plus deux ajustements de compatibilité.
//
// Next.js retire Content-Length des réponses des gestionnaires de route. Or l'ancienne version
// l'envoyait (taille et progression des téléchargements). Les gestionnaires le transmettent donc
// sous un nom interne (x-grippy-content-length) que ce serveur rétablit juste avant l'envoi des
// en-têtes. x-grippy-raw retire aussi le Vary ajouté par Next.
// Les « // » des chemins sont aussi fusionnés, comme en production.
//
//   node server.mjs          production (après next build)
//   node server.mjs --dev    développement
import { createServer } from "node:http";
import next from "next";
import nextEnv from "@next/env";

const dev = process.argv.includes("--dev");
// .env lu avant tout, pour HOST et PORT.
nextEnv.loadEnvConfig(process.cwd(), dev);
const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? "127.0.0.1";

const PREFIX = "x-grippy-";

function restoreHeaders(res) {
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    if (res.hasHeader(`${PREFIX}raw`)) {
      res.removeHeader(`${PREFIX}raw`);
      res.removeHeader("vary");
    }
    for (const name of ["content-length", "content-encoding"]) {
      const value = res.getHeader(PREFIX + name);
      if (value !== undefined) {
        res.removeHeader(PREFIX + name);
        res.setHeader(name, value);
      }
    }
    return writeHead.apply(this, args);
  };
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();

createServer((req, res) => {
  restoreHeaders(res);
  // Comme en production, « // » dans le chemin vaut « / » (Next.js redirigerait en 308).
  const q = req.url.indexOf("?");
  const pathPart = q === -1 ? req.url : req.url.slice(0, q);
  if (pathPart.includes("//")) req.url = pathPart.replace(/\/{2,}/g, "/") + (q === -1 ? "" : req.url.slice(q));
  handle(req, res);
}).listen(port, hostname, () => {
  console.log(`> Grippy sur http://${hostname}:${port} (${dev ? "développement" : "production"})`);
});
