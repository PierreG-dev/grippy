import { filePath, getFile } from "@/lib/files";
import { jsonError, sessionUser } from "@/lib/http";
import { zipResponse, zipStream } from "@/lib/zip";

// Téléchargement d'une sélection : les fichiers sous leur nom d'origine (dédoublonné).
export async function GET(request: Request) {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const names = new URL(request.url).searchParams.getAll("n");
  const used = new Set<string>();
  const entries = [];
  for (const n of names) {
    const f = getFile(n);
    if (!f) continue;
    let label = f.original_name || f.name;
    if (used.has(label.toLowerCase())) {
      const dot = label.lastIndexOf(".");
      const [base, ext] = dot > 0 ? [label.slice(0, dot), label.slice(dot)] : [label, ""];
      let i = 2;
      while (used.has(`${base} (${i})${ext}`.toLowerCase())) i++;
      label = `${base} (${i})${ext}`;
    }
    used.add(label.toLowerCase());
    entries.push({ name: label, file: filePath(f.name), mtime: new Date(f.uploaded_at * 1000) });
  }
  if (!entries.length) return jsonError("Aucun fichier sélectionné");
  return zipResponse(zipStream(entries), `grippy-selection-${new Date().toISOString().slice(0, 10)}.zip`);
}
