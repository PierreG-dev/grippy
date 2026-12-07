import type { Metadata } from "next";
import { getBackupSettings, listServerBackups } from "@/lib/backup";
import { getMeta } from "@/lib/db";
import { totals } from "@/lib/files";
import { listRoutes } from "@/lib/routes";
import { BackupView } from "./BackupView";

export const metadata: Metadata = { title: "Sauvegarde" };

export default async function BackupPage() {
  const t = totals();
  return (
    <BackupView
      counts={{ files: t.count, bytes: t.size, routes: listRoutes().length }}
      settings={getBackupSettings()}
      lastAuto={getMeta<number>("backup_last_auto", 0) || null}
      backups={listServerBackups()}
    />
  );
}
