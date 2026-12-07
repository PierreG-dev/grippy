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

## Déploiement sur Coolify

1. Application depuis le dépôt (build Nixpacks : `npm ci && npm run build`, démarrage `npm start`), port exposé `3000`.
2. Variables : mêmes `API_TOKEN`, `ADMIN_USER`, `ADMIN_PASS` que l'ancienne version, `SECRET_KEY`, `PUBLIC_URL`,
   `GRIPPY_DATA_DIR=/data`. Le serveur écoute sur `0.0.0.0` par défaut (`HOST`), ce qu'exige le proxy de Coolify.
3. Persistent Storage : un **Volume** (ex. `grippy-data`) monté sur `/data`. Il contient tout l'état : base SQLite,
   fichiers, sauvegardes. Sans lui, tout est perdu à chaque redéploiement.
4. Reprise : les exports et la capture ne sont pas dans le dépôt, donc pas dans le conteneur. Lancer
   `npm run import-legacy` en local, puis, application arrêtée, copier le contenu de `data/` dans le volume
   (`docker volume ls | grep grippy-data`, puis `/var/lib/docker/volumes/<volume>/_data/` sur le serveur).
5. Avant de basculer le DNS : rejeu de la capture contre le nouveau déploiement, 0 différence bloquante.

Sauvegarde automatique : chaque semaine par défaut dans `$GRIPPY_DATA_DIR/backups/` (réglable dans l'interface).
Elle reste dans le volume : la copier aussi ailleurs (sauvegarde du volume par Coolify ou copie régulière).
