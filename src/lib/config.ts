import path from "node:path";

/** Configuration lue dans l'environnement (.env en local, variables du service sur le VPS). */
export const config = {
  dataDir: path.resolve(/*turbopackIgnore: true*/ process.env.GRIPPY_DATA_DIR ?? "data"),
  /** Origine publique, utilisée dans les liens renvoyés (ex. https://grippy.learn.pierre-godino.com). */
  publicUrl: process.env.PUBLIC_URL?.replace(/\/$/, "") ?? null,
  apiToken: process.env.API_TOKEN ?? "",
  adminUser: process.env.ADMIN_USER ?? "",
  adminPass: process.env.ADMIN_PASS ?? "",
  secretKey: process.env.SECRET_KEY ?? "",
  /** Taille maximale d'un envoi, en octets. */
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB ?? 1024) * 1024 * 1024,
};

export const paths = {
  uploads: () => path.join(config.dataDir, "uploads"),
  db: () => path.join(config.dataDir, "grippy.db"),
  backups: () => path.join(config.dataDir, "backups"),
  tmp: () => path.join(config.dataDir, "tmp"),
};

/** Origine à utiliser dans les liens absolus : PUBLIC_URL, sinon l'hôte de la requête. */
export function originOf(request: Request): string {
  if (config.publicUrl) return config.publicUrl;
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}
