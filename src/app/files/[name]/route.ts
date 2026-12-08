import fs from "node:fs";
import { Readable } from "node:stream";
import { contentTypeOf, etagOf, filePath, getFile } from "@/lib/files";
import { flask404, rawResponse } from "@/lib/http";
import { httpDate } from "@/lib/werkzeug";

// Nom aléatoire à l'envoi : une URL donne toujours le même contenu, mise en cache un an sans revalidation.
const BASE_HEADERS = {
  "Content-Disposition": "attachment",
  "Cache-Control": "public, max-age=31536000, immutable",
  "Accept-Ranges": "bytes",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "Content-Disposition, Content-Range, Accept-Ranges",
};

/** Plage unique `bytes=a-b`, `bytes=a-` ou `bytes=-n` ; null si absente ou multiple (réponse entière), "invalid" si hors du fichier. */
function parseRange(header: string | null, size: number): { start: number; end: number } | "invalid" | null {
  const m = header && /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number, end: number;
  if (!m[1]) {
    const n = Number(m[2]);
    if (n === 0) return "invalid";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (m[2] && Number(m[2]) < start) return null;
  }
  return start >= size ? "invalid" : { start, end };
}

async function handle(request: Request, ctx: RouteContext<"/files/[name]">) {
  const { name } = await ctx.params;
  const head = request.method === "HEAD";

  const file = getFile(name);
  if (!file) return flask404();
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath(file.name));
  } catch {
    return flask404();
  }

  const etag = etagOf(file);
  const headers = {
    ...BASE_HEADERS,
    "Content-Type": contentTypeOf(file),
    "Last-Modified": httpDate(file.uploaded_at),
    ETag: etag,
  };

  const inm = request.headers.get("if-none-match");
  const ims = request.headers.get("if-modified-since");
  if ((inm && inm.split(/\s*,\s*/).includes(etag)) || (!inm && ims && Date.parse(ims) >= Math.floor(file.uploaded_at) * 1000)) {
    return rawResponse(null, { status: 304, headers });
  }

  // If-Range : la plage ne vaut que si le fichier n'a pas changé, sinon réponse entière.
  const ifRange = request.headers.get("if-range");
  const rangeOk = !ifRange || ifRange === etag || Date.parse(ifRange) === Math.floor(file.uploaded_at) * 1000;
  const range = rangeOk ? parseRange(request.headers.get("range"), stat.size) : null;
  if (range === "invalid") {
    return rawResponse(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${stat.size}` }, length: 0 });
  }

  const stream = (opts?: { start: number; end: number }) =>
    head ? null : (Readable.toWeb(fs.createReadStream(filePath(file.name), opts)) as ReadableStream);
  if (range) {
    return rawResponse(stream(range), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${stat.size}` },
      length: range.end - range.start + 1,
      head,
    });
  }
  return rawResponse(stream(), { headers, length: stat.size, head });
}

export const GET = handle;
export const HEAD = handle;
