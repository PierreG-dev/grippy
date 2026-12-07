import { backupEntries, backupName } from "@/lib/backup";
import { jsonError, sessionUser } from "@/lib/http";
import { zipResponse, zipStream } from "@/lib/zip";

export async function GET(request: Request) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const q = new URL(request.url).searchParams;
  const includes = { files: q.get("files") !== "0", routes: q.get("routes") !== "0" };
  if (!includes.files && !includes.routes) return jsonError("Rien à exporter");
  return zipResponse(zipStream(backupEntries(includes)), backupName());
}
