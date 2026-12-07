import { originOf } from "@/lib/config";
import { db } from "@/lib/db";
import { json, jsonError, sessionUser } from "@/lib/http";
import { discard, receiveMultipart, storeReceived, UploadError } from "@/lib/upload";

// Envoi depuis l'interface : plusieurs fichiers (champ « files »), dossier facultatif (identifiant).
export async function POST(request: Request) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);

  let received;
  try {
    received = await receiveMultipart(request);
  } catch (err) {
    return jsonError(err instanceof UploadError && err.code === "too_large" ? "Fichier trop volumineux" : "Envoi invalide");
  }
  const files = received.files.filter((f) => f.field === "files" && f.filename !== "");
  discard(received.files.filter((f) => !files.includes(f)));
  if (!files.length) return jsonError("Aucun fichier reçu");

  const folderId = Number(received.fields.dossier) || null;
  if (folderId && !db().prepare("SELECT 1 FROM folders WHERE id = ?").get(folderId)) {
    discard(files);
    return jsonError("Dossier inconnu");
  }

  const origin = originOf(request);
  const stored = files.map((f) => storeReceived(f, { origin: "ui", folderId }));
  return json({ files: stored.map((f) => ({ name: f.name, originalName: f.original_name, url: `${origin}/files/${f.name}` })) });
}
