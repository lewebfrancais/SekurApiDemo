<p align="center">
  <img src="assets/lwf-logo.png" alt="Logo LWF" width="96">
</p>

# Démo de l'API externe Sekur

Interface locale pour découvrir l'API externe de Sekur : consulter les données de son agence, les modifier et comprendre les refus de l'API, sans jamais exposer sa clé dans le navigateur.

Documentation de l'API : <https://api.sekur.fr/doc/external> (spécification OpenAPI : <https://api.sekur.fr/doc/external.json>).

Compatible avec l'API externe 1.5.0 (contrat du 2026-12-18). Si l'API visée est dans une autre version, un bandeau en haut de l'écran le signale.

## Prérequis

- Node.js 22.12 ou plus (24 recommandé).
- Une agence Sekur dont l'accès à l'API est activé, et au moins une clé API.

## Installation

```bash
cp .env.example .env.local
npm install
```

## Configuration

Les clés se génèrent dans **Réglages agence > API**. Commencez par une clé de niveau **lecture** : elle suffit pour découvrir la démo sans rien modifier.

Renseignez `.env.local` (ignoré par git) :

| Variable               | Rôle                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `SEKUR_API_URL`        | URL de l'API, obligatoire (`https://api.sekur.fr`).                                                                        |
| `SEKUR_API_KEY_READ`   | Clé de niveau lecture, recommandée. Le proxy vérifie son niveau (`GET /me`) avant de relayer une écriture faite avec elle. |
| `SEKUR_API_KEY_WRITE`  | Clé de niveau lecture + écriture, pour les écritures.                                                                      |
| `SEKUR_API_KEY_DELETE` | Clé de niveau lecture + écriture + suppression, pour les `DELETE`.                                                         |
| `SEKUR_APP_URL`        | Application Sekur, pour le lien vers l'Historique (`https://platform.sekur.fr`).                                           |
| `DEMO_ALLOW_WRITES`    | `true` pour autoriser les écritures. Désactivé par défaut.                                                                 |
| `DEMO_ALLOW_STRESS`    | `true` pour autoriser les scénarios de rafale de lectures (429) et de corps trop gros (413).                               |

L'URL de l'API doit être en `https` (`http` n'est accepté que pour `localhost` et `127.0.0.1`). Chaque clé est facultative : sans clé pour un niveau, ce niveau est indisponible.

## Lancer la démo

```bash
npm run dev
```

Ouvrez <http://localhost:9000>. Redémarrez la commande après chaque modification de `.env.local`.

## Sécurité

- **La clé n'atteint jamais le navigateur.** Le serveur de dev Vite fait proxy de `/external` vers l'API, ajoute l'en-tête `X-API-Key` lu dans `.env.local` et règle le CORS. Le front indique seulement un niveau de clé (lecture, écriture, suppression), que le proxy retire avant d'appeler l'API.
- **Aucune trace de la clé.** Le proxy ne journalise aucun en-tête et retire des réponses tout en-tête qui pourrait la porter.
- **Lecture seule par défaut.** Sans `DEMO_ALLOW_WRITES=true`, le proxy refuse (403) toute écriture faite avec une clé écriture ou suppression, même si l'interface est contournée. Une écriture faite avec la clé lecture est transmise pour montrer le 403 de l'API, après vérification (`GET /me`) que `SEKUR_API_KEY_READ` est bien une clé de niveau lecture. Les écrans d'écriture restent visibles, grisés, avec l'explication.
- **Scénarios de charge désactivés par défaut.** Le quota de lecture (150 `GET` par minute par défaut) est partagé par toute l'agence : une rafale (429) bloque aussi les lectures de vos intégrations réelles (ERP, synchronisations) pendant la durée indiquée par `Retry-After`. Le quota d'écriture (40 `POST`, `PATCH` et `DELETE` par minute par défaut) est indépendant et n'est jamais testé par une rafale. La démo lit le quota dans l'en-tête `X-RateLimit-Limit` de la réponse : ces valeurs peuvent évoluer, les en-têtes font foi. Ce verrou est celui de l'interface : le proxy ne limite pas lui-même le débit.
- **Application locale.** Le serveur de dev n'écoute que sur `localhost` ; le proxy n'existe qu'avec `npm run dev` et n'est pas authentifié. Ne changez pas l'hôte (`--hostname`) : la clé serait utilisable par tout le réseau.

## Avant d'activer les écritures

Les écritures portent sur les **données réelles de votre agence**. Utilisez de préférence une agence ou des éléments de test.

- Tout ce que la démo crée est préfixé « Démo - » : supprimez-le ensuite depuis Sekur, ou depuis la démo avec une clé de niveau suppression.
- Avant une écriture ou une suppression, la démo avertit quand l'élément visé ne commence pas par « Démo » (élément réel de l'agence).
- Un lot de vacations crée 10 vacations par défaut, 800 au plus : une seconde confirmation est demandée au-delà de 50.
- La démo n'acquitte aucun avertissement de l'API (`acknowledgedWarnings`) à votre place : vous les cochez vous-même.

## Scénario de démo (5 minutes)

Le scénario fonctionne en lecture seule. Les étapes d'écriture sont optionnelles.

1. **Accueil (30 s).** `GET /me` : l'agence et le niveau de la clé. Le sélecteur de clé, en haut à droite, reste accessible partout.
2. **Lecture (1 min 30).** Clients, sites (avec leur position), collaborateurs, puis le planning (vacations, tournées et pauses) : recherche par nom (2 caractères au moins), période (31 jours au plus), filtres, dont la publication (toutes, planifiées ou brouillons), et pagination. Dépliez « Voir la requête et la réponse brute » pour montrer l'appel réel, sans clé.
3. **Indisponibilités (30 s).** Onglet Indisponibilités de Lecture : choisissez une période et un collaborateur, puis lisez les types d'indisponibilité. Un type sensible arrive avec son type, son commentaire et son décompte masqués (`null`) tant que la clé n'a pas l'option « motifs d'absence sensibles ».
4. **Erreurs (1 min).** Jouez 400 (filtre invalide), 401 (sans clé), 403 (écriture avec la clé lecture) et 404 (élément inexistant ou d'une autre agence). Chaque refus s'affiche avec la requête, la réponse brute et une explication ; le bloc « Refus et changements depuis la 1.0.0 » rappelle les changements cassants.
5. **Explorateur (1 min).** Parcourez toutes les opérations de l'API, générées depuis la spécification : c'est « tout le reste de l'API ». Lancez une lecture sans écran dédié.
6. **Historique (30 s).** Le lien de l'écran Erreurs ouvre l'Historique des actions de Sekur, où les actions faites par l'API portent l'origine « API ».

Étapes optionnelles, avec `DEMO_ALLOW_WRITES=true` :

- **Écriture** : créer un client et son site, créer une vacation, la décaler, puis gérer le planning : lister les brouillons, les compléter puis les planifier. Onglet Indisponibilités : créer une indisponibilité, puis la modifier ou la supprimer (seulement celles créées pendant la session).
- **Catalogue** : créer, modifier et supprimer articles, spécialités, remises, réglages de tarification et contacts d'un client, à trois niveaux (agence, client, site).
- **Erreurs** : 422 (règle métier, chevauchement) et acquittement d'un avertissement.
- **Avec `DEMO_ALLOW_STRESS=true`** : 429 (rafale de lectures) et 413 (corps de plus de 4 Mio).

## Écrans

| Écran                | Contenu                                                                                                                                                                                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accueil              | Agence, niveau de la clé, `GET /me`.                                                                                                                                                                                                                                         |
| Lecture              | Clients, sites (position), collaborateurs et planning (vacations, tournées, pauses), avec recherche par nom, filtres et pagination. Onglet Indisponibilités (liste et types). Onglet Autres ressources : devis, factures, mains courantes, bons, rondes et tarif de mission. |
| Écriture             | Création de client, site et vacation, décalage, gestion du planning. Onglet Indisponibilités : créer, modifier et supprimer, limité aux éléments créés pendant la session, préfixés « Démo - ».                                                                              |
| Catalogue            | CRUD du catalogue aux niveaux agence, client et site, dont les contacts d'un client (suppression réservée aux contacts « Démo - »).                                                                                                                                          |
| Erreurs pédagogiques | Rejouer 400, 401, 403, 404, 422, 429 et 413, avec la requête, la réponse brute et une explication (409 et 503 aussi expliqués) ; bloc des changements cassants depuis la 1.0.0.                                                                                              |
| Explorateur          | Toutes les opérations de l'API, générées depuis la spécification OpenAPI.                                                                                                                                                                                                    |

Le bandeau de version, en haut de l'écran, apparaît quand l'API visée n'est pas en 1.5.0. Les verbes HTTP suivent le même code couleur partout : vert pour `POST`, ardoise pour `PATCH` et `PUT`, rouge pour `DELETE`, gris pour `GET`.

## Particularités de l'API

- **Planning** : `GET /services`, `/circuits` et `/service-breaks` renvoient les vacations planifiées et les brouillons (non planifiées), en entier ; vacations et tournées portent `published`. Le filtre `published` a trois états : absent (tout), `true` (planifiées) ou `false` (brouillons) ; toute autre valeur répond 400. Le statut `unpublished`, signal de retrait réduit à l'identifiant, n'existe qu'avec `updatedSince` et `published=true`. Un `DELETE` rejoué sur une vacation déjà déprogrammée répond 204 sans effet ; l'acquittement d'un `DELETE` (`acknowledgedWarnings`) passe en paramètre d'URL, séparé par des virgules.
- **Messages d'erreur** : les messages de l'API sont du texte brut ; la démo les affiche comme du texte, sans jamais interpréter de HTML.
- **Réglages de tarification** : la lecture renvoie `overrunSpecialty` (`{id, name}`), l'écriture attend `overrunSpecialtyId`. La démo fait la conversion.
- **Deux quotas partagés** : 150 lectures (`GET`) et 40 écritures (`POST`, `PATCH`, `DELETE`) par minute, en fenêtre glissante, valent pour toutes les clés de l'agence. Une écriture refusée (403, 422) compte dans le quota d'écriture. Les en-têtes `X-RateLimit-*` décrivent le quota de la requête et font foi : ces valeurs peuvent évoluer. Le message du 429 dit lequel est atteint. S'y ajoutent 5 requêtes simultanées par agence (429 au-delà) et 15 sur toute la plateforme (503 au-delà).
- **Changements cassants** : depuis la 1.0.8, archiver un collaborateur exige la clé suppression et un ajout rattaché à un client ou un site archivé ou désactivé répond 422. Depuis la 1.2.0, `typeId`, `comment` et `duration` d'une indisponibilité de type sensible valent `null` sans l'option « motifs d'absence sensibles », et ses écritures répondent 403.
- **Recherche par nom** : `name` filtre clients, sites et collaborateurs ; la démo ne l'envoie qu'à partir de 2 caractères (l'API refuse un paramètre inconnu en 400).
- **Libellés** : les libellés français des valeurs codées (statuts, types) sont lus dans la spécification de l'API ; sans elle, la démo affiche le code brut.
- **404** : un identifiant inexistant et celui d'une autre agence répondent de la même façon.
- **Spécialités** : pas de `DELETE` (405) ; on les désactive par `PATCH` avec une clé de niveau suppression.
- **Retrait d'étapes d'une tournée** : il déprogramme des vacations et exige une clé de niveau suppression.

## Développement

```bash
npm test             # tests Vitest
npm run lint:check   # Prettier et ESLint, sans modifier les fichiers
npm run lint         # corrige le format
npm run build        # vérifie que tout compile ; la démo ne fonctionne qu'avec `npm run dev`
```

Organisation :

- `src-proxy/` : proxy de dev (choix de la clé, lecture seule) et endpoints locaux `/demo/config` et `/demo/spec`.
- `src/api/` : client HTTP, erreurs, scénarios, dates, catalogue, planning, spécification OpenAPI.
- `src/composables/useDemo.js` : état partagé (clé choisie, agence, historique des échanges).
- `src/pages/` et `src/components/` : les écrans et le panneau requête/réponse.

## Licence

[BSD Zero Clause (0BSD)](LICENSE) : usage, copie, modification et redistribution libres, sans obligation de mention.
