# Grippy v2

CDN de fichiers et fausse API (routes mock) pour les stagiaires. Next.js 16 (App Router, TypeScript),
SQLite, fichiers sur disque. Cahier des charges : [docs/CAHIER_DES_CHARGES.md](docs/CAHIER_DES_CHARGES.md).

La règle n° 1 est la compatibilité : liens `/files/…`, routes `/api/mock/…`, API de learn et anciennes
adresses d'administration répondent comme la version Flask (branche `legacy`).

Bizarreries de l'ancienne version volontairement abandonnées (listées dans `KNOWN_CHANGES`,
`nonreg/cases.mjs`) : `.gz` servis en `Content-Encoding: gzip`, `/files/metadata.json` public,
noms d'origine sans accents, page 200 sur un échec de connexion, lien `mocks.json` cassé.

## Démarrer en local

```bash
npm ci
cp .env.example .env            # remplir les valeurs
npm run import-legacy           # reprise depuis grippy-files-*.zip et grippy-mocks-*.zip (dossier data/)
npm run dev                     # http://localhost:3000
```

`npm test` lance les tests (format Flask comparé à Python, moteur des routes dynamiques).

## Structure

| Chemin | Rôle |
|---|---|
| `server.mjs` | Serveur : Next.js + rétablit `Content-Length` (retiré par Next) et fusionne les `//` |
| `src/proxy.ts` | Redirige vers `/login` sans session (pages d'administration) |
| `src/app/api/mock/[...path]` | Routes mock (format legacy exact, nouvelles routes, options dynamiques) |
| `src/app/files/[name]` | Fichiers publics (mêmes en-têtes que Werkzeug, ETag et dates d'origine) |
| `src/app/api/*`, `src/app/admin/*` | Anciennes adresses (jeton ou session), à l'identique |
| `src/app/(admin)` | Nouvelle interface : Fichiers, Routes, Sauvegarde |
| `src/lib/pyjson.ts`, `src/lib/werkzeug.ts` | Reproduction de `jsonify`, `secure_filename`, types MIME de Flask |
| `nonreg/` | Test de non-régression : capture et rejeu |
| `scripts/import-legacy.mts` | Reprise des exports de production (sans les modifier) |

## Test de non-régression

```bash
node nonreg/capture.mjs                       # capture la production (lent, s'arrête au premier 429)
node nonreg/capture.mjs --resume              # complète une capture interrompue
node nonreg/replay.mjs --base http://localhost:3000
```

La capture (`nonreg/captures/prod.json`, hors dépôt) contient code, en-têtes et corps de chaque
route, de chaque fichier et des cas d'erreur. Le rejeu compare strictement ; toute différence non
listée dans `KNOWN_CHANGES` (`nonreg/cases.mjs`) fait échouer la commande : **ne pas mettre en ligne**.

Cas authentifiés (contrat d'envoi de learn), à lancer par Pierre :

```bash
GRIPPY_API_TOKEN=… node nonreg/capture.mjs --resume --token --with-upload
```

## Déploiement sur le VPS

1. Node 22+, puis `npm ci && npm run build`.
2. `.env` : mêmes `API_TOKEN`, `ADMIN_USER`, `ADMIN_PASS` que l'ancienne version, `PUBLIC_URL`, `GRIPPY_DATA_DIR`.
3. Reprise : `npm run import-legacy -- --data /chemin/des/donnees` avec les derniers exports et la capture.
4. Service systemd : `ExecStart=/usr/bin/node server.mjs`, `WorkingDirectory=` le dépôt, `EnvironmentFile=` le `.env`.
5. nginx devant (TLS, `client_max_body_size 1g;`, `proxy_request_buffering off;`, en-têtes
   `X-Forwarded-Proto` et `X-Real-IP`). `gzip` possible pour le JSON des routes ; inutile sur `/files/` (archives déjà compressées).
6. Avant de basculer le DNS : rejeu de la capture contre le VPS, 0 différence bloquante.

Sauvegarde automatique : chaque semaine par défaut dans `data/backups/` (réglable dans l'interface).
