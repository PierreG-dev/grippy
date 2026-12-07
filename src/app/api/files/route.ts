import { originOf } from "@/lib/config";
import { listFiles } from "@/lib/files";
import { hasApiToken, legacyJson, unauthorized } from "@/lib/http";

// Liste des fichiers (format de l'ancienne version).
export function GET(request: Request) {
  if (!hasApiToken(request)) return unauthorized();
  const origin = originOf(request);
  const { files } = listFiles({ sort: "date", order: "asc", perPage: 0 });
  return legacyJson(files.map((f) => ({ name: f.name, size: f.size, url: `${origin}/files/${f.name}` })));
}
