import { originOf } from "@/lib/config";
import { folderIdByName } from "@/lib/folders";
import { hasApiToken, legacyJson, unauthorized } from "@/lib/http";
import { discard, receiveMultipart, storeReceived, UploadError } from "@/lib/upload";

// Contrat utilisé par learn (inchangé) : POST multipart, champ « file », jeton Bearer.
// Nouveau et facultatif : champ ou paramètre « dossier ».
export async function POST(request: Request) {
  if (!hasApiToken(request)) return unauthorized();

  let received;
  try {
    received = await receiveMultipart(request);
  } catch (err) {
    if (err instanceof UploadError && err.code === "too_large") return legacyJson({ error: "File too large" }, 413);
    return legacyJson({ error: "No file part" }, 400);
  }

  const { files, fields } = received;
  const file = files.find((f) => f.field === "file");
  if (!file) {
    discard(files);
    return legacyJson({ error: "No file part" }, 400);
  }
  discard(files.filter((f) => f !== file));
  if (file.filename === "") {
    discard([file]);
    return legacyJson({ error: "No selected file" }, 400);
  }

  const folder = fields.dossier ?? new URL(request.url).searchParams.get("dossier");
  const row = storeReceived(file, { origin: "learn", folderId: folderIdByName(folder) });
  return legacyJson({
    message: "File uploaded successfully",
    url: `${originOf(request)}/files/${row.name}`,
    id: row.name.slice(0, 32),
    filename: row.name,
  });
}
