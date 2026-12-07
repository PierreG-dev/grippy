import Database from "better-sqlite3";
import fs from "node:fs";
import { paths } from "./config";

// Chaque migration s'ajoute à la fin ; elles ne sont jamais modifiées une fois publiées.
const MIGRATIONS = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE folders (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE files (
    name TEXT PRIMARY KEY,            -- nom stocké, c'est aussi l'URL /files/<name>
    original_name TEXT,               -- NULL : ancien fichier sans métadonnée
    size INTEGER NOT NULL,
    uploaded_at REAL NOT NULL,        -- horodatage Unix (secondes et fractions)
    folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
    origin TEXT,                      -- 'ui', 'learn' (API) ou NULL (ancien fichier)
    content_type TEXT,                -- relevé en production ; NULL : déduit de l'extension
    etag TEXT                         -- relevé en production ; NULL : calculé
  );
  CREATE INDEX files_uploaded ON files(uploaded_at);
  CREATE INDEX files_folder ON files(folder_id);

  -- Entrées de l'ancien metadata.json sans fichier (fichiers supprimés) : gardées telles quelles.
  CREATE TABLE metadata_orphans (name TEXT PRIMARY KEY, data TEXT NOT NULL);

  CREATE TABLE routes (
    path TEXT PRIMARY KEY,            -- chemin complet, ex. /api/mock/crisis-os/ashmere
    method TEXT NOT NULL,
    body TEXT NOT NULL,               -- JSON tel que saisi
    legacy INTEGER NOT NULL DEFAULT 0,-- 1 : format de réponse de l'ancienne version
    group_name TEXT,
    options TEXT,                     -- JSON facultatif ; NULL : route statique
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
];

function open(file: string) {
  fs.mkdirSync(paths.uploads(), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  const version = db.pragma("user_version", { simple: true }) as number;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return db;
}

const globalForDb = globalThis as unknown as { grippyDb?: { file: string; db: Database.Database } };

/** Connexion unique, ouverte au premier appel (et rouverte si GRIPPY_DATA_DIR change, pour les tests). */
export function db(): Database.Database {
  const file = paths.db();
  if (globalForDb.grippyDb?.file !== file) {
    globalForDb.grippyDb?.db.close();
    globalForDb.grippyDb = { file, db: open(file) };
  }
  return globalForDb.grippyDb.db;
}

export function closeDb() {
  globalForDb.grippyDb?.db.close();
  globalForDb.grippyDb = undefined;
}

export function getMeta<T>(key: string, fallback: T): T {
  const row = db().prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function setMeta(key: string, value: unknown) {
  db().prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}
