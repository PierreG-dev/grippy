// Comportements de Werkzeug/Flask (production : Linux) reproduits à l'identique.

const WHITESPACE = /[\t\n\x0b\x0c\r\x1c-\x1f ]+/;

/** werkzeug.utils.secure_filename, sur un serveur Linux. */
export function secureFilename(filename: string): string {
  let name = filename.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  name = name.replaceAll("/", " ");
  name = name
    .split(WHITESPACE)
    .filter(Boolean)
    .join("_")
    .replace(/[^A-Za-z0-9_.-]/g, "");
  return name.replace(/^[._]+|[._]+$/g, "");
}

/** os.path.splitext : extension avec le point, ou "" ; les points de tête ne comptent pas. */
export function splitext(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  if (dot === -1 || /^\.*$/.test(name.slice(0, dot))) return [name, ""];
  return [name.slice(0, dot), name.slice(dot)];
}

/** Type affiché par l'ancienne interface : extension en minuscules, ou « inconnu ». */
export function fileType(name: string): string {
  return name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "inconnu";
}

// Types des nouveaux fichiers (les anciens gardent celui relevé en production).
// Les archives compressées sont servies telles quelles, sans Content-Encoding : contrairement à
// l'ancienne version, le navigateur ne décompresse plus un .gz au téléchargement.
const MIME: Record<string, string> = {
  zip: "application/zip",
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml; charset=utf-8",
  ico: "image/vnd.microsoft.icon",
  bmp: "image/bmp",
  avif: "image/avif",
  mp3: "audio/mpeg",
  wav: "audio/x-wav",
  ogg: "audio/ogg",
  flac: "audio/flac",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json",
  xml: "application/xml",
  tar: "application/x-tar",
  rar: "application/vnd.rar",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  gz: "application/gzip",
  tgz: "application/gzip",
  bz2: "application/x-bzip2",
  xz: "application/x-xz",
  "7z": "application/x-7z-compressed",
};

export function mimeType(name: string): string {
  return MIME[fileType(name)] ?? "application/octet-stream";
}

/** zlib.adler32 */
export function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** ETag de Werkzeug send_file : "<mtime>-<taille>-<adler32 du chemin>". */
export function werkzeugEtag(mtime: number, size: number, filePath: string): string {
  return `"${pyMtime(mtime)}-${size}-${adler32(new TextEncoder().encode(filePath))}"`;
}

/** str(float) de Python pour un horodatage (toujours avec une partie décimale). */
export function pyMtime(mtime: number): string {
  const s = String(mtime);
  return s.includes(".") || s.includes("e") ? s : s + ".0";
}

/** En-tête Last-Modified (seconde entière, UTC). */
export function httpDate(mtime: number): string {
  return new Date(Math.floor(mtime) * 1000).toUTCString();
}

export const FLASK_404 =
  '<!doctype html>\n<html lang=en>\n<title>404 Not Found</title>\n<h1>Not Found</h1>\n<p>The requested URL was not found on the server. If you entered the URL manually please check your spelling and try again.</p>\n';

export const flaskRedirectBody = (location: string) =>
  `<!doctype html>\n<html lang=en>\n<title>Redirecting...</title>\n<h1>Redirecting...</h1>\n<p>You should be redirected automatically to the target URL: <a href="${location}">${location}</a>. If not, click the link.\n`;
