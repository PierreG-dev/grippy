import { filePath, legacyMetadataJson, listFiles, METADATA_NAME } from "@/lib/files";
import { hasApiToken, unauthorized } from "@/lib/http";
import { zipResponse, zipStream } from "@/lib/zip";

// Ancien « Télécharger tout » : les fichiers sous leur nom stocké, plus metadata.json.
export function GET(request: Request) {
  if (!hasApiToken(request)) return unauthorized();
  const { files } = listFiles({ sort: "date", order: "asc", perPage: 0 });
  const entries = [
    ...files.map((f) => ({ name: f.name, file: filePath(f.name), mtime: new Date(f.uploaded_at * 1000) })),
    { name: METADATA_NAME, data: legacyMetadataJson() },
  ];
  return zipResponse(zipStream(entries), "backup.zip");
}
