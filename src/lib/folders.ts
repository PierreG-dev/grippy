import { db } from "./db";
import { createFolder } from "./files";

/** Identifiant du dossier nommé, créé s'il n'existe pas. Nom vide : sans dossier. */
export function folderIdByName(name: string | null | undefined): number | null {
  const clean = name?.trim();
  if (!clean) return null;
  const row = db().prepare("SELECT id FROM folders WHERE name = ?").get(clean) as { id: number } | undefined;
  return row?.id ?? createFolder(clean);
}
