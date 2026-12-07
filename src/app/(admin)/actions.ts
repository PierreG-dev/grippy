"use server";

// Actions de l'interface d'administration. Chacune vérifie la session.
import { revalidatePath } from "next/cache";
import { sessionUser } from "@/lib/http";
import { createFolder, deleteFile, deleteFolder, listFolders, moveFiles, renameFolder } from "@/lib/files";
import { deleteRoute, getRoute, upsertRoute } from "@/lib/routes";
import { validateRouteInput, type RouteForm } from "@/lib/route-validation";
import { setBackupSettings, type BackupSettings } from "@/lib/backup";

export type ActionResult = { ok: true } | { ok: false; error: string };

async function guard() {
  if (!(await sessionUser())) throw new Error("Session expirée : reconnectez-vous.");
}

const done = (path: string): ActionResult => {
  revalidatePath(path);
  return { ok: true };
};

// --- Fichiers

export async function deleteFilesAction(names: string[]): Promise<ActionResult> {
  await guard();
  for (const n of names) deleteFile(n);
  return done("/");
}

export async function moveFilesAction(names: string[], folderId: number | null): Promise<ActionResult> {
  await guard();
  moveFiles(names, folderId);
  return done("/");
}

const cleanFolderName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 80);

export async function createFolderAction(name: string): Promise<ActionResult & { id?: number }> {
  await guard();
  const clean = cleanFolderName(name);
  if (!clean) return { ok: false, error: "Nom de dossier vide." };
  if (listFolders().some((f) => f.name.toLowerCase() === clean.toLowerCase())) return { ok: false, error: "Ce dossier existe déjà." };
  const id = createFolder(clean);
  revalidatePath("/");
  return { ok: true, id };
}

export async function renameFolderAction(id: number, name: string): Promise<ActionResult> {
  await guard();
  const clean = cleanFolderName(name);
  if (!clean) return { ok: false, error: "Nom de dossier vide." };
  if (listFolders().some((f) => f.id !== id && f.name.toLowerCase() === clean.toLowerCase())) return { ok: false, error: "Ce dossier existe déjà." };
  renameFolder(id, clean);
  return done("/");
}

export async function deleteFolderAction(id: number): Promise<ActionResult> {
  await guard();
  deleteFolder(id);
  return done("/");
}

// --- Routes

export async function saveRouteAction(form: RouteForm, previousPath: string | null): Promise<ActionResult & { path?: string }> {
  await guard();
  const previous = previousPath ? getRoute(previousPath) : undefined;
  if (previousPath && !previous) return { ok: false, error: "La route modifiée n'existe plus." };
  const result = validateRouteInput(form, previous ?? null);
  if (!result.ok) return result;
  if (result.input.path !== previousPath && getRoute(result.input.path)) {
    return { ok: false, error: "Une route existe déjà à ce chemin." };
  }
  upsertRoute(result.input, previousPath ?? undefined);
  revalidatePath("/mocks");
  return { ok: true, path: result.input.path };
}

export async function deleteRouteAction(path: string): Promise<ActionResult> {
  await guard();
  deleteRoute(path);
  return done("/mocks");
}

export async function setRoutesGroupAction(paths: string[], group: string | null): Promise<ActionResult> {
  await guard();
  for (const p of paths) {
    const r = getRoute(p);
    if (r) upsertRoute({ path: r.path, method: r.method, body: r.body, legacy: r.legacy, group: group?.trim() || null, options: r.options });
  }
  return done("/mocks");
}

// --- Sauvegarde

export async function saveBackupSettingsAction(settings: BackupSettings): Promise<ActionResult> {
  await guard();
  setBackupSettings(settings);
  return done("/sauvegarde");
}
