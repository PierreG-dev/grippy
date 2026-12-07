import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { paths } from "@/lib/config";
import { jsonError, rawResponse, sessionUser } from "@/lib/http";

export async function GET(_request: Request, ctx: RouteContext<"/admin/api/backup/server/[name]">) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const { name } = await ctx.params;
  if (!/^grippy-sauvegarde-[\w-]+\.zip$/.test(name)) return jsonError("Introuvable", 404);
  const file = path.join(paths.backups(), name);
  if (!fs.existsSync(file)) return jsonError("Introuvable", 404);
  return rawResponse(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, {
    length: fs.statSync(file).size,
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename=${name}` },
  });
}
