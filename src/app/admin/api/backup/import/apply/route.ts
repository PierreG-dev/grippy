import { revalidatePath } from "next/cache";
import { applyImport } from "@/lib/backup";
import { json, jsonError, sessionUser } from "@/lib/http";

// Étape 2 : application de l'import, après l'aperçu.
export async function POST(request: Request) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const body = (await request.json().catch(() => null)) as {
    id?: string;
    mode?: string;
    overwriteFiles?: string[];
    overwriteRoutes?: string[];
  } | null;
  if (!body?.id || !/^[0-9a-f-]{36}$/.test(body.id)) return jsonError("Import inconnu");
  if (body.mode !== "merge" && body.mode !== "replace") return jsonError("Mode inconnu");
  try {
    const result = await applyImport(body.id, {
      mode: body.mode,
      overwriteFiles: Array.isArray(body.overwriteFiles) ? body.overwriteFiles : [],
      overwriteRoutes: Array.isArray(body.overwriteRoutes) ? body.overwriteRoutes : [],
    });
    revalidatePath("/", "layout");
    return json(result);
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Import impossible", 500);
  }
}
