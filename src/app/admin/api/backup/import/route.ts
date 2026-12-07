import { discardImport, previewImport, saveImportUpload } from "@/lib/backup";
import { json, jsonError, sessionUser } from "@/lib/http";
import { discard, receiveMultipart } from "@/lib/upload";

// Étape 1 : réception de l'archive et aperçu (rien n'est modifié).
export async function POST(request: Request) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const { files } = await receiveMultipart(request).catch(() => ({ files: [] }));
  const archive = files.find((f) => f.field === "archive");
  discard(files.filter((f) => f !== archive));
  if (!archive) return jsonError("Aucune archive reçue");
  const id = await saveImportUpload(archive.tmpPath);
  try {
    return json(await previewImport(id));
  } catch (err) {
    discardImport(id);
    return jsonError(err instanceof Error ? err.message : "Archive illisible");
  }
}

export async function DELETE(request: Request) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const id = new URL(request.url).searchParams.get("id");
  if (id && /^[0-9a-f-]{36}$/.test(id)) discardImport(id);
  return json({ ok: true });
}
