# Maquettes Grippy v2

Maquettes de référence de la nouvelle interface de Grippy (CDN + mock API).
Version interactive : https://claude.ai/artifact/JuHyzDHjWSbFEu35vThasw

Ce sont des **maquettes**, pas du code à reprendre. Chaque fichier `.dc.html` est un gabarit HTML :

- le balisage et les styles en ligne donnent la mise en page, les couleurs et les textes ;
- les données d'exemple et les états (sections ouvertes ou fermées, sélection) sont dans le
  bloc `<script type="text/x-dc">` en bas de fichier (`renderVals()`) ;
- `{{x}}`, `<sc-for>` et `<sc-if>` sont des boucles et conditions de gabarit ;
- `canvas.json` donne l'ordre des écrans.

| Fichier | Écran |
|---|---|
| `Main.dc.html` | Liste des routes mock |
| `Route.dc.html` | Création / modification d'une route (options dynamiques) |
| `Fichiers.dc.html` | Gestion des fichiers |
| `Sauvegarde.dc.html` | Export / import |
| `Connexion.dc.html` | Page de connexion |

Les données affichées (noms de routes, fichiers, dates) sont des exemples. Les routes
`heros-associes-api-heros` et `heros-associes-api-reservations` n'existent pas : ce sont des
démonstrations de routes dynamiques.

Dans `Route.dc.html`, les sections 4 (Écriture), 5 (Authentification) et 6 (Gabarits) sont
**hors première version** : voir le cahier des charges.
