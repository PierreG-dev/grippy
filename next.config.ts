import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // La compression est laissée au proxy (nginx) : les .gz sont déjà servis en Content-Encoding: gzip.
  compress: false,
  // L'ancienne version répond 400 à /api/mock/<route>/ : pas de redirection automatique du slash final.
  skipTrailingSlashRedirect: true,
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
