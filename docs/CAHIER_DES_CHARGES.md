# Grippy v2 : cahier des charges

Prompt à donner à Claude Code dans le dépôt (vide) de la future version de Grippy.
Rédigé le 07/12/2026 à partir de l'observation du site en production et de maquettes validées.

---

## Rôle et contexte

Tu développes la nouvelle version de **Grippy**, l'outil de Pierre, formateur en développement web
(titres DWWM et CDA). Grippy sert deux choses à ses stagiaires, qui suivent la formation à distance :

1. **Un CDN** : Pierre dépose des fichiers (archives de départ d'exercices, images, PDF…) et
   partage un lien public.
2. **Une fausse API statique** : Pierre crée des routes qui renvoient un JSON fixe. Les stagiaires
   s'en servent dans leurs exercices (fetch, Express, React…).

La version actuelle tourne en production sur `https://grippy.learn.pierre-godino.com/`. Elle
contient environ 650 fichiers et 35 routes, déjà cités dans des cours publiés. Le dépôt où tu
travailles part de zéro.

Les maquettes validées sont dans `docs/maquettes/` (lis d'abord `docs/maquettes/LISEZMOI.md`).

Ce document décrit **quoi** faire, pas **comment**. Tous les choix techniques (langage, cadriciel,
stockage, hébergement, tests) sont les tiens. **Avant d'écrire du code, propose-les à Pierre en
quelques lignes et attends son accord.**

## Règle n° 1 : compatibilité totale

La nouvelle version améliore l'interface et ouvre des possibilités, **sans rien casser**.

- Tout lien de fichier déjà partagé doit continuer de marcher.
- Toute route existante doit répondre **exactement** comme aujourd'hui, à l'octet près : corps,
  code, en-têtes utiles.
- Les données actuelles (fichiers, métadonnées, routes) doivent être reprises sans transformation
  destructive. Les originaux sont conservés.
- Tout ce qui est nouveau est **facultatif**. Un fichier sans dossier ou une route sans options,
  c'est exactement l'existant.
- Les URL et les points d'entrée actuels (publics et d'administration) restent en place, même si
  l'interface en propose de nouveaux.

En cas de doute entre une amélioration et la compatibilité, la compatibilité gagne : demande à Pierre.

## L'existant, à reproduire intégralement

Le dépôt est vide : cette section est la **seule description** de la version actuelle. Elle vient
de l'observation de la production (04/12 et 07/12/2026). Les points marqués **[à relever]** n'ont
pas pu être vus : complète-les avec Pierre avant de les coder (voir « Questions ouvertes »). Tout
ce qui est décrit ici doit exister dans la nouvelle version, avec le même comportement, même si
l'interface change.

### A. Partie publique (sans connexion)

**A1. Servir un fichier**
- `GET /files/<id>.<ext>`. `<id>` : 32 caractères hexadécimaux générés à l'envoi. `<ext>` :
  extension d'origine (zip, png, jpg, webp, gif, svg, pdf, mp3, gz, 7z… : pas de liste fermée
  connue).
- En-têtes : `Access-Control-Allow-Origin: *`, `Cache-Control: no-cache`,
  `Content-Disposition: attachment`, `Content-Type` selon le type (`application/zip` pour un zip).
- Le fichier n'est pas renommé au téléchargement (pas de nom d'origine dans
  `Content-Disposition`) **[à relever : à confirmer par la capture]**.

**A2. Répondre à une route mock**
- `/api/mock/<chemin>`. Le chemin est libre et peut contenir des `/` (exemple :
  `crisis-os/ashmere`).
- Une route est définie par : chemin, méthode (GET ou POST), réponse JSON.
- Route existante appelée avec sa méthode :
  - code 200 ;
  - `Content-Type: application/json` et `Access-Control-Allow-Origin: *` ;
  - la réponse est le JSON **re-sérialisé** : clés de tous les objets triées par ordre
    alphabétique, caractères non ASCII échappés (`é`), retour à la ligne final.
  - Les séparateurs et l'indentation exacts sont donnés par la capture.
- Les paramètres de requête sont ignorés : `?id=3` renvoie la réponse complète.
- URL inconnue, mauvaise méthode (POST sur une route GET) ou `/` final : **code 400**, corps
  `{"error":"NOT FOUND"}` et un retour à la ligne, avec CORS ouvert.
- `OPTIONS` sur une route : 200, corps vide, CORS ouvert.

**A3. Ressources statiques de l'interface**
- Icônes par type de fichier en `/static/icons/<type>.png` (`zip.png`, `pdf.png` et `file.png`
  existent ; `png.png` n'existe pas). Les icônes ne sont pas à reproduire à l'identique, mais une
  page externe pourrait les utiliser **[à relever]**.

### B. Connexion

- `GET /login` : page « Connexion Admin » avec les champs « Nom d'utilisateur » (`username`) et
  « Mot de passe » (`password`), et le bouton « Se connecter ». Le formulaire s'envoie en `POST`
  sur la même URL.
- Après connexion : arrivée sur `/` **[à relever : comportement exact, message d'erreur]**.
- `/logout` : déconnexion, puis redirection.
- Toute page ou URL d'administration (`/`, `/mocks`, `/admin/…`) redirige vers `/login` si l'on
  n'est pas connecté.
- Nombre de comptes, stockage des mots de passe, durée de session : **[à relever]**.

### C. Page « Dashboard » (`/`) : les fichiers

- **En-tête commun** (toutes les pages admin) : liens « Dashboard » (`/`) et « Mocks » (`/mocks`),
  lien « Déconnexion ».
- **Titre** : « Dashboard – Fichiers uploadés ».
- **Bouton « Uploader un fichier »** : ouvre une fenêtre d'envoi. Champs, envoi multiple ou
  non, limite de taille, adresse d'envoi : **[à relever]**. Chaque envoi crée un `<id>` et garde
  les métadonnées.
- **Bouton « Télécharger tout (.zip) »** : télécharge une archive de tous les fichiers. Adresse et
  contenu (noms d'origine ou noms stockés) : **[à relever]**.
- **Tableau de tous les fichiers**, sans pagination ni recherche (environ 650 lignes) :
  - **Icône** selon l'extension.
  - **Nom** : nom stocké (`<id>.<ext>`), avec en dessous, en italique, le nom d'origine.
  - **Taille** en Ko, une décimale, point décimal (« 94.4 Ko »). Format au-delà d'un Mo :
    **[à relever]**.
  - **Type** : l'extension.
  - **Uploadé** : date et heure (« 03/12/2026 22:34 »). L'horodatage complet est conservé
    (secondes et fractions).
  - **Actions** : « Copier lien » met dans le presse-papiers l'URL complète
    `https://<domaine>/files/<id>.<ext>`. « Supprimer » demande confirmation puis supprime le
    fichier.
- **Tri** : les en-têtes Nom, Taille, Type et Uploadé sont cliquables. Le tri passe par l'URL
  de la page. Par défaut, tri par date d'envoi décroissante (indiqué par 🔽). Noms exacts des
  paramètres : **[à relever]**.
- **Métadonnées gardées par fichier** : nom stocké, nom d'origine, taille, type, date d'envoi.
  Les noms d'origine peuvent se répéter : chaque envoi est un fichier distinct.

### D. Page « Mocks » (`/mocks`) : les routes

- **Titre** : « Gestion des routes Mock API ».
- **Bouton « + Nouvelle route »** : ouvre une fenêtre avec :
  - « Nom de la route (ex: produits) », qui sera le chemin sous `/api/mock/` ;
  - « Méthode » : GET ou POST ;
  - « Réponse JSON » : zone de texte, `{}` par défaut ;
  - boutons « Annuler » et « Ajouter ».

  L'ajout passe par `POST /admin/mock` (corps JSON). Validation du JSON, conflit de chemin,
  caractères autorisés : **[à relever]**.
- **Lien « Télécharger mocks.json »** vers `/admin/mocks/download` : **actuellement cassé
  (404)**. Il est censé télécharger toutes les routes.
- **Tableau des routes**, chargé depuis `GET /admin/mocks.json`, trié par chemin :
  - **Méthode** ;
  - **URL** (`/api/mock/<chemin>`) ;
  - **Actions** :
    - « Tester » ouvre la route dans un nouvel onglet ;
    - « Copier » met l'URL complète dans le presse-papiers ;
    - « Supprimer » demande confirmation puis appelle `DELETE /admin/mock/<chemin encodé>`.
- **Il n'existe pas de modification d'une route** : il faut la supprimer et la recréer.

### E. Envoi de fichiers par learn (API)

- L'application learn de Pierre envoie des fichiers à Grippy par une route dédiée, avec un jeton
  d'administration, sans passer par la connexion.
- URL, méthode, nom du champ fichier, transmission du jeton, forme de la réponse (le lien renvoyé ?),
  codes d'erreur : **[à relever : bloquant]**. Ce contrat doit rester identique, car learn ne sera
  pas modifié.

### F. Données actuelles

- Environ 650 fichiers (depuis mai 2025) et 35 routes (GET uniquement aujourd'hui, regroupées
  par préfixes : `crisis-os/…`, `heros-associes-…`, `dom-…`, `react-…`).
- Format de stockage des fichiers, des métadonnées et des routes : **[à relever]**. Pierre
  fournit un export complet de la production. La reprise le lit sans le modifier.

### G. Défauts connus de l'existant

À ne pas reproduire quand c'est sans impact sur la compatibilité :
- lien « Télécharger mocks.json » cassé ;
- pas de modification de route ;
- pas de pagination ni de recherche ;
- style chargé depuis un CDN de développement.

Le code 400 sur les URL inconnues et le format re-sérialisé des routes existantes sont, eux, **à
conserver**.

## Test de non-régression (à faire en premier)

Avant toute fonctionnalité, un outil qui garantit la compatibilité :

1. **Capture** depuis la production :
   - chaque route existante (GET, POST si elle est en POST, OPTIONS) ;
   - quelques cas d'erreur (route inconnue, mauvaise méthode, `/` final, paramètres de requête) ;
   - tous les fichiers (en-têtes, plus empreinte du contenu).

   Sont enregistrés le code, les en-têtes utiles et le corps exact.
2. **Rejeu** de la même capture contre la nouvelle version, avec comparaison stricte.
3. La moindre différence est signalée et **bloque la mise en ligne**.

Pierre lance la capture lui-même si un accès est nécessaire. Tu ne saisis jamais de mot de passe.

## Fonctionnalités de la première version

### 1. Fichiers (maquette `Fichiers.dc.html`)

- Liste paginée (50 par page), avec recherche par nom d'origine, filtre par type et tri (date,
  nom, taille).
- **Dossiers facultatifs** :
  - un dossier n'est qu'un classement, il ne change jamais l'URL du fichier ;
  - les fichiers sans dossier sont dans « Sans dossier » ;
  - on peut créer, renommer et supprimer un dossier (le supprimer ne supprime pas ses fichiers).
- Deux usages, sans réglage :
  - **rapide** : glisser-déposer un ou plusieurs fichiers, copier le lien ;
  - **rangé** : choisir un dossier à l'envoi, ou classer plus tard par sélection multiple
    (« Classer dans… »).
- Par fichier : copier le lien, supprimer (avec confirmation).
- Sélection multiple : télécharger la sélection en archive, classer, supprimer (avec confirmation).
- **Origine** : pour les nouveaux fichiers, enregistrer s'ils viennent de l'interface ou de learn.
  Les fichiers existants affichent « — ».
- La route d'envoi de learn accepte un paramètre `dossier` **facultatif**. Sans lui, elle se
  comporte exactement comme avant.

### 2. Routes (maquettes `Main.dc.html` et `Route.dc.html`)

- Liste groupée par **groupe facultatif**. Sans groupe, la route va dans « Sans groupe ». Le
  préfixe du nom peut suggérer un groupe, sans l'imposer.
- Recherche, filtre par groupe, filtre statiques / dynamiques. Un gros groupe peut être replié.
- Actions par route :
  - tester (ouvre la réponse) ;
  - copier l'URL ;
  - **modifier** (n'existe pas aujourd'hui) ;
  - **dupliquer** ;
  - supprimer (avec confirmation).
- Par groupe : copier toutes les URL du groupe.
- Création et modification :
  - chemin, groupe, méthode (GET ou POST en première version), réponse JSON ;
  - le JSON est validé avant l'enregistrement ;
  - « Partir du JSON de… » copie le contenu d'une route existante sans la modifier.
- **Routes existantes** : on peut modifier leur contenu, mais leur format de réponse reste
  l'ancien (clés triées, échappement, 400). Elles n'ont pas d'options dynamiques. Pour rendre une
  route dynamique, on la duplique sous un nouveau nom. L'interface l'explique (bandeau de la
  maquette).
- **Nouvelles routes** : la réponse est renvoyée telle que saisie (ordre des clés et accents
  conservés). Une URL d'une route dynamique qui ne correspond à rien (exemple : `/999`) renvoie
  une vraie 404. Ça ne s'applique qu'à l'intérieur des nouvelles routes, jamais aux URL inconnues
  en général.
- Panneau d'aperçu :
  - la liste des URL utilisables selon les options actives, à copier ;
  - un bouton « Copier la fiche » au format Markdown, pour les cours ;
  - un testeur (URL, puis code, durée, type et corps de la réponse).

### 3. Options dynamiques (nouvelles routes uniquement)

Chaque groupe d'options s'active par un interrupteur. Désactivé, la route est statique.

**Collection** : exposer un tableau du JSON comme une ressource.
- Tableau à exposer : choisi parmi les tableaux détectés dans le JSON, ou la racine si le JSON est
  un tableau.
- Champ identifiant : choisi parmi les champs du premier élément.
- Options cochables :
  - accès par identifiant `/<chemin>/<id>`, avec 404 si l'élément est absent ;
  - filtres par champ : égalité `?champ=valeur`, comparaisons `?champ_gte=` et `?champ_lte=` ;
  - recherche texte `?q=` ;
  - tri `?_sort=champ&_order=asc|desc` ;
  - pagination `?_page=&_limit=`, avec une taille par défaut et le nombre total renvoyé dans
    l'en-tête `X-Total-Count`.
- Les paramètres inconnus sont ignorés.

**Comportement** :
- délai par défaut en millisecondes ;
- code de retour forcé (normal, 401, 403, 500…) ;
- taux d'échec aléatoire en pourcentage ;
- interrupteur « Autoriser `_delay`, `_status` et `_fail` dans l'URL ». Coupé, la route répond
  toujours pareil (exercices notés).
- Des bornes raisonnables évitent les abus (délai maximum de quelques secondes, par exemple).

Le format de stockage d'une route a un emplacement d'options **facultatif**. Une route sans
options est une route statique. Le format doit pouvoir accueillir plus tard les options de la
section « Plus tard » sans migration cassante.

### 4. Sauvegarde (maquette `Sauvegarde.dc.html`)

- **Export unique** : une seule archive datée qui contient :
  - les fichiers ;
  - leurs métadonnées (dont les dossiers) ;
  - les routes et leurs options ;
  - un manifeste (version, date, inventaire).

  On peut cocher ce qu'on inclut.
- **Import** :
  - mode « Fusionner » (ajoute ce qui manque, demande avant d'écraser) ou « Tout remplacer »
    (sauvegarde automatique de l'état actuel avant) ;
  - aperçu avant de valider (nouveaux éléments, conflits).
- **Sauvegarde automatique** périodique, réglable (par défaut chaque semaine, 4 conservées).
- Les anciens moyens d'export restent en place. Le lien « Télécharger mocks.json » actuel est
  cassé (404) : le réparer.

### 5. Connexion (maquette `Connexion.dc.html`)

- Même formulaire, mêmes champs, mêmes comptes, nouveau visuel.
- Bouton pour afficher le mot de passe, message d'erreur neutre (« Identifiants incorrects »),
  saisie automatique par le gestionnaire de mots de passe.
- « Rester connecté 30 jours » : facultatif, compatible (un envoi sans ce champ marche comme avant).
- Limiter les essais répétés de connexion, si ce n'est pas déjà le cas.

## Interface

- Suivre les maquettes : structure, textes, états. Les données affichées sont des exemples.
- Codes visuels de learn.pierre-godino.com, en allégé :
  - **fond** crème `#efece9`, cartes `#f8f6f4` ou blanches ;
  - **orange** `#e07a5f` en décor, `#b5492e` pour les boutons et les liens (contraste suffisant) ;
  - **brun** `#754f44` (barre du haut), `#5f3f36` ; **pêche** `#f9c784` et `#fce3c0` ;
  - **texte** `#373737` et `#5a5552` ;
  - **titres** en Silkscreen, texte en Lato, code en police à chasse fixe ;
  - **boutons** principaux avec une ombre basse plus foncée.
- Interface en français.
- Accessible : vrais boutons et liens, libellés sur les champs, `aria-label` sur les boutons-icônes,
  contraste suffisant, navigation au clavier.
- Utilisable sur un écran étroit (tableaux défilants, menus qui passent à la ligne).
- Aucune boîte de dialogue native du navigateur pour les confirmations. Utiliser une confirmation
  intégrée à la page.

## Plus tard (hors première version)

À ne pas développer maintenant, mais le format doit le permettre :

- **Écriture en bac à sable** : POST, PUT, PATCH et DELETE sur une copie de la route propre à
  chaque stagiaire (identifiée par un code). L'original ne change jamais. Durée de vie, taille
  maximale, réinitialisation, journal des requêtes.
- **Authentification simulée** : une route de connexion qui délivre un jeton. Les routes protégées
  renvoient 401 sans lui.
- **Gabarits** : variables remplacées à chaque appel (identifiant unique, date, paramètres de
  l'URL, corps reçu, nombre aléatoire).
- Une page publique, sans connexion, qui liste les routes d'un groupe pour les stagiaires.

Les sections 4, 5 et 6 de `Route.dc.html`, et l'exemple `heros-associes-api-reservations`, en
font partie.

## Interdits

- Rien en ligne, aucun déploiement, aucune modification de la production sans demande explicite
  de Pierre.
- Ne jamais saisir de mot de passe ou de jeton. Si un accès est nécessaire, s'arrêter et demander
  à Pierre. Les secrets ne sont jamais écrits dans le dépôt.
- Ne jamais modifier les données de production pendant le développement : travailler sur une
  copie.

## Critères d'acceptation

- [ ] Le test de non-régression passe à 100 % sur toutes les routes et tous les fichiers existants.
- [ ] Un envoi depuis learn, sans changer learn, fonctionne et renvoie la même réponse qu'avant.
- [ ] Les anciennes URL d'administration fonctionnent encore.
- [ ] Un fichier envoyé sans dossier apparaît dans « Sans dossier ». Le classer ne change pas son lien.
- [ ] Une route existante peut être modifiée et dupliquée. Sa réponse garde l'ancien format.
- [ ] Une nouvelle route avec Collection répond à `/<id>`, aux filtres, au tri et à la pagination,
      avec `X-Total-Count` et une 404 sur un id absent.
- [ ] Les paramètres `_delay`, `_status` et `_fail` marchent si autorisés, et sont ignorés sinon.
- [ ] Un export puis un import en mode « Tout remplacer » sur une instance vide redonne exactement
      le même état (vérifié par le test de non-régression).
- [ ] Les écrans correspondent aux maquettes et restent utilisables sur un téléphone.

## Ordre de travail suggéré

1. Lire `docs/maquettes/` et ce document.
2. Demander à Pierre :
   - l'export des données de production ;
   - le contrat de la route d'envoi de learn ;
   - la liste des autres clients éventuels des points d'entrée d'administration.
3. Proposer les choix techniques et attendre son accord.
4. Écrire la capture et le rejeu du test de non-régression.
5. Reproduire l'existant (contrats publics et d'administration, reprise des données) jusqu'à ce
   que le test passe.
6. Nouvelle interface : fichiers, routes, connexion.
7. Options dynamiques des nouvelles routes.
8. Sauvegarde : export, import, automatique.
9. Faire le point avec Pierre : ce qui est fait, ce qui reste, les questions.

## Questions ouvertes pour Pierre

Tous les points **[à relever]** de la section « L'existant ». Le plus simple : Pierre fournit
l'ancien code, s'il en a une copie, ou se connecte pour qu'on relève l'interface d'administration.
En plus :

- Contrat exact de la route d'envoi de learn (URL, champs, réponse, nom du jeton).
- D'autres outils que l'interface appellent-ils `/admin/…` ?
- Les stagiaires doivent-ils un jour voir la liste des routes (page publique) ?
