import type { Metadata } from "next";
import { db } from "@/lib/db";
import { CATEGORIES, listFiles, listFolders, type SortKey } from "@/lib/files";
import { FilesView, type FileItem } from "./FilesView";

export const metadata: Metadata = { title: "Fichiers" };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function FilesPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  // Les paramètres de l'ancienne page (?sort=name|size|type|date&order=asc|desc) restent valides.
  const sortParam = str(sp.sort);
  const sort: SortKey = sortParam === "name" || sortParam === "size" || sortParam === "type" ? sortParam : "date";
  const order = str(sp.order) === "asc" ? "asc" : "desc";
  const dossier = str(sp.dossier);
  const folder = dossier === "sans" ? "none" : dossier && /^\d+$/.test(dossier) ? Number(dossier) : null;
  const category = str(sp.type);
  const origin = str(sp.origine);
  const q = str(sp.q)?.trim() || undefined;

  const result = listFiles({
    q,
    category: category && (CATEGORIES[category] || category === "autres") ? category : undefined,
    origin,
    folder,
    sort,
    order,
    page: Number(str(sp.page)) || 1,
  });
  const folders = listFolders();
  const counts = db().prepare("SELECT count(*) AS all_, sum(folder_id IS NULL) AS none FROM files").get() as { all_: number; none: number | null };

  const files: FileItem[] = result.files.map((f) => ({
    name: f.name,
    label: f.original_name || f.name,
    hasOriginal: !!f.original_name,
    type: f.type,
    size: f.size,
    uploadedAt: f.uploaded_at,
    folder: f.folder_name,
    origin: f.origin,
  }));

  return (
    <FilesView
      files={files}
      folders={folders.map((f) => ({ id: f.id, name: f.name, count: f.count }))}
      counts={{ all: counts.all_, none: counts.none ?? 0 }}
      total={result.total}
      page={result.page}
      pages={result.pages}
      perPage={result.perPage}
      query={{ q: q ?? "", type: category ?? "", origine: origin ?? "", dossier: dossier ?? "", sort, order }}
      categories={Object.entries(CATEGORIES).map(([value, c]) => ({ value, label: c.label }))}
    />
  );
}
