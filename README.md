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
| `src/app/files/[name]` | Fichiers publics (en-têtes de Werkzeug, ETag et dates d'origine ; cache d'un an, requêtes Range) |
| `src/app/api/*`, `src/app/admin/*` | Anciennes adresses (jeton ou session), à l'identique |
| `src/app/(admin)` | Nouvelle interface : Fichiers, Routes, Sauvegarde |
| `src/lib/pyjson.ts`, `src/lib/werkzeug.ts` | Reproduction de `jsonify`, `secure_filename`, types MIME de Flask |
| `nonreg/` | Test de non-régression : capture et rejeu |
| `scripts/import-legacy.mts` | Reprise des exports de production (sans les modifier) |

## API

Trois niveaux d'accès :

- **public** : aucun contrôle ;
- **jeton** : en-tête `Authorization: Bearer <API_TOKEN>`, sinon `401 {"error": "Unauthorized"}` ;
- **session** : cookie obtenu par `/login` (identifiants `ADMIN_USER` / `ADMIN_PASS`). Les pages sans session
  redirigent vers `/login` (302) ; les points d'entrée JSON répondent `401 {"error": "Session expirée"}`.

Les liens renvoyés utilisent `PUBLIC_URL`, ou l'hôte de la requête s'il n'est pas défini.

### Fichiers

| Méthode et chemin | Accès | Rôle |
|---|---|---|
| `GET`, `HEAD /files/<nom>` | public | Télécharge un fichier (`Content-Disposition: attachment`, CORS `*`, `ETag`, `Last-Modified`, 304 sur `If-None-Match` / `If-Modified-Since`). Cache : `public, max-age=31536000, immutable` (nom aléatoire, contenu fixe ; un fichier supprimé peut rester servi par les caches). Plage unique `Range: bytes=…` → 206 (`If-Range` respecté), 416 hors du fichier. 404 au format Flask si absent. |
| `POST /api/upload` | jeton | Envoi d'un fichier (multipart, champ `file`). Champ ou paramètre `dossier` facultatif (voir plus bas). |
| `GET /api/files` | jeton | Liste : `[{"name", "size", "url"}]`, du plus ancien au plus récent. |
| `DELETE /api/delete/<nom>` | jeton | Supprime : `{"message": "File deleted"}`, sinon 404 `{"error": "File not found"}`. |
| `GET /api/backup` | jeton | Ancien « Télécharger tout » : `backup.zip` avec les fichiers (noms stockés) et `metadata.json`. |
| `POST /admin/api/files` | session | Envoi depuis l'interface : plusieurs fichiers (champ `files`), champ `dossier` facultatif (**identifiant** numérique). Réponse `{"files": [{"name", "originalName", "url"}]}`. |
| `GET /admin/api/files/zip?n=<nom>&n=…` | session | Zip d'une sélection, fichiers sous leur nom d'origine (doublons numérotés). |

Envoi (contrat de learn) :

```bash
curl -H "Authorization: Bearer $API_TOKEN" -F "file=@logo.png" -F "dossier=Promo 2026" \
  https://grippy.learn.pierre-godino.com/api/upload
# {"filename": "<id>.png", "id": "<id sur 32 caractères>", "message": "File uploaded successfully", "url": "https://…/files/<id>.png"}
```

Erreurs : `400 {"error": "No file part"}` (pas de champ `file` ou corps invalide), `400 {"error": "No selected file"}`
(nom vide), `413 {"error": "File too large"}` (au-delà de `MAX_UPLOAD_MB`, 1024 Mo par défaut).

Le fichier est stocké sous un nom aléatoire (`<id>.<extension>`). Le nom d'origine est gardé pour l'affichage.

### Dossiers

Les dossiers servent seulement à ranger les fichiers dans l'interface : l'adresse `/files/<nom>` ne change pas.

- **Par l'API** : `dossier=<nom>` sur `POST /api/upload` (champ du formulaire ou `?dossier=` dans l'URL) range le
  fichier dans ce dossier, créé s'il n'existe pas. Sans `dossier` ou avec une valeur vide : pas de dossier.
- **Dans l'interface** (page Fichiers) : créer, renommer et supprimer un dossier, déplacer des fichiers
  (sélection multiple), filtrer par dossier. Noms : 80 caractères au plus, uniques sans tenir compte de la casse.
  Supprimer un dossier ne supprime pas ses fichiers.

Il n'y a pas d'API pour lister, renommer ou supprimer les dossiers, ni pour déplacer des fichiers.

### Routes mock

| Méthode et chemin | Accès | Rôle |
|---|---|---|
| `GET`, `POST`, `HEAD /api/mock/<chemin>` | public | Répond le JSON de la route (CORS `*`, `OPTIONS` accepté). |
| `POST /api/admin/mock` | jeton | Crée ou remplace une route : `{"path": "/api/mock/…", "method": "GET", "response": {…}}`. |
| `DELETE /api/admin/mock/<chemin>` | jeton | Supprime `/api/mock/<chemin>` : `{"message": "Mock deleted"}`, sinon 404. |
| `POST /admin/mock`, `DELETE /admin/mock/<chemin>` | session | Mêmes actions, depuis l'ancienne interface. |
| `GET /admin/mocks.json` | session | Toutes les routes au format de l'ancienne version : `{"/api/mock/…": {"method", "response"}}`. |
| `GET /admin/mocks/download` | session | Le même JSON en téléchargement (`grippy-mocks-<date>.json`). |

```bash
curl -H "Authorization: Bearer $API_TOKEN" -H "Content-Type: application/json" \
  -d '{"path": "/api/mock/demo/users", "method": "GET", "response": [{"id": 1, "nom": "Ada"}]}' \
  https://grippy.learn.pierre-godino.com/api/admin/mock
# {"message": "Mock added", "path": "/api/mock/demo/users"}
```

`POST /api/admin/mock` exige `Content-Type: application/json` (sinon 415). `path` et `response` sont
obligatoires et non vides (sinon 400), `path` commence par `/api/mock/`, `method` vaut `GET` par défaut.

Réponse d'une route :

- méthode différente de celle de la route, ou chemin inconnu : `400 {"error": "NOT FOUND"}` (comme avant) ;
- les `//` du chemin sont fusionnés ; `HEAD` répond comme `GET`, sans corps.

Il existe deux sortes de routes :

- **Routes « ancien format »** : celles reprises de la version Flask, ou créées par `POST /api/admin/mock`.
  Le JSON est renvoyé comme le faisait `jsonify` (clés triées, `Content-Type: application/json`). Pas d'options.
- **Nouvelles routes** : créées dans l'interface (page Routes, méthode `GET` ou `POST`). Le JSON est renvoyé tel
  qu'il a été saisi (`application/json; charset=utf-8`). Elles peuvent avoir un groupe (rangement dans
  l'interface) et les options ci-dessous.

#### Option « Collection »

Expose un tableau du JSON (à la racine ou dans une clé, jusqu'à 3 niveaux) comme une petite API REST en lecture.
Chaque fonction s'active séparément dans l'interface.

| Requête | Effet |
|---|---|
| `/<route>/<id>` | Élément dont le champ identifiant (`id` par défaut, réglable) vaut `<id>`, sinon 404. |
| `?<champ>=<valeur>` | Filtre par égalité ; répété (`?role=a&role=b`), c'est un « ou ». Champs imbriqués : `?adresse.ville=Lyon`. |
| `?<champ>_gte=<v>`, `?<champ>_lte=<v>` | Bornes (comparaison numérique si les deux sont des nombres). |
| `?q=<texte>` | Recherche dans toutes les valeurs, sans casse ni accents. |
| `?_sort=<champ>&_order=asc\|desc` | Tri. |
| `?_page=<n>&_limit=<m>` | Pagination (`_limit` par défaut : taille de page de la route, 1000 au plus). |

Les paramètres sur des champs inconnus sont ignorés. La réponse porte l'en-tête `X-Total-Count` (nombre
d'éléments après filtres, avant pagination). Sans paramètre utile, le JSON saisi est renvoyé à l'identique.

#### Option « Comportement »

| Réglage | Effet |
|---|---|
| Délai | Attente avant la réponse (10 s au plus). |
| Code forcé | Code HTTP renvoyé ; à partir de 400, corps `{"error": "<libellé>", "status": <code>}`. |
| Taux d'échec | Pourcentage de réponses `500` aléatoires. |
| Réglages dans l'URL | Si activé : `?_delay=<ms>`, `?_status=<code>`, `?_fail=<pourcentage>` remplacent les réglages pour une requête. |

### Sauvegarde

| Méthode et chemin | Accès | Rôle |
|---|---|---|
| `GET /admin/api/backup/export?files=1&routes=1` | session | Archive `grippy-sauvegarde-<date>.zip` (mettre `0` pour exclure fichiers ou routes). |
| `POST /admin/api/backup/import` | session | Étape 1 : envoi (multipart, champ `archive`) et aperçu, sans rien modifier. Renvoie un `id`. |
| `DELETE /admin/api/backup/import?id=<id>` | session | Abandonne un import. |
| `POST /admin/api/backup/import/apply` | session | Étape 2 : `{"id", "mode": "merge" \| "replace", "overwriteFiles": [], "overwriteRoutes": []}`. |
| `POST /admin/api/backup/server` | session | Fait une sauvegarde sur le serveur tout de suite. |
| `GET /admin/api/backup/server/<nom>` | session | Télécharge une sauvegarde du serveur. |

Formats acceptés à l'import :

- `grippy-sauvegarde-*.zip` : `manifest.json`, `files.json` (métadonnées, dossiers), `mocks.json` (routes et
  options), `files/` ;
- ancien `backup.zip` (`/api/backup`) : fichiers et noms d'origine, sans routes ;
- export des routes de l'ancienne version (`grippy-mocks-*.json` ou `mocks.json`, seul ou dans un `.zip`) :
  routes seulement, reprises en « ancien format ».

En mode `merge`, ce qui manque est ajouté ; un élément déjà présent mais différent n'est écrasé que s'il figure
dans `overwriteFiles` / `overwriteRoutes`. En mode `replace`, tout est remplacé, après une sauvegarde de l'état
actuel sur le serveur (`…-avant-import.zip`).

### Connexion

| Méthode et chemin | Rôle |
|---|---|
| `GET /login` | Page de connexion. |
| `POST /login` | Formulaire `username`, `password`, `remember` (facultatif, session longue). Essais limités en cas d'échecs répétés. |
| `GET /logout` | Déconnexion. |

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
