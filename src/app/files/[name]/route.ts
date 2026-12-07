import fs from "node:fs";
import { Readable } from "node:stream";
import { contentTypeOf, etagOf, filePath, getFile } from "@/lib/files";
import { flask404, rawResponse } from "@/lib/http";
import { httpDate } from "@/lib/werkzeug";

const BASE_HEADERS = {
  "Content-Disposition": "attachment",
  "Cache-Control": "no-cache",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "Content-Disposition",
};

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

  const body = head ? null : (Readable.toWeb(fs.createReadStream(filePath(file.name))) as ReadableStream);
  return rawResponse(body, { headers, length: stat.size, head });
}

export const GET = handle;
export const HEAD = handle;
