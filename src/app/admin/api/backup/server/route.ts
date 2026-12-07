import { revalidatePath } from "next/cache";
import { getBackupSettings, pruneAutoBackups, writeServerBackup } from "@/lib/backup";
import { json, jsonError, sessionUser } from "@/lib/http";
import { setMeta } from "@/lib/db";

// Sauvegarde sur le serveur, tout de suite (comptée comme automatique).
export async function POST() {
  if (!(await sessionUser())) return jsonError("Session expirée", 401);
  const name = await writeServerBackup("auto");
  setMeta("backup_last_auto", Date.now());
  pruneAutoBackups(getBackupSettings().keep);
  revalidatePath("/sauvegarde");
  return json({ name });
}
