# Backlog frontend (web, V1) — Olympish

Tickets de développement de l'application **web** (React + Vite), rédigés comme des tickets Jira. Ils servent de feuille de route dans Claude Code : **un ticket = un commit**. Le mobile (Expo) viendra en V2 : aucun ticket mobile ici, et pas de monorepo avant ce moment-là.

Sources de vérité : `README.md` (règles et architecture), `CLAUDE.md` (conventions) et le README du backend pour les règles du produit. En cas de contradiction, signale-la à l'utilisateur.

## Les tickets vivent dans GitHub

`TASKS.md` est la **source d'import** et le document de référence (conventions, décisions, épopées, critères détaillés). Une fois importés, chaque ticket est une **issue GitHub** : c'est l'issue qui fait foi pour le statut, les cases à cocher et les dépendances. **Ne mets plus à jour les statuts de ce fichier.**

Mise en place, une seule fois, par toi, depuis la racine du dépôt :

1. `gh auth login`, puis `gh auth refresh -s project` (droit d'écrire dans les GitHub Projects).
2. `ticket import --dry-run` (commande du plugin `dev-workflow`) : liste ce qui serait créé, sans rien créer.
3. `ticket import --done 075` (remplace par les numéros des tickets déjà faits à la main) : crée les étiquettes, une issue par ticket et le GitHub Project « Olympish », partagé avec l'autre dépôt (il est retrouvé par son titre). Sûr à relancer : un ticket déjà présent n'est jamais recréé.

Correspondance avec les anciens statuts :

| Ancien statut | Dans GitHub |
|---|---|
| À faire | issue ouverte (statut « Todo » du Project) |
| En cours | étiquette `en-cours` et statut « In Progress » |
| Fait | issue **fermée**, automatiquement à la fusion de la pull request qui contient `Closes #N` |
| Reporté (V1.1) | étiquette `v1.1` |
| Bloqué | étiquette `blocked` |
| À valider | étiquette `needs-decision` |

Épopée, type, phase et points sont des étiquettes (`F1`, `type:story`, `phase:1`, `points:3`). L'ordre de traitement est le numéro d'issue (l'ordre du fichier) ; les dépendances sont écrites dans l'issue (`Dépend de : #12 (SC-WEB-002)`).

## Comment travailler avec les tickets dans Claude Code

1. Lance le skill `/dev-workflow:next-task` (ou « prends le ticket SC-WEB-0xx ») : `ticket next` donne la première issue ouverte dont les dépendances sont fermées, hors reportées, bloquées et en cours.
2. Claude lit l'issue (`gh issue view`), relit les sections du README citées, la marque « en cours » (`ticket start`) et annonce un court plan.
   Si l'API du ticket n'est pas encore disponible (champ **Backend**), il travaille contre les **mocks MSW** (ticket 010) et le signale.
3. Implémentation, puis `pnpm check` (et les tests de bout en bout pour un parcours critique).
4. Revue par les agents indiqués.
5. Claude coche les critères dans l'issue (`ticket tick`), puis **committe et pousse sans demander** sur la branche du ticket (message terminé par `Closes #N`), comme le prévoit `CLAUDE.md`.
6. Claude ouvre aussitôt la pull request, attend la CI, lit les commentaires et corrige ce qui est fondé. Tu fusionnes : l'issue se ferme, la branche est supprimée (`ticket cleanup`) et le ticket suivant devient disponible.

## Conventions

- **Estimation** en points : 1, 2, 3, 5 (un ticket à 8 doit être découpé).
- **Statut** : voir le tableau de correspondance ci-dessus (issue ouverte, étiquettes `en-cours`, `v1.1`, `blocked`, `needs-decision`, issue fermée). La ligne `Statut` de chaque ticket ci-dessous ne sert qu'à l'import.
- **Commits** : Conventional Commits en anglais (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`), scope = fonctionnalité, 72 caractères au plus, `Closes #N` (numéro de l'issue) puis `Refs: SC-WEB-0xx` en pied.
- **Routes web** : `/` landing page · `/challenges` accueil · `/challenges/new` · `/challenges/:id` (classement, puis sections `program`, `participants`, `activities`) · `/challenges/:id/program/new` · `/challenges/:id/program/:wodId/edit` · `/challenges/:id/program/:wodId/ranking` · `/challenges/:id/participants/:userId` (activités d'un participant) · `/activities` · `/activities/new` · `/activities/:id/edit` · `/me` · `/invite#<jeton>` (jeton dans le fragment, README §4.4) · `/onboarding` · `/callback` · `/admin` (comptes `is_admin` : tableau de bord, puis `challenges`, `challenges/:id`, `challenges/:id/settings`, `challenges/:id/wods/new`, `challenges/:id/wods/:wodId/edit`, `users`, `users/:id`, `users/:id/activities/new`, `users/:id/activities/:activityId`, `journal`).
- **Définition de terminé** :
  - [ ] Critères d'acceptation remplis
  - [ ] `pnpm check` passe (format, typecheck, lint, i18n:check, tests)
  - [ ] Aucune chaîne en dur : clés FR **et** EN présentes
  - [ ] États gérés : chargement, erreur avec réessai, vide, connexion requise
  - [ ] Aucun appel HTTP dans un composant (hooks de `src/api` uniquement)
  - [ ] **Aucun code inutilisé** : chaque composant, fonction, schéma, clé de traduction, variable d'environnement ou dépendance ajouté est utilisé par ce ticket
  - [ ] Téléphone d'abord (360 px), zones tactiles d'au moins 44 px, thème clair et sombre, libellés accessibles
  - [ ] Aucune donnée personnelle ni jeton dans les logs ; aucun secret dans le bundle
  - [ ] Agents de revue lancés, points bloquants corrigés
  - [ ] README mis à jour **seulement** si l'utilisateur a validé un changement de règle

## Principe : pas de code d'avance

L'arborescence du README §4.1 est la **cible**. Un ticket ne crée un dossier, un composant, une fonction, un schéma, une clé de traduction, un gestionnaire de mock, une variable d'environnement ou une dépendance que si **ce ticket** l'utilise. Les composants d'interface, les formateurs, les schémas, les mocks et les clés `errors.<code>` arrivent donc **avec le premier écran qui en a besoin**. La liste « Tickets fusionnés » ci-dessous montre où chaque ancien ticket de préparation est passé. Si un besoin n'était pas prévu, ajoute-le dans le ticket en cours et signale-le.

## Traduction des erreurs de l'API

Une clé `errors.<code>` est ajoutée, en français **et** en anglais, par le ticket qui rencontre le code ; `errors.unknown` sert de repli. Catalogue prévu :

`unauthenticated`, `invalid_token`, `token_expired`, `forbidden`, `not_found`, `validation_failed`, `rate_limited`, `internal_error`, `profile_incomplete`, `account_deleted`, `challenge_not_found`, `field_not_editable`, `registration_closed`, `already_participant`, `participation_abandoned`, `challenge_ended`, `cannot_exclude_creator`, `not_active_participant`, `last_creator`, `activity_not_found`, `activity_overlap`, `week_locked`, `distance_not_allowed`, `distance_required`, `invitation_invalid`.

Il n'y a pas de code `activity_outside_window` : une activité hors de la fenêtre de tout challenge est enregistrée et ne compte nulle part pour l'instant ; elle comptera dans un challenge rejoint plus tard dont la fenêtre la contient (ADR 0001 de l'API).

## Tickets fusionnés (anciens tickets de préparation)

Ces numéros n'existent plus comme tickets : leur contenu est entré dans le ticket qui s'en sert en premier. Les autres numéros sont inchangés.

| Ancien ticket | Où il est passé |
|---|---|
| 002 Application web Vite | 001 (et plus de monorepo) |
| 004 Vitest, Testing Library, MSW | 001 (Vitest et Testing Library), 010 (MSW) |
| 006 Configuration d'environnement | 008 (`VITE_API_URL`), 016 (Auth0), 045 (Sentry) |
| 011 Domaine et formateurs | 018, 020, 021 à 023, 030, 034 (chacun crée ce qu'il utilise) |
| 013 Jetons de design et thèmes | 003 |
| 014 Composants réutilisables et états d'écran | 018, 020, 022, 025 (chacun crée ce qu'il utilise) |

Tickets déplacés : 015 (PWA) en fin de parcours, 012 (réduit à la mise en place de l'i18n). Nouveaux : 052 (Claude relecteur des pull requests), 053 (nom et prénom à l'onboarding, e-mail du jeton, affichés dans le profil), puis 054 à 103, créés pendant le développement (voir leurs sections). Abandonné : 042 (pages légales et consentement), l'app étant réservée à un cercle d'amis (décision du 2026-11-20, voir sa section).

## Décisions à confirmer

| # | Point | Proposition utilisée dans le backlog | Tickets |
|---|---|---|---|
| FD1 ✅ | Bibliothèque d'interface | **Tailwind CSS v4** et polices Fontsource, validés au ticket 003 ; composants de type shadcn/ui, ajoutés un par un à l'usage, encore à valider | 003 |
| FD2 ✅ | Hébergement du web | **Firebase Hosting**, production seule comme le backend (pas de staging), déployé après chaque fusion sur `main`, automatiquement sans approbation depuis le ticket 066 ; validé au ticket 047 (2026-11-21) | 047 |
| FD3 ✅ | Structure du dépôt | **Une seule application Vite**, sans monorepo en V1 ; passage en monorepo pnpm en V2, à l'arrivée du mobile | 001 |
| FD4 ✅ | État local | Aucune bibliothèque d'état global : TanStack Query pour les données, contextes React pour la session, la langue et les messages ; validé au ticket 009 | 009, 016 |
| FD5 ✅ | Champs date et heure | **Champ HTML natif** pour la date (`date`) ; heure sur 24 h en deux cases « h » et « min », pas de champ natif (`docs/design/design.md`, saisie d'activité) ; fuseaux via `Intl` ; validé au ticket 022 | 022, 034 |
| FD6 ✅ | Génération du client d'API | **`openapi-typescript`** pour les types, validé au ticket 007 ; `openapi-fetch` et hooks TanStack Query écrits à la main, avec le premier écran qui appelle l'API | 007 |
| FD7 ✅ | Formulaires | `react-hook-form` avec schémas `zod` (`src/domain/schemas`), validé au ticket 018 | 018, 021 |

## Épopées

Les tickets de chaque épopée, avec leurs points, sont les issues GitHub qui portent son étiquette (`F0` à `F11`) : la liste à jour est là, pas ici. Les tickets reportés en V1.1 (décision D10 : badges et upload d'avatar ; rafraîchissement automatique du classement) portent l'étiquette `v1.1`.

| Épopée | Contenu |
|---|---|
| F0 | Fondations minimales et CI |
| F1 | Contrat et client d'API |
| F2 | Internationalisation |
| F3 | Authentification et coque |
| F4 | Accueil et challenges |
| F5 | Classement |
| F6 | Activités |
| F7 | Invitations |
| F8 | Profil et compte |
| F9 | Qualité et livraison |
| F10 | Reportés en V1.1 (avatar, badges) |
| F11 | Administration (section `/admin`, rôle Auth0 « admin ») |

---

# F0 — Fondations minimales et CI

### SC-WEB-001 · Application Vite + React + TypeScript
`F0` · Task · Phase 0 · Estimation 3 · Dépend de : — · Backend : —

**Description** : une seule application, un seul `package.json`. Pas de monorepo en V1 : il sera créé en V2, quand l'application mobile arrivera (décision FD3). Les dossiers de `src/` naissent avec leur premier fichier utile.

**Critères d'acceptation**
- [ ] Projet Vite + React + TypeScript **strict**, gestionnaire `pnpm`, `.gitignore`, `README.md` et `CLAUDE.md` à la racine.
- [ ] Scripts : `dev`, `build`, `typecheck`, `lint`, `format`, `test`, `check` (typecheck + lint + test). Les scripts `api:*` et `e2e` seront ajoutés par les tickets 007 et 043.
- [ ] ESLint et Prettier configurés ; Vitest et Testing Library configurés.
- [ ] React Router avec la route `/` et une page 404 ; la page d'accueil est un simple titre pour l'instant.
- [ ] `.env.example` ne liste que les variables déjà lues par le code (aucune pour l'instant) ; chaque ticket ajoute les siennes.
- [ ] **Aucun** dossier ni fichier vide créé d'avance.
- [ ] `pnpm dev` affiche la page ; `pnpm build` produit un bundle.

**Tests** : un test de rendu de l'application (page d'accueil et page 404).
**Revue** : `ts-reviewer`.
**Commit** : `chore: scaffold Vite React TypeScript app`
**Statut** : À faire

### SC-WEB-003 · Tailwind CSS, jetons de design et thèmes
`F0` · Task · Phase 0 · Estimation 3 · Dépend de : 001 · Backend : —

**Description** : mise en place de la bibliothèque d'interface (FD1, à confirmer avant installation) et des jetons de design. Les composants (bouton, champ, carte, boîte de dialogue, onglets…) ne sont **pas** installés d'avance : chaque ticket ajoute ceux dont il a besoin, un par un.

**Critères d'acceptation**
- [ ] Tailwind configuré avec les jetons de design (couleurs, espacements, rayons) en variables CSS.
- [ ] Thèmes clair et sombre par variables CSS, suivant la préférence du système (le choix manuel viendra avec la coque, ticket 019).
- [ ] Mise en page conçue pour **360 px** d'abord, puis tablette et ordinateur ; zones tactiles d'au moins 44 px, contraste suffisant, focus visible.
- [ ] Aucune couleur en dur dans les composants.
- [ ] Justification de chaque dépendance ajoutée, soumise à l'utilisateur.

**Tests** : rendu de la page d'accueil dans les deux thèmes.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(web): add Tailwind CSS, design tokens and themes`
**Statut** : À faire

### SC-WEB-005 · CI GitHub Actions
`F0` · Task · Phase 0 · Estimation 2 · Dépend de : 001 · Backend : —

**Description** : mise en place tôt, pour que chaque pull request soit testée dès le début. L'étape des tests de bout en bout s'ajoutera au ticket 043.

**Critères d'acceptation**
- [ ] Workflow `.github/workflows/ci.yml` sur `push` et `pull_request` : installation avec cache pnpm, `typecheck`, `lint`, `test`, `build`.
- [ ] Permissions minimales du jeton de la CI (`contents: read`) ; aucun secret requis.
- [ ] Protection de `main` documentée : pull request obligatoire et CI verte avant fusion (réglage fait par l'utilisateur dans GitHub).

**Revue** : `security-reviewer`.
**Commit** : `chore(ci): add GitHub Actions pipeline`
**Statut** : À faire

### SC-WEB-052 · [Ops] Claude comme relecteur des pull requests
`F0` · Ops · Phase 0 · Estimation 1 · Dépend de : 001 · Backend : —

**Description** : tâche manuelle avec l'utilisateur, identique à SC-API-075 pour ce dépôt. Elle peut déjà avoir été faite : vérifier l'existant avant de refaire quoi que ce soit.

**Critères d'acceptation**
- [ ] Application GitHub de Claude installée sur le dépôt (`/install-github-app` dans Claude Code, ou installation manuelle).
- [ ] Secret du dépôt créé (jeton de l'abonnement ou clé d'API) ; aucun secret dans le dépôt.
- [ ] Workflow `.github/workflows/claude-review.yml` sur `pull_request`, qui relit le diff selon `CLAUDE.md` et le README.
- [ ] Vérifié sur une pull request de test ; Claude commente seulement, sans droit de fusion.

**Revue** : `security-reviewer`.
**Commit** : `ci: add Claude pull request review workflow`
**Statut** : À faire

### SC-WEB-062 · Docs internes : corrections relevées par la relecture
`F0` · Task · Phase 0 · Estimation 1 · Dépend de : 061 · Backend : aucun

**Contexte** : écarts relevés par `spec-guardian` pendant SC-WEB-061 (PR #96). Ce ne sont pas des règles produit : la documentation se contredit, ou contredit `CLAUDE.md` et le code. Les deux écarts de règles (délai de grâce du verrouillage à 7 h, statuts des badges V1.1) sont à trancher à part et ne font pas partie de ce ticket.

**Critères d'acceptation**
- [ ] `TASKS.md` : nombre de tickets, points et tableau des épopées à jour ; SC-WEB-054 à SC-WEB-060 ajoutés d'après leurs issues ; route `/invite#<jeton>` à la place de `/invite/:token` (l. 45, README §4.4) ; SC-WEB-032 sans bouton de rafraîchissement dans ses tests ni son message de commit (décision du ticket : ni bouton ni geste maison).
- [ ] `TASKS.md` (l. 37) et `.claude/skills/bootstrap/SKILL.md` : règle de commit et de push alignée sur `CLAUDE.md` (commit et push sans demander une fois les vérifications passées).
- [ ] `.claude/agents/ts-reviewer.md` : plus de « structure du monorepo » (pas de monorepo en V1, FD3).
- [ ] Chemin du backend : `../sport-challenge-api` à la place de `../backend` dans `CLAUDE.md`, `.claude/agents/spec-guardian.md` et les skills qui le citent (le script `api:sync` connaît déjà les deux).
- [ ] Plage des tickets (`SC-WEB-001` à `SC-WEB-053`) mise à jour dans `CLAUDE.md` et `.claude/skills/next-task/SKILL.md`.
- [ ] `challenge-ui-rules` et `bootstrap` : même ordre des étapes de l'assistant de création (visibilité à l'étape 1, puis récapitulatif), comme dans le code.
- [ ] `README.md` §2 (coefficients) : suggestion « arrondie à deux décimales et jamais sous 0,1 », comme le README backend §2.4 (✅).
- [ ] Aucune règle nouvelle ; un écart de règle se signale au lieu d'être tranché.

**Tests** : aucun (documentation) ; `pnpm check` passe.
**Revue** : `spec-guardian`.
**Commit** : `docs: fix outdated internal docs`
**Statut** : À faire

---

# F1 — Contrat et client d'API

### SC-WEB-007 · Synchronisation du contrat et génération du client
`F1` · Task · Phase 1 · Estimation 3 · Dépend de : 001 · Backend : `api/openapi.yaml` (tickets API de chaque route)

**Critères d'acceptation**
- [ ] `pnpm api:sync` copie `openapi.yaml` depuis `../sport-challenge-api/api/openapi.yaml` (ou `../backend/api/openapi.yaml`) s'il existe, sinon depuis l'adresse fournie ; la copie est versionnée dans `openapi/openapi.yaml`.
- [ ] `pnpm api:generate` produit les types dans `src/api/generated/` (jamais modifié à la main). Les scripts `api:sync` et `api:generate` sont ajoutés au `package.json` par ce ticket.
- [ ] Si le contrat du backend n'existe pas encore, un contrat **provisoire** est rédigé avec l'utilisateur et sert de base aux mocks.
- [ ] Un changement incompatible détecté dans le diff du contrat est signalé avant de continuer.

**Revue** : `ts-reviewer`.
**Commit** : `feat(api): add OpenAPI sync and type generation`
**Statut** : À faire

### SC-WEB-008 · Client HTTP : jeton, erreurs normalisées, 401
`F1` · Task · Phase 1 · Estimation 3 · Dépend de : 007 · Backend : format d'erreur (SC-API-018)

**Critères d'acceptation**
- [ ] `src/lib/config.ts` : lit `VITE_API_URL` (ajoutée à `.env.example`), échec clair au démarrage si elle manque ; les variables `VITE_*` sont **publiques**, aucun secret.
- [ ] `src/api/client.ts` : instance HTTP avec l'adresse de l'API, ajout du jeton d'accès (`Authorization: Bearer`).
- [ ] Toute erreur devient `{ code, status, params, requestId }` d'après `{ "error": { "code", "message", "params", "request_id" } }`.
- [ ] 401 : une tentative de renouvellement de session, puis déconnexion et vidage du cache.
- [ ] 429 : message `errors.rate_limited` avec le délai de réessai si fourni.
- [ ] Aucun jeton dans les logs.

**Tests** : variable manquante, erreurs 4xx et 5xx, 401 avec renouvellement, réponse sans corps.
**Revue** : `ts-reviewer`, `security-reviewer`.
**Commit** : `feat(api): add HTTP client with token injection and error normalization`
**Statut** : À faire

### SC-WEB-009 · TanStack Query : client, clés de requête, erreurs globales
`F1` · Task · Phase 1 · Estimation 2 · Dépend de : 008 · Backend : —

**Critères d'acceptation**
- [ ] `QueryClient` configuré (nouvelle tentative limitée, `staleTime` court pour le classement).
- [ ] Clés de requête **centralisées** dans `src/api/queryKeys.ts` et hiérarchiques (`['challenges', id, 'leaderboard', categoryId]`) ; le fichier grandit avec les hooks : chaque ticket y ajoute les siennes.
- [ ] Gestion globale des erreurs : une erreur d'authentification déclenche la déconnexion ; les autres s'affichent traduites.
- [ ] Limite d'erreur React (page d'erreur avec réessai).

**Tests** : clés, invalidation, erreur globale.
**Revue** : `ts-reviewer`.
**Commit** : `feat(api): configure TanStack Query and central query keys`
**Statut** : À faire

### SC-WEB-010 · MSW : serveur de test et mocks de développement
`F1` · Task · Phase 1 · Estimation 2 · Dépend de : 007 · Backend : —

**Description** : permet de développer et tester les écrans avant que le backend soit prêt. Les gestionnaires sont ajoutés **par chaque ticket pour les routes qu'il utilise** (pas d'inventaire complet d'avance).

**Critères d'acceptation**
- [ ] MSW installé : serveur de test réutilisable et utilitaire de rendu avec les fournisseurs (requêtes, langue, routeur) pour les tests de composants.
- [ ] Démarrage optionnel en développement (`VITE_MOCKS=true`, variable ajoutée à `.env.example`) ; jamais actif en production.
- [ ] Les mêmes gestionnaires servent au développement et aux tests ; la date est injectable (aucun test ne dépend de l'heure réelle).
- [ ] Un premier gestionnaire de démonstration pour valider le montage.

**Tests** : un test de composant et un test de hook utilisant MSW.
**Revue** : `ts-reviewer`.
**Commit** : `chore(test): add MSW test server and optional dev mocks`
**Statut** : À faire

---

# F2 — Internationalisation

### SC-WEB-012 · i18n : français et anglais
`F2` · Task · Phase 2 · Estimation 2 · Dépend de : 001 · Backend : —

**Description** : nécessaire dès le premier écran avec du texte. Les clés sont ajoutées **par les tickets qui les utilisent** (y compris les clés `errors.<code>`, une par code réellement rencontré).

**Critères d'acceptation**
- [ ] i18next avec `src/i18n/fr.json` et `src/i18n/en.json`, initialisé dans `main.tsx`.
- [ ] Langue de l'appareil par défaut, choix mémorisé dans le profil (ticket 040) ; langue de repli : **anglais** (✅ validé au ticket 012).
- [ ] Script de contrôle : mêmes clés dans les deux langues, intégré à `pnpm check`.
- [ ] Clé de repli `errors.unknown`.
- [ ] Pluriels et variables par i18next, jamais de concaténation de morceaux de phrase.
- [ ] La page 404 du ticket 001 passe par les traductions.

**Tests** : parité des clés, pluriels, erreur inconnue.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(i18n): add French and English setup with key parity check`
**Statut** : À faire

---

# F3 — Authentification et coque

### SC-WEB-016 · `AuthProvider` et Auth0
`F3` · Story · Phase 3 · Estimation 5 · Dépend de : 008, 012 · Backend : tenant Auth0 (SC-API-015), validation du jeton (SC-API-017, 018)

**Critères d'acceptation**
- [ ] Variables `VITE_AUTH0_DOMAIN`, `VITE_AUTH0_CLIENT_ID` et `VITE_AUTH0_AUDIENCE` ajoutées à `src/lib/config.ts` et à `.env.example`.
- [ ] Interface `AuthProvider` (connecté, utilisateur, connexion, déconnexion, jeton d'accès) avec un double de test ; implémentation `@auth0/auth0-react` (flux Authorization Code avec PKCE).
- [ ] L'application demande l'**access token de l'API** (audience `VITE_AUTH0_AUDIENCE`), pas seulement l'ID token.
- [ ] Connexion par la page de connexion Auth0 (Universal Login), avec les méthodes activées dans Auth0 : en V1, code à usage unique par e-mail seulement (✅ décision du backend, `docs/auth0-setup.md`) ; Google et Apple s'ajouteront dans Auth0 sans changement du frontend.
- [ ] Jetons gardés en mémoire (recommandation du SDK), jamais dans l'URL ni dans les logs.
- [ ] Route `/callback` qui termine la connexion et renvoie vers la page demandée.

**Tests** : connexion, déconnexion, renouvellement, double de test.
**Revue** : `ts-reviewer`, `security-reviewer`.
**Commit** : `feat(auth): add Auth0 authentication provider`
**Statut** : À faire

### SC-WEB-017 · Routes protégées et session
`F3` · Story · Phase 3 · Estimation 2 · Dépend de : 016 · Backend : SC-API-020

**Critères d'acceptation**
- [ ] Toute l'application est protégée (connexion obligatoire) ; `/callback` et la page d'invitation gèrent la redirection de connexion et le retour.
- [ ] Session expirée : reconnexion silencieuse puis redirection.
- [ ] La déconnexion efface le cache de requêtes et les données locales.
- [ ] Compte supprimé (`account_deleted`) : message dédié et déconnexion.

**Tests** : accès sans session, session expirée, déconnexion.
**Revue** : `ts-reviewer`, `security-reviewer`.
**Commit** : `feat(auth): add protected routes and session handling`
**Statut** : À faire

### SC-WEB-018 · Onboarding du profil
`F3` · Story · Phase 3 · Estimation 3 · Dépend de : 017, 012 · Backend : `GET` et `PATCH /me` (SC-API-021)

**Critères d'acceptation**
- [ ] Si `profile_complete` est faux, redirection vers `/onboarding` : pseudo (3 à 20 caractères, unique), langue.
- [ ] Validation en ligne avec le schéma de profil de `src/domain/schemas` (créé ici ; pseudo : 3 à 20 caractères parmi lettres, chiffres, `_`, `.`, `-`) ; conflit de pseudo affiché sous le champ.
- [ ] Composant avatar **à initiales** (créé ici) (l'upload viendra en V1.1).
- [ ] Création et participation bloquées tant que le profil est incomplet (`profile_incomplete`).

**Tests** : pseudo invalide, pseudo déjà pris, succès et redirection.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(profile): add profile onboarding`
**Statut** : À faire

### SC-WEB-019 · Coque de l'application
`F3` · Story · Phase 3 · Estimation 3 · Dépend de : 003, 017 · Backend : —

**Critères d'acceptation**
- [ ] Mise en page : barre de navigation basse sur téléphone, haute sur grand écran, avec les onglets de `docs/design/design.md` : **Défis, Activités, Profil** (✅ décision du propriétaire au ticket 019, à la place de « Accueil, Créer, Profil » ; créer un défi se fait depuis l'accueil). Icônes **Lucide** (`lucide-react`, ✅ validé au ticket 019). La page Activités reste une page d'attente jusqu'à son ticket.
- [ ] Sélecteur de langue et de thème (choix manuel du thème mémorisé), avec le bouton « Se déconnecter » (`useSignOut` de SC-WEB-017), dans l'onglet Profil (✅ décision du propriétaire au ticket 019).
- [ ] Pages 404 et d'erreur globale traduites.
- [ ] Titres de page et focus gérés à chaque navigation (accessibilité).

**Tests** : navigation, 404.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(web): add application shell and navigation`
**Statut** : À faire

### SC-WEB-054 · Accueil : tuile « Créer un défi » en fin de liste

> **Remplacé le 2026-11-22 par SC-WEB-069 (#121)** : « Créer un défi » devient un bouton à droite du titre à partir de `md` et un bouton flottant en mobile ; la tuile de fin de liste est supprimée (décision du propriétaire, voir `docs/design/design.md`).

`F3` · Story · Phase 3 · Estimation 1 · Dépend de : 020 · Backend : aucun

**Contexte** : « Créer un défi » n'apparaît que dans l'état vide de l'accueil. Dès que la liste contient un défi (même abandonné), il n'y a plus aucun moyen d'en créer un autre. Décision du propriétaire (2026-11-20) : le 🟡 de `docs/design/design.md` (« La grille se termine par une tuile "Créer un défi" ») est validé.

**Critères d'acceptation**
- [ ] Quand la liste de l'accueil contient des défis, elle se termine par une tuile « Créer un défi » qui mène à `/challenges/new` : bordure pointillée `--color-border-dashed`, icône `plus` et texte en accent, hauteur minimale 120 px ; même tuile en mobile et dans la grille web.
- [ ] La tuile est un lien accessible (nom « Créer un défi », zone tactile ≥ 44 px) ; l'état vide garde son bouton.
- [ ] `docs/design/design.md` : le 🟡 de la tuile passe en ✅.

**Tests** : liste non vide (tuile présente, lien vers la création), liste vide (bouton de l'état vide).
**Revue** : `ux-reviewer`, `ts-reviewer`.
**Commit** : `feat(challenges): end the home list with a create tile`
**Statut** : À faire

### SC-WEB-067 · Après l'onboarding : accueil, sauf invitation
`F3` · Bug · Phase 3 · Estimation 1 · Dépend de : 018, 039 · Backend : aucun

**Contexte** : à la fin de l'onboarding, `ProfileGate` renvoie vers la page demandée avant la redirection vers `/onboarding` (`state.returnTo`). Un nouvel utilisateur arrivé sur `/challenges/new` (lien partagé, page restée en mémoire) se retrouve sur la création de défi au lieu de l'accueil. Décision du 2026-11-21 : après l'onboarding, **toujours l'accueil**, sauf si l'onboarding a interrompu une invitation (`/invite#<jeton>`), qui se rouvre pour pouvoir être acceptée (« retour après onboarding » de SC-WEB-039).

**Critères d'acceptation**
- [ ] Profil devenu complet sur `/onboarding` : redirection vers `/`, quelle que soit la page demandée (`/challenges/new`, `/challenges/:id`, etc.).
- [ ] Exception : si la page demandée est `/invite` (chemin exact), retour sur l'invitation avec son fragment (jeton) intact.
- [ ] `safeReturnTo` reste appliqué (pas de redirection hors de l'app) ; un `returnTo` invalide ou absent mène à `/`.
- [ ] Commentaire de `ProfileGate` mis à jour.

**Tests** : `ProfileGate.test.tsx` (retour à `/invite#…` ; `/challenges/new`, `/challenges/42`, `/invitex`, adresse externe, valeur invalide → `/`) ; `onboarding.test.tsx` (parcours complet → `/`) ; test d'invitation existant (retour à l'invitation) toujours vert.
**Revue** : `ts-reviewer`, `security-reviewer` (redirection).
**Commit** : `fix(profile): open the home page after onboarding`
**Statut** : À faire

### SC-WEB-077 · Onboarding conforme aux maquettes web et mobile
`F3` · Story · Phase 9 · Estimation 3 · Dépend de : 018, 053 · Backend : aucun (`GET /me`, `PATCH /me` existants)

**Contexte** : l'écran d'onboarding (`/onboarding`, `OnboardingPage`, `OnboardingForm`) ne ressemble pas aux maquettes `docs/design/maquettes/WebBienvenue.png` (web) et `Bienvenue.png` (mobile, 360 px). Aujourd'hui : titre « Bienvenue », long texte d'intro, champs, bouton « Continuer ».

**Ce que montrent les maquettes**
- En-tête : logo (trophée) + « Olympish », sans navigation. Web : formulaire dans une carte centrée ; mobile : pleine largeur.
- Titre « Bienvenue ! », sous-titre court « Présente-toi en quelques secondes. Ton courriel reste privé. »
- Encart d'aperçu **« Les autres te verront ainsi »** : avatar à initiales + nom affiché, mis à jour pendant la saisie (pseudo s'il est rempli, sinon prénom et nom, même règle que `displayName`).
- Prénom et Nom côte à côte sur web, l'un sous l'autre sur mobile.
- Pseudo (facultatif) avec préfixe `@`, exemple en placeholder (« ex. : coureur_du_dimanche »), aide « S'il est rempli, il remplace ton nom dans les défis. 3 à 20 caractères : lettres, chiffres, _, . ou - ».
- Langue en contrôle segmenté Français / English.
- Bouton pleine largeur « C'est parti », puis « Tout se change plus tard dans ton profil. »

**Questions à trancher avant de coder** (❓)
1. « Courriel » (maquette) ou « e-mail » (textes actuels, profil compris) : quel terme en français, partout ?
2. Encart d'aperçu tant que prénom et nom sont vides : initiales et nom masqués, ou texte d'attente ?

**Critères d'acceptation**
- [ ] Mise en page web et mobile conforme aux deux maquettes, jetons uniquement, clair et sombre.
- [ ] Aperçu « Les autres te verront ainsi » mis à jour en direct, avec la règle d'affichage existante (aucune règle nouvelle).
- [ ] Validation inchangée (schémas de `src/domain/schemas`), erreurs serveur traduites (`errors.<code>`).
- [ ] Choisir la langue change l'interface tout de suite ; la destination après l'envoi est inchangée (accueil, sauf invitation, SC-WEB-067).
- [ ] Textes FR/EN ; zones tactiles ≥ 44 px ; libellés sur tous les champs ; `docs/design/design.md` mis à jour si besoin (fichier local, hors git).

**Tests** : aperçu (pseudo vide puis rempli), validation, envoi et redirection, changement de langue, états (envoi en cours, erreur).
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(profile): lay out the onboarding like the mockups`
**Statut** : À faire

---

# F4 — Accueil et challenges

### SC-WEB-020 · Accueil : challenges publics et les miens
`F4` · Story · Phase 4 · Estimation 5 · Dépend de : 009, 019 · Backend : `GET /challenges` (SC-API-030)

**Critères d'acceptation**
- [ ] Deux onglets : « Publics » et « Mes challenges » (`scope=public` et `scope=mine`).
- [ ] Filtre de statut : à venir, en cours, terminé (paramètre `status` du serveur).
- [ ] Pagination par curseur avec « Charger plus ».
- [ ] Carte : titre, visibilité, dates **dans le fuseau du challenge**, nombre de participants, mon statut (participant, abandonné, créateur).
- [ ] États : chargement, vide (avec bouton « Créer un challenge »), erreur avec réessai. Ce ticket crée les composants d'état réutilisables (squelette de chargement, erreur avec « Réessayer » et message traduit, état vide, « connexion requise »), la liste paginée avec « Charger plus » et la pastille de statut (texte et icône, jamais la couleur seule).
- [ ] Crée aussi les types du domaine nécessaires et le formateur de date et heure dans le **fuseau du challenge** (`Intl.DateTimeFormat` avec `timeZone`) dans `src/domain`.
- [ ] Connexion obligatoire : aucun contenu avant authentification.

**Tests** : onglets, filtres, pagination, états vide et erreur (MSW).
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add home screen with public and own challenges`
**Statut** : À faire

### SC-WEB-021 · Création : étape « informations »
`F4` · Story · Phase 4 · Estimation 3 · Dépend de : 012, 019, 020 · Backend : `POST /challenges` (SC-API-029)

**Critères d'acceptation**
- [ ] Assistant en étapes sur `/challenges/new`, avec indicateur de progression et retour arrière sans perte de saisie.
- [ ] Étape 1 : titre (3 à 80 caractères), description (jusqu'à 2000), visibilité (public ou privé), « les participants invités peuvent inviter ».
- [ ] Validation en ligne avec le schéma de création de challenge de `src/domain/schemas` (`react-hook-form` et `zod`, FD7), créé ici et complété par les étapes suivantes.
- [ ] Avertissement si l'utilisateur quitte l'assistant avec une saisie non envoyée.

**Tests** : validation de chaque champ, navigation entre étapes.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(challenges): add creation wizard info step`
**Statut** : À faire

### SC-WEB-022 · Création : étape « durée et fuseau »
`F4` · Story · Phase 4 · Estimation 3 · Dépend de : 021 · Backend : SC-API-027

**Critères d'acceptation**
- [ ] Durée en **nombre de semaines** (2 à 52), jamais en dates libres ; date de début (champ natif, aujourd'hui ou plus tard, FD5).
- [ ] Sélecteur de fuseau (créé ici) : fuseau du lieu de lancement (liste IANA, valeur par défaut : ✅ Montréal, `America/Toronto`, quel que soit le fuseau de l'appareil ; décision du 2026-11-19).
- [ ] Aperçu clair : « Du lundi 5 octobre à 0 h au lundi 16 novembre à 0 h, heure de Montréal », calculé avec `Intl` dans le fuseau choisi, avec le nombre de semaines.
- [ ] Les changements d'heure pendant la période sont correctement affichés (test de novembre).

**Tests** : durée 1 et 53 (refusées), aperçu en deux fuseaux, passage à l'heure d'hiver.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add creation wizard duration and timezone step`
**Statut** : À faire

### SC-WEB-023 · Création : catégories, récapitulatif et envoi
`F4` · Story · Phase 4 · Estimation 5 · Dépend de : 022 · Backend : `POST /challenges` (SC-API-029)

**Critères d'acceptation**
- [ ] Étape 3 (remplacée depuis le 2026-11-20 par SC-WEB-057 : sport de référence, temps cumulé toujours, distance cumulée et élimination au choix) : les **3 catégories** sont affichées comme fixes (temps cumulé, distance cumulée, course avec élimination) avec une explication courte de chacune ; l'**incrément X** (en km, supérieur à 0, 100 au plus ; ✅ une décimale au plus : choix d'interface du porteur du projet le 2026-11-19, plus strict que le contrat en mètres entiers) de la catégorie 3 est saisi, ainsi que les coefficients de la catégorie 2 (voir ci-dessous), avec un exemple chiffré (« X = 2 : 5 km en semaine 1, au moins 7 km en semaine 2… »).
- [ ] Récapitulatif complet avec avertissement : « les catégories ne pourront plus être modifiées ».
- [ ] Envoi : bouton désactivé pendant la requête ; succès : redirection vers le challenge ; erreurs traduites par champ (`validation_failed`, `profile_incomplete`).
- [ ] Les coefficients de la catégorie 2 sont pré-remplis par les suggestions de l'API des sports et ✅ modifiables par le créateur (0,1 à 2, deux décimales ; course fixe à ×1) ; seuls ceux qu'il change sont envoyés (décision du 2026-11-19, alignée sur le README backend §2.4).

**Tests** : saisie de X invalide, envoi réussi, erreur serveur, double clic.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add creation wizard categories step and submission`
**Statut** : À faire

### SC-WEB-024 · Détail d'un challenge : en-tête, onglets et indicateurs serveur
`F4` · Story · Phase 4 · Estimation 5 · Dépend de : 009, 020 · Backend : `GET /challenges/{id}` (SC-API-031)

**Critères d'acceptation**
- [ ] En-tête : titre, description, visibilité, dates dans le fuseau du challenge, semaine courante et **échéance de la semaine** (`week_ends_at`), statut du challenge.
- [ ] Onglets : Classement, Participants, Activités (routes imbriquées de `/challenges/:id`).
- [ ] Les actions affichées dépendent **uniquement des champs du serveur** : `can_join`, `registration_deadline`, mon rôle et mon statut. Aucune règle recalculée côté client.
- [ ] Challenge privé inaccessible ou supprimé (404) : page « challenge introuvable » sans indiquer s'il existe.
- [ ] Les catégories sont affichées en lecture seule.

**Tests** : rôles (créateur, participant, abandonné, extérieur), 404, indicateurs serveur.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add challenge detail page with server-driven actions`
**Statut** : À faire

### SC-WEB-025 · Rejoindre un challenge
`F4` · Story · Phase 4 · Estimation 3 · Dépend de : 024 · Backend : `POST /challenges/{id}/join` (SC-API-033)

**Critères d'acceptation**
- [ ] Bouton « Rejoindre » visible seulement si `can_join` est vrai ; sinon explication claire (inscriptions closes depuis la fin de la semaine 1, déjà participant, abandon définitif).
- [ ] Boîte de confirmation (composant créé ici) qui indique que **les activités (date, sport, durée, distance) seront visibles par les autres participants**.
- [ ] Erreurs traduites : `registration_closed`, `already_participant`, `participation_abandoned`, `profile_incomplete`.
- [ ] Succès : mise à jour du challenge, du classement et de « mes challenges ».

**Tests** : confirmation, chaque erreur, succès.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add join flow with visibility notice`
**Statut** : À faire

### SC-WEB-026 · Abandonner un challenge
`F4` · Story · Phase 4 · Estimation 2 · Dépend de : 024 · Backend : `POST /challenges/{id}/abandon` (SC-API-034)

**Critères d'acceptation**
- [ ] Bouton « Abandonner » (jamais « Quitter ») pour un participant actif.
- [ ] Confirmation qui précise que c'est **définitif**, que la personne sera éliminée de toutes les catégories (de 1 à 3 depuis le 2026-11-20, SC-WEB-056) et apparaîtra « a abandonné », hors podium.
- [ ] Après abandon : statut affiché partout, plus d'ajout d'activité pour ce challenge, les actions dépendantes disparaissent.
- [ ] Challenge terminé (`challenge_ended`) : message adapté.

**Tests** : confirmation, succès, répétition.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add abandon flow`
**Statut** : À faire

### SC-WEB-027 · Modifier le titre et la description
`F4` · Story · Phase 4 · Estimation 2 · Dépend de : 024 · Backend : `PATCH /challenges/{id}` (SC-API-032)

**Critères d'acceptation**
- [ ] Visible seulement pour les créateurs, à tout moment.
- [ ] Seuls titre et description sont éditables ; catégories, dates et visibilité en lecture seule avec explication.
- [ ] Validation en ligne ; erreur `field_not_editable` traduite si l'API la renvoie.

**Tests** : créateur, participant (action absente), validation.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): allow creators to edit title and description`
**Statut** : À faire

### SC-WEB-028 · Actions des créateurs : supprimer, ajouter un créateur, exclure
`F4` · Story · Phase 4 · Estimation 5 · Dépend de : 029, 024 · Backend : SC-API-035, 036, 037

**Critères d'acceptation**
- [ ] « Supprimer le challenge » : possible à tout moment, avec une **confirmation renforcée** (variante du composant du ticket 025, avec saisie du titre) (saisie du titre) qui avertit que tout disparaît pour tous les participants ; succès : retour à l'accueil.
- [ ] « Ajouter un créateur » : choix parmi les participants actifs.
- [ ] « Exclure » sur un participant : confirmation ; l'exclu apparaît ensuite comme « a abandonné » ; un créateur ne peut pas être exclu (`cannot_exclude_creator` traduit).
- [ ] Ces actions n'apparaissent que pour les créateurs, d'après les champs du serveur.
- [ ] « Supprimer le challenge » reste proposé aux créateurs d'un challenge terminé (critère transféré de SC-WEB-033).

**Tests** : chaque action, confirmation renforcée, erreurs, suppression sur un challenge terminé.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add creator actions to delete, add creator and exclude`
**Statut** : À faire

### SC-WEB-029 · Liste des participants
`F4` · Story · Phase 4 · Estimation 2 · Dépend de : 020, 024 · Backend : `GET /challenges/{id}/participants` (SC-API-038)

**Critères d'acceptation**
- [ ] Liste paginée : avatar à initiales, pseudo, statut (actif, « a abandonné »), date d'inscription.
- [ ] Compte supprimé : pseudo neutre traduit.
- [ ] Un clic mène aux activités du participant (ticket 037).

**Tests** : abandonné, compte supprimé, pagination.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(challenges): add participants list`
**Statut** : À faire

### SC-WEB-056 · Catégories variables et élimination sur le sport de référence
`F4` · Task · Phase 4 · Estimation 2 · Dépend de : 032 · Backend : damchi/sport-challenge-api#251 (SC-API-132), damchi/sport-challenge-api#253 (SC-API-134)

Spec (dépôt backend) : `docs/superpowers/specs/2026-11-20-categories-a-la-carte-design.md`

**Contexte** : décision du propriétaire du 2026-11-20 : un challenge a toujours le temps cumulé, les autres catégories deviennent optionnelles, et `run_elimination` est renommé `elimination` (l'élimination porte sur le sport de référence, plus seulement sur la course).

**Critères d'acceptation**
- [ ] Contrat régénéré (`openapi/`, `src/api/generated/schema.ts`) ; plus aucune référence à `run_elimination`.
- [ ] Détail du challenge (`ChallengeCategories`, `categoryNames`), classement (`ChallengeLeaderboard`, `EliminationProgress`) et « Mes défis » affichent de 1 à 3 catégories, dans l'ordre reçu, sans supposer qu'il y en a 3.
- [ ] Le libellé de l'élimination nomme le sport de référence (« Vélo avec élimination »), traduit en français et en anglais.
- [ ] Mocks (`src/mocks/handlers.ts`) : un challenge à 1 catégorie et un challenge vélo.

**Tests** : rendu à 1, 2 et 3 catégories ; libellé de l'élimination selon le sport.
**Revue** : `ts-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): show only the categories a challenge has`
**Statut** : À faire

### SC-WEB-057 · Création : sport de référence et catégories optionnelles
`F4` · Story · Phase 4 · Estimation 3 · Dépend de : 056 · Backend : damchi/sport-challenge-api#252 (SC-API-133), damchi/sport-challenge-api#253 (SC-API-134)

Spec (dépôt backend) : `docs/superpowers/specs/2026-11-20-categories-a-la-carte-design.md`

**Contexte** : la création n'est plus centrée sur la course. Le créateur choisit un sport de référence, puis ajoute s'il le veut la distance cumulée et l'élimination.

**Critères d'acceptation**
- [ ] Étape catégories (`CategoriesStep`) : sport de référence parmi les sports dont la distance est obligatoire (course par défaut) ; temps cumulé affiché comme toujours inclus ; distance cumulée et élimination activables séparément ; X demandé seulement si l'élimination est choisie.
- [ ] Coefficients pré-remplis avec la même règle que le backend : `min(1, f_sport / f_référence)`, deux décimales, jamais sous 0,1 ; la référence est à ×1, non modifiable ; changer de référence recalcule les suggestions. Seuls les coefficients modifiés sont envoyés, par rapport à ces suggestions (`challengeCreate.ts`).
- [ ] Coefficients masqués et non envoyés quand aucune catégorie ne s'en sert.
- [ ] Requête : `reference_sport`, `categories.cumulative_distance`, `categories.elimination.step_meters` ; correspondance des erreurs serveur (`reference_sport`, `categories.elimination.step_meters`, `distance_factors`) vers les champs du formulaire.
- [ ] Récapitulatif (`RecapStep`) : référence et catégories choisies.

**Tests** : calcul des suggestions par référence ; diff des coefficients après un changement de référence ; challenge au temps seul ; erreurs serveur rattachées aux champs.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): pick the reference sport and the optional categories`
**Statut** : À faire

### SC-WEB-058 · Création : catégorie Points
`F4` · Story · Phase 4 · Estimation 2 · Dépend de : 057 · Backend : damchi/sport-challenge-api#255 (SC-API-136)

Spec (dépôt backend) : `docs/superpowers/specs/2026-11-20-categories-a-la-carte-design.md`

**Contexte** : nouvelle catégorie Points. Chaque semaine, chaque critère choisi donne un mini-classement, et le top 5 ou le top 10 marque des points dégressifs, comme en F1.

**Critères d'acceptation**
- [ ] Création : catégorie Points activable ; critères à cocher (au moins un) : séance la plus longue en temps, séance la plus longue en distance équivalente, nombre de séances ; barème top 5 (10-8-6-4-2) ou top 10 (25-18-15-12-10-8-6-4-2-1), avec le barème affiché ; durée minimale d'une séance (1 à 180 min, 20 par défaut) demandée seulement si « nombre de séances » est coché.
- [ ] Coefficients affichés dès que la distance cumulée **ou** le critère de distance est choisi.
- [ ] Requête `categories.points` ; erreurs serveur `categories.points.*` rattachées aux champs ; récapitulatif.

**Tests** : validation du formulaire, requête envoyée, visibilité conditionnelle de la durée minimale et des coefficients.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): create a points category`
**Statut** : À faire

### SC-WEB-061 · Docs internes : catégories à la carte
`F4` · Task · Phase 4 · Estimation 1 · Dépend de : 056 · Backend : aucun (README backend §2.1, §2.3, §2.4)

**Critères d'acceptation**
- [ ] Agents (`spec-guardian`, `ts-reviewer`) et skills (`challenge-ui-rules`, `bootstrap`) alignés sur la décision du 2026-11-20 : temps cumulé toujours présent, distance cumulée et élimination au choix, élimination sur le sport de référence, abandon = éliminé de toutes les catégories.
- [ ] `TASKS.md` : tickets concernés annotés, SC-WEB-061 ajouté, dépendance et routes de SC-WEB-039 alignées sur le contrat, en-têtes de sécurité de SC-WEB-047 complétés (`frame-ancestors`).
- [ ] Aucune règle nouvelle : tout reprend les README ; un écart se signale.

**Revue** : `spec-guardian`.
**Commit** : `docs: align agents and skills with the optional categories`
**Statut** : À faire

### SC-WEB-068 · Page d'un défi conforme aux maquettes web et mobile
`F4` · Story · Phase 9 · Estimation 5 · Dépend de : 024 · Backend : rien a priori (voir « Contrat »)

**Contexte** : la page d'un défi ne ressemble pas aux maquettes `docs/design/maquettes/defi-web.png` (web, 1280 px) et `defi-mobile.png` (mobile, 360 px). Ces maquettes remplacent `defi.png` et `defi-sombre.png` (supprimées) et tiennent compte des **catégories à la carte**. Aujourd'hui (`ChallengeDetailView`, `ChallengeHeader`) : lien retour, titre, pastilles de statut et de rôle, période et visibilité, encart « Semaine N », description, puis onglets Classement / Participants / Activités avec le classement par catégorie à gauche et la carte des catégories à droite.

**Mise en page cible (web)**
- **En-tête** : lien « ‹ Mes défis » ; titre ; méta sur une ligne « 8 participants · 4 catégories · Semaine 3 sur 4 » + pastille « Tu participes » ; description. À droite : bouton secondaire « Inviter des amis » et bouton rond « … » (menu).
- **Bandeau de clôture** (fond sombre, pleine largeur) : « Semaine 3 · se termine samedi 28 novembre à 0 h » à gauche, « Classements mis à jour le 21 nov. à 20 h 45 » à droite (`computed_at` du classement), dans le fuseau du défi.
- **« Où tu en es »** : une carte par catégorie du défi, dans leur ordre (grille de 4 en web) : libellé en majuscules avec icône, grand chiffre, sous-titre, rang « 4e sur 8 ».
  - Temps cumulé : « 4 h 12 », « tous sports confondus ».
  - Distance cumulée : « 41,8 km », « en équivalent course ».
  - Course avec élimination : « 18 / 25 km », « en course à pied, cette semaine », barre de progression, « 5e sur 6 en course », badge « À risque » ; carte à bordure d'avertissement quand elle est à risque.
  - Grand prix (la maquette dit « Points », décision du 2026-11-21 : « Grand prix ») : « 19 pts », « +4 provisoires cette semaine ».
  - La carte de la catégorie affichée dans le classement est mise en avant (bordure accent, fond accent léger).
- **Colonne de gauche** : onglets Classement / Participants / Activités (conservés). Onglet Classement : carte « Classement · <catégorie> » + phrase qui décrit la catégorie ; **Podium** (3 cartes : rang, « ex æquo » le cas échéant, avatar, nom, valeur) ; **Suite du classement** (rang, avatar, nom, valeur) ; ma ligne « Toi » en accent.
- **Colonne de droite** : carte « Règles des catégories » (« Fixées à la création du défi, elles ne changent plus. ») avec la règle de chaque catégorie ; pour la distance, le tableau des coefficients par sport et le sport de référence. Remplace la carte des catégories actuelle.
- **Mobile (360 px)** : retour en icône, « Inviter » et « … » en boutons ronds à icône (libellés accessibles) ; méta sur deux lignes ; cartes « Où tu en es » en défilement horizontal ; podium sur 3 colonnes ; « Règles des catégories » en section repliable sous le classement.
- Disparaissent : les pastilles de statut et de rôle actuelles (sauf « Tu participes »), l'encart « Semaine N » (remplacé par le bandeau), la période et la visibilité dans l'en-tête (❓ voir plus bas).

**Questions à trancher avant de coder** (❓)
1. Que contient le menu « … » (abandonner, période et visibilité, autre) ? Le bouton « Abandonner » existe déjà (condition : `my_status` active et défi non terminé).
2. Quelle catégorie est affichée au départ, et cliquer sur une carte « Où tu en es » change-t-il la catégorie du classement (🟡 lecture de la maquette) ?
3. Le sélecteur « Semaine N » / « Général » disparaît : le classement est-il seulement le général ? Où voit-on les éliminés de la catégorie élimination (section « Éliminés » sous la suite, hors podium, comme décidé le 2026-11-20) ?
4. « Où tu en es » et bandeau pour un visiteur non participant, un participant qui a abandonné, un défi à venir ou terminé : masqués, ou une autre version ?
5. Que deviennent la période (dates) et la visibilité (public / privé), absentes de la maquette ?

**Contrat** : `GET /challenges/{id}/leaderboard` couvre la maquette : `computed_at` (« mis à jour le »), ma ligne dans chaque catégorie (`rank`, `value`, `elimination.minimum_meters` / `distance_meters` / `status`, `provisional_points`). Manque le **nombre de classés** (« 4e sur 8 », « 5e sur 6 en course ») : `ranked_count` n'existe que dans `my_week` de la liste `mine`. À demander au backend dans le classement (ou `my_week` dans `GET /challenges/{id}`) plutôt que de le compter côté client.

**Critères d'acceptation** (à préciser après les décisions)
- [ ] Mise en page web et mobile conforme à `defi-web.png` et `defi-mobile.png`, jetons uniquement, clair et sombre.
- [ ] `docs/design/design.md` (§ Écrans de référence, 2. « Page d'un défi ») mis à jour selon les nouvelles maquettes (fichier local, hors git).
- [ ] Tous les textes en FR/EN ; dates dans le fuseau du défi, fuseau nommé s'il diffère ; distances en km et durées formatées selon la langue.
- [ ] États chargement, erreur avec réessai, vide ; zones tactiles ≥ 44 px ; classement en `<ol>`, ex aequo au même rang (podium compris) ; abandons hors podium.
- [ ] Défis à 1, 2 ou 4 catégories, avec et sans élimination.

**Tests** : rendu de chaque carte « Où tu en es » avec MSW (temps, distance, élimination à risque, Grand prix avec points provisoires), podium avec ex aequo, ma ligne mise en avant, règles des catégories, défi à une seule catégorie, états.
**Revue** : `ux-reviewer`, `spec-guardian`, `ts-reviewer`.
**Commit** : `feat(challenges): lay out the challenge page like the mockup`
**Statut** : À faire

### SC-WEB-072 · Bandeau de semaine sur toutes les cartes en cours de l'accueil
`F4` · Story · Phase 9 · Estimation 1 · Dépend de : 069 · Backend : damchi/sport-challenge-api#280 (SC-API-146), `current_week` et `week_ends_at` dans `ChallengeSummary`

**Contexte** : sur l'accueil (SC-WEB-069, PR #129), le bandeau « Semaine 3 sur 4 · se termine … » d'une carte en cours se lit dans `my_week`, qui est null pour un non-participant (onglet « Publics »), pour un participant qui a abandonné et pour un exclu. Ces cartes n'ont donc pas de bandeau, alors que la décision du 2026-11-22 veut les mêmes cartes dans « Publics » (seules les lignes « où tu en es » sont réservées aux participants).

**À faire**
- `pnpm api:sync` puis `pnpm api:generate` une fois #280 livré.
- `ChallengeCard` : le bandeau lit `current_week` et `week_ends_at` (plus `my_week`) ; les lignes par catégorie restent celles de `my_week`.
- Mocks MSW à jour.

**Critères d'acceptation**
- [ ] Une carte en cours affiche le bandeau de semaine pour tout le monde (« Mes défis », « Publics », abandon), dans le fuseau du défi.
- [ ] Les lignes « où tu en es » restent réservées à `my_week`.
- [ ] Rien n'est recalculé côté client.

**Tests** : carte en cours d'un non-participant et d'un participant qui a abandonné (bandeau présent, pas de lignes) ; défi en cours avec `current_week` null (pas de bandeau).
**Revue** : `ts-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): show the current week on every ongoing card`
**Statut** : À faire

### SC-WEB-073 · Formulaire de création de défi conforme aux maquettes web et mobile
`F4` · Story · Phase 9 · Estimation 5 · Dépend de : 058 · Backend : aucun a priori (voir « Contrat »)

**Contexte** : l'assistant de création (`ChallengeCreateWizard`, `InfoStep`, `DurationStep`, `CategoriesStep`, `RecapStep`) ne ressemble pas aux nouvelles maquettes `docs/design/maquettes/CreerDefi1.png` à `CreerDefi4.png` (mobile, 360 px) et `WebCreerDefi1.png` à `WebCreerDefi4.png` (web, 1280 px). Ces maquettes ne sont pas encore suivies par git : elles entrent dans le commit de ce ticket (avec les autres maquettes non suivies du dossier).

**Mise en page cible**
- **Cadre mobile** : en-tête « ✕ Créer un défi » (✕ = quitter, avec l'avertissement de saisie perdue) ; « Étape 1 sur 4 · Infos » au-dessus d'une barre de progression en 4 segments ; boutons « Retour » / « Suivant » collés en bas de l'écran (« Suivant » seul à l'étape 1).
- **Cadre web** : lien « ‹ Défis », titre « Créer un défi », barre d'étapes numérotées (Infos · Dates · Catégories · Vérifier ; coche sur les étapes faites) ; formulaire dans une carte (« Étape N sur 4 » + titre) ; pied de carte « Annuler » (étape 1) ou « ‹ Retour », et « Suivant » / « Créer le défi » ; colonne de droite « Aperçu dans la liste des défis » (pastilles « À venir » et visibilité, titre, « 22 nov. → 2 janv. · 6 semaines », catégories choisies, sport de référence) et encadré « Bon à savoir » propre à chaque étape.
- **Étape 1 « Le défi »** : titre avec compteur « 14 / 80 » ; description (facultative) ; « Qui peut voir le défi ? » en cartes radio Privé / Public (« Listé dans l'onglet Publics : tout le monde peut le voir et s'inscrire. ») ; carte « Les participants peuvent inviter » avec interrupteur. En web, Privé et Public côte à côte.
- **Étape 2 « Quand ça se passe »** : durée en compteur − / + (« 6 semaines », de 2 à 52) ; « Premier jour » ; fuseau ; bloc « Calendrier du défi » (« Du dimanche 22 novembre 2026 au samedi 2 janvier 2027 inclus », « Chaque semaine commence le dimanche à minuit, heure de l'Est. ») avec une tuile par semaine (« Semaine 1 · 22 nov. – 28 nov. »), 2 colonnes en mobile, 4 en web. En web, durée et premier jour côte à côte.
- **Étape 3 « Comment on gagne »** : sport de référence ; « Catégories » en cartes avec icône : Temps cumulé (« Toujours inclus »), Distance cumulée, Élimination · <sport>, Grand prix, chacune avec un interrupteur ; réglages dans la carte ouverte : « Hausse minimale d'une semaine à l'autre » (champ suffixé « km ») et encadré « Exemple » ; critères du Grand prix en puces à cocher ; barème en cartes radio Top 5 / Top 10 avec les points ; carte « Coefficients de distance » repliée en puces (« Course ×1 (référence) », « Vélo ×0,3 »…) avec lien « Personnaliser » qui ouvre la saisie.
- **Étape 4 « Tout vérifier »** : sections Infos, Dates, Catégories, chacune avec un lien « Modifier » qui ramène à l'étape ; lignes libellé / valeur / précision (web : libellé à gauche) ; « Coefficients : Valeurs proposées » ou personnalisées ; avertissement « Après la création, les catégories, le sport de référence et leurs réglages ne pourront plus être modifiés. » ; bouton « Créer le défi ».

**Questions à trancher avant de coder** (❓)
1. **Durée minimale d'une séance** (Grand prix, critère « Nombre de séances ») : absente de la maquette. On la garde dans la carte Grand prix quand le critère est coché (SC-WEB-058) ?
2. **« Les participants peuvent inviter »** : activé dans la maquette, désactivé par défaut aujourd'hui. On change la valeur par défaut ?
3. **Pastille « À venir » de l'aperçu web** : un défi qui commence aujourd'hui est déjà en cours à sa création. Pastille selon le premier jour choisi, ou toujours « À venir » ?
4. **Libellés** : on adopte ceux de la maquette (« Infos », « Dates », « Vérifier », « Hausse minimale d'une semaine à l'autre » au lieu de « Incrément X », « Premier jour » au lieu de « Date de début ») ?
5. **Valeurs par défaut des catégories** : la maquette montre tout activé ; on garde le temps cumulé seul au départ (décision « catégories à la carte ») ?

**Contrat** : rien de nouveau a priori, la requête de création ne change pas. Le calendrier et l'aperçu se lisent dans la saisie (avant création, aucune donnée serveur) : ils réutilisent `windowPreview` sans dupliquer de règle produit.

**Critères d'acceptation**
- [ ] Mise en page mobile et web conforme aux huit maquettes, jetons uniquement, clair et sombre.
- [ ] Comportement inchangé : validation par étape, erreurs serveur rattachées aux champs, avertissement en quittant, idempotence de l'envoi, ouverture de la page du défi après création.
- [ ] « Modifier » du récapitulatif ramène à la bonne étape et garde la saisie.
- [ ] `docs/design/design.md` (§ Écrans de référence) complété pour l'écran de création.
- [ ] Tous les textes en FR/EN ; dates dans le fuseau choisi ; distances en km et coefficients selon la langue.
- [ ] Zones tactiles ≥ 44 px ; interrupteurs, cartes radio et puces à cocher accessibles au clavier et au lecteur d'écran (rôle, état, libellé) ; l'état n'est jamais donné par la couleur seule.

**Tests** : compteur du titre, compteur de durée (bornes 2 et 52), tuiles de semaines (date injectée), cartes de catégories et réglages, « Personnaliser » les coefficients, « Modifier » depuis le récapitulatif, requête envoyée inchangée (MSW).
**Revue** : `ux-reviewer`, `spec-guardian`, `ts-reviewer`.
**Commit** : `feat(challenges): lay out the creation wizard like the mockups`
**Statut** : À faire


### SC-WEB-069 · Accueil « Mes défis » conforme aux maquettes web et mobile
`F4` · Story · Phase 9 · Estimation 5 · Dépend de : 020 · Backend : à compléter (voir « Contrat »)

**Contexte** : l'accueil ne ressemble pas aux maquettes `docs/design/maquettes/mes-defis-web.png` (web, 1280 px) et `mes-defis-mobile.png` (mobile, 360 px). Aujourd'hui (`HomePage`, `ChallengeList`, `ChallengeCard`, `MyWeekSummary`) : titre, onglets Publics / Mes défis (Publics par défaut), puces de statut filtrées par le serveur, liste paginée à plat avec « Charger plus », tuile « Créer un défi » en fin de liste.

**Mise en page cible**
- **En-tête** : « Salut <prénom> » puis titre « Défis » ; en web, bouton principal « + Créer un défi » à droite ; en mobile, bouton flottant « + Créer un défi » au-dessus de la barre de navigation.
- **Onglets** « Mes défis » (sélectionné dans la maquette) / « Publics ».
- **Puces de statut avec compteur** : Tous 4 · En cours 2 · À venir 1 · Terminés 1 ; défilement horizontal en mobile.
- **Sous « Tous », sections** « En cours », « À venir », « Terminés ».
- **Carte en cours** : titre ; badge « À risque » (bordure d'avertissement sur la carte) ; « Public · 8 participants · tu l'as créé » ; bandeau sombre « Semaine 3 sur 4 · se termine samedi 28 nov. à 0 h » (« Sem. » et jour abrégé en mobile) ; une ligne par catégorie : nom et rang (« 4e sur 8 », « ex æquo » sous le nom) ; élimination avec badge « À risque », « 18 / 25 km » et barre, ou « 12 km » + « Pas d'élimination en semaine 1 » ; Grand prix (« Points » dans la maquette) avec « +4 points provisoires cette semaine ».
- **Carte à venir** : titre ; pastille « Tu as abandonné » (« Abandonné » en mobile) ; « Commence mardi 1 déc. · dans 9 jours » avec icône calendrier ; « Du 1 déc. 2026 au 11 janv. 2027 · Public · 1 participant · tu l'as créé ».
- **Carte terminée** : titre ; « 2e en distance cumulée · ton meilleur résultat » avec icône de médaille ; « Terminé le 31 oct. · Privé · 5 participants ».
- Web : grille de cartes à 2 colonnes (≈ 340 px).

**Questions à trancher avant de coder** (❓)
1. Onglet par défaut : « Mes défis » (maquette) au lieu de « Publics » ?
2. « Créer un défi » : bouton d'en-tête (web) et bouton flottant (mobile) remplacent-ils la tuile en fin de liste (SC-WEB-054) ? Le 2026-11-20, on a choisi de ne pas mettre de bouton flottant pour « Ajouter une activité ».
3. Sections sous « Tous » avec la pagination par curseur : une requête par statut (chacune avec « Charger plus »), ou la liste à plat ? Dans quel ordre trier les cartes d'une section (à risque d'abord, comme dans design.md) ?
4. Onglet « Publics » : mêmes sections et mêmes cartes (sans les lignes « Où tu en es » pour les défis où je ne participe pas) ?
5. « Ton meilleur résultat » : quelle catégorie montrer en cas d'égalité de rang, et que montrer à quelqu'un qui a abandonné ?

**Contrat** (rien ne se recalcule côté client) :
- **Compteurs des puces** : absents de `GET /challenges`, à demander au backend.
- **Nombre total de semaines** (« sur 4 ») : absent de `ChallengeSummary` et de `MyWeek`, à demander au backend.
- **Meilleur résultat d'un défi terminé** : absent (`my_week` est null quand le défi est terminé), à demander au backend.
- « dans 9 jours » : calculé depuis `starts_at` dans le fuseau du défi, avec la date injectée dans les tests.

**Critères d'acceptation** (à préciser après les décisions)
- [ ] Mise en page web et mobile conforme à `mes-defis-web.png` et `mes-defis-mobile.png`, jetons uniquement, clair et sombre.
- [ ] `docs/design/design.md` (§ Écrans de référence, 1. « Accueil ») mis à jour selon les nouvelles maquettes (fichier local, hors git).
- [ ] Tous les textes en FR/EN ; dates dans le fuseau du défi, fuseau nommé s'il diffère ; distances en km selon la langue ; rangs ordinaux.
- [ ] États chargement, erreur avec réessai, vide ; zones tactiles ≥ 44 px ; le statut n'est jamais donné par la couleur seule.

**Tests** : carte en cours (à risque, semaine 1, ex aequo, Grand prix provisoire), carte à venir (abandonné, « dans N jours » avec la date injectée), carte terminée, sections et compteurs, états (MSW).
**Revue** : `ux-reviewer`, `spec-guardian`, `ts-reviewer`.
**Commit** : `feat(challenges): lay out the home page like the mockup`
**Statut** : À faire

### SC-WEB-083 · Landing page publique : fonctionnement de l'app et des défis
`F4` · Story · Phase 9 · Estimation 5 · Dépend de : — · Backend : damchi/sport-challenge-api#288 (SC-API-151), bloquant pour le contenu (texte de référence dans le README de l'API), aucune route

**Contexte** : aujourd'hui, un visiteur non connecté qui ouvre `/` est envoyé directement vers Auth0 (`RequireAuth`), sans rien savoir de l'app. On veut une **landing page publique** qui explique le fonctionnement de l'app et ses différents défis.

**Décisions du propriétaire du produit du 2026-11-23**
- ~~Landing page à `/` pour un visiteur non connecté ; une personne connectée voit toujours ses défis à `/`.~~ Remplacé le 2026-11-23 : landing page à **`/` pour tout le monde**, connecté ou non ; les défis (`HomePage`) passent à **`/challenges`**. Connecté, « Commencer » mène aux défis ; « Se connecter » devient « Mon compte » (vers `/challenges`) pour qui s'est déjà connecté sur l'appareil.
- Écarts avec les maquettes : pas de mention de Strava, Garmin, Polar ni Coros (README de l'API §2.11) ; une 5e carte « D+ cumulé » ; FAQ rédigée d'après les README ; pas de lien « Contact » ; maquette « Invitation sans compte » écartée (il faut toujours un compte pour participer et inviter).
- Les liens profonds (`/invite`, `/challenges/:id`…) gardent leur comportement : connexion puis retour à la page demandée.
- **Contenu statique** : aucune requête à l'API (toutes ses routes exigent une connexion). Le texte suit la section du README de l'API (SC-API-151).

**Proposition**
- Route `/` : si `auth.isAuthenticated`, rendu actuel (coque + `HomePage`) ; sinon `LandingPage`, hors coque, chargée en différé (`lazy`) pour ne pas alourdir l'application connectée.
- Sections de la page :
  1. En-tête : logo + « Olympish », bouton « Se connecter » ; accroche et appel à l'action « Créer un compte / Commencer » (`auth.signIn('/')`).
  2. **Comment ça marche**, en 3 ou 4 étapes : créer ou rejoindre un défi, inviter ses amis, saisir ses activités une seule fois, suivre les classements semaine après semaine.
  3. **Les défis** : une carte par catégorie (temps cumulé, distance cumulée, élimination, Points) avec une explication courte et un exemple chiffré ; le sport de référence et les équivalences de distance.
  4. **Les semaines** : verrouillage à 7 h le premier jour de la semaine suivante, abandon, inscription jusqu'à la fin de la semaine 1.
  5. Appel à l'action final + pied de page (langue FR/EN, lien vers la politique de confidentialité si elle existe).
- **Maquettes web et mobile à venir** (propriétaire du produit, 2026-11-23) : ne pas coder avant leur ajout dans `docs/design/maquettes` ; la page devra y être conforme. Les sections ci-dessus sont indicatives et s'aligneront sur les maquettes.

**Critères d'acceptation**
- [ ] Visiteur non connecté sur `/` : landing page, sans redirection vers Auth0 ni appel d'API ; connecté : landing page avec liens vers les défis, à `/challenges`.
- [ ] Liens profonds inchangés (redirection vers la connexion puis retour).
- [ ] Les boutons « Se connecter » / « Commencer » lancent la connexion Auth0 ; échec ou hors ligne gérés comme dans `RequireAuth` (réessayer, attente du réseau).
- [ ] Contenu conforme au README de l'API (SC-API-151), aucune règle inventée ; textes FR/EN ; nombres formatés selon la langue.
- [ ] Mise en page web et mobile (360 px) conforme aux maquettes, jetons uniquement, clair et sombre ; titres hiérarchisés, zones tactiles ≥ 44 px, contraste AA.
- [ ] Titre de page et balises `meta` (description) pour le partage ; le service worker sert la page hors ligne comme l'accueil.

**Tests** : rendu connecté / déconnecté sur `/`, clic « Commencer » appelle `signIn`, lien profond toujours protégé, FR/EN, clair/sombre ; e2e Playwright du parcours visiteur.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(landing): add the public landing page`
**Statut** : En revue (PR #183)

### SC-WEB-097 · Création : catégorie D+ cumulé
`F4` · Story · Phase 9 · Estimation 2 · Dépend de : 058 · Backend : damchi/sport-challenge-api#309 (SC-API-169), bloquant · règles : damchi/sport-challenge-api#308 (SC-API-168)

**Contexte** : nouvelle catégorie facultative **D+ cumulé** (défi dénivelé) : classement par mètres de dénivelé positif cumulés sur tout le défi, tous sports où le D+ est autorisé, en mètres réels, sans coefficient.

**Critères d'acceptation**
- [ ] Étape « Catégories » de l'assistant de création : catégorie D+ cumulé activable, avec icône et courte explication (FR/EN) ; aucun réglage propre (pas de coefficient).
- [ ] Requête `categories.cumulative_elevation` ; erreurs serveur rattachées au champ ; récapitulatif et panneau latéral (`CreationAside`) à jour.
- [ ] Le conseil « Pense à ajouter une catégorie… » cite le D+.
- [ ] `categoryNames` / `categoryIcons` et types du domaine à jour (`make`/`pnpm generate` depuis le contrat).

**Tests** : activation et envoi, récapitulatif, erreur serveur (MSW), FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): create a cumulative elevation category`
**Statut** : À faire

### SC-WEB-100 · Choix « 10 / 50 / Tout » : page Défis et participants d'un défi
`F4` · Story · Phase 9 · Estimation 3 · Dépend de : — · Backend : aucun changement (listes déjà paginées par curseur, `limit` de 1 à 100)

**Contexte** : décision du propriétaire du produit du 2026-11-23 : partout où une liste s'affiche, l'utilisateur choisit d'afficher **10, 50 ou tout**. Aujourd'hui les listes chargent 20 éléments, avec « Charger plus ».

**Proposition (🟡 à confirmer au début du ticket)** : un composant commun « Afficher : 10 · 50 · Tout » (contrôle segmenté) au-dessus de la liste. 10 ou 50 fixe la taille de page (`limit`), avec « Charger plus » pour la suite. « Tout » enchaîne les pages jusqu'à un `next_cursor` nul, en pages de 100 : la liste se remplit au fil des pages et une erreur garde les éléments déjà chargés, avec « Réessayer ». Valeur par défaut : 10. Le choix est mémorisé par liste dans le navigateur.

**Critères d'acceptation**
- [ ] Composant commun accessible (groupe de boutons radio, libellés FR/EN), réutilisé par tous les tickets de pagination.
- [ ] Page **Défis** (`ChallengeList`, toutes ses portées et filtres) : choix 10 / 50 / Tout.
- [ ] Onglet **Participants** d'un défi (`ChallengeParticipants`) : choix 10 / 50 / Tout.
- [ ] Changer de choix recharge la liste depuis le début, avec le cache TanStack Query séparé par taille.
- [ ] Respect des maquettes de la page Défis et de la page d'un défi (mobile et web).

**Tests** : requête envoyée avec `limit` 10 / 50 ; « Tout » qui enchaîne les pages ; erreur au milieu de « Tout » ; choix mémorisé et stockage indisponible ; FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(lists): choose to show 10, 50 or all challenges and participants`
**Statut** : À faire
---

# F5 — Classement

### SC-WEB-030 · Classement par catégorie : podium et tableau
`F5` · Story · Phase 5 · Estimation 5 · Dépend de : 024, 020 · Backend : `GET /challenges/{id}/leaderboard` (SC-API-053)

**Critères d'acceptation**
- [ ] Un onglet par catégorie, chacune avec son **podium** (trois premiers rangs) et un tableau complet.
- [ ] **Ex aequo** : même rang affiché (1, 1, 3).
- [ ] Crée dans `src/domain` les formateurs purs de distance en km selon la langue, de durée (`h:mm`) et de rang (1er / 1st, ex aequo), avec leurs tests.
- [ ] Valeur formatée : durée pour la catégorie 1, km équivalents pour la catégorie 2, km pour la catégorie 3.
- [ ] La ligne de l'utilisateur est mise en évidence et reste visible.
- [ ] Participants abandonnés : « a abandonné », hors podium, sans rang.
- [ ] Un clic sur un participant ouvre ses activités (ticket 037).

**Tests** : ex aequo, abandonné, ligne de l'utilisateur, trois catégories (MSW).
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): add category leaderboards with podium and ties`
**Statut** : À faire

### SC-WEB-031 · Catégorie 3 : statuts, minimum et échéance
`F5` · Story · Phase 5 · Estimation 5 · Dépend de : 030 · Backend : SC-API-053

**Critères d'acceptation**
- [ ] Pour chaque personne non éliminée : statut (`reached` « objectif atteint », `in_progress` « en cours », `at_risk` « à risque »), minimum de la semaine, distance déjà courue, avec barre de progression et **échéance de la semaine** dans le fuseau du challenge.
- [ ] Semaine 1 : aucun minimum ni statut (texte d'aide : « pas d'élimination en semaine 1 »).
- [ ] Éliminé : « éliminé en semaine N », toujours classé dans les catégories 1 et 2.
- [ ] Le statut n'est jamais indiqué par la couleur seule (texte et icône).
- [ ] Texte d'aide : « le minimum de la semaine suivante = votre distance de cette semaine + X ; si vous courez plus, c'est votre nouvelle base ». **La formule n'est pas calculée côté client.**

**Tests** : chaque statut, semaine 1, éliminé, accessibilité (texte + icône).
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): show category 3 live statuses and weekly minimum`
**Statut** : À faire

### SC-WEB-032 · Rafraîchissement du classement
`F5` · Story · Phase 5 · Estimation 2 · Dépend de : 030 · Backend : —

**Critères d'acceptation**
- [ ] Rechargement à l'ouverture de l'onglet et au retour dans l'onglet ou l'application (visibilité de la page). Décision du 2026-11-20 : ni bouton « Actualiser » ni geste maison ; le tirer-pour-rafraîchir natif du téléphone et le rechargement de la page suffisent ; rafraîchissement automatique reporté au ticket SC-WEB-055 (issue #79, V1.1).
- [ ] Heure de dernière mise à jour affichée (`computed_at`).
- [ ] Pas de temps réel en V1.

**Tests** : rechargement au retour de visibilité, affichage de l'heure.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(leaderboard): refresh on focus and show the update time`
**Statut** : À faire

### SC-WEB-033 · Challenge terminé : résultats figés
`F5` · Story · Phase 5 · Estimation 2 · Dépend de : 030 · Backend : SC-API-056, 058

**Critères d'acceptation**
- [ ] Un challenge terminé affiche ses résultats figés en lecture seule : podiums, classements, aucune action de saisie ni d'abandon.
- [ ] Mention « Résultats définitifs » avec la date de fin dans le fuseau du challenge.
- [ ] Les créateurs gardent « Supprimer le challenge » : transféré à SC-WEB-028, qui crée l'action (décision du 2026-11-20).

**Tests** : challenge terminé, actions absentes.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): show frozen results for finished challenges`
**Statut** : À faire

### SC-WEB-055 · Rafraîchissement automatique du classement
`F5` · Story · V1.1 · Estimation 1 · Dépend de : 032 · Backend : aucun (charge du recalcul du classement à vérifier côté backend)

**Contexte** : décision du propriétaire (2026-11-20, pendant SC-WEB-032) : en V1, le classement se recharge à l'ouverture et au retour sur la page ; pas de bouton « Actualiser » ni de geste maison (le tirer-pour-rafraîchir natif du navigateur recharge la page). Un rafraîchissement automatique est reporté : il change la règle ✅ « pas de temps réel en V1 » (README §2 et §4) et doit être tranché avant d'être fait.

**Critères d'acceptation**
- [ ] Décision : rafraîchissement automatique (polling) ou attente du flux serveur (SSE), et intervalle.
- [ ] Si polling : `refetchInterval` sur `useLeaderboard`, arrêté quand la page est cachée (`refetchIntervalInBackground: false`).
- [ ] Un rafraîchissement automatique raté n'affiche pas le bandeau d'erreur à chaque intervalle.
- [ ] README (§2, §4) et `docs/design/design.md` mis à jour avec la nouvelle règle.

**Tests** : rechargement à l'intervalle (horloge simulée), arrêt quand la page est cachée, erreur silencieuse.
**Revue** : `ts-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): refresh automatically while on screen`
**Statut** : Reporté (V1.1), à valider

### SC-WEB-059 · Classement et Mes défis : catégorie Points
`F5` · Story · Phase 5 · Estimation 3 · Dépend de : 056 · Backend : damchi/sport-challenge-api#255 (SC-API-136)

Spec (dépôt backend) : `docs/superpowers/specs/2026-11-20-categories-a-la-carte-design.md`

**Contexte** : le classement Points montre les points acquis (semaines verrouillées) et, à part, les points provisoires de la semaine en cours ; le rang porte sur les points acquis seuls.

**Critères d'acceptation**
- [ ] Classement : catégorie Points avec rang, points acquis et points provisoires (par exemple « 43 pts + 12 provisoires ») ; rien de provisoire une fois le challenge terminé et figé.
- [ ] Détail du challenge : critères, barème et durée minimale de la catégorie.
- [ ] « Mes défis » : rang dans la catégorie Points et points provisoires.
- [ ] Textes en français et en anglais ; explication courte de l'attribution des points (quand ils deviennent acquis : 7 h, heure locale du challenge, le premier jour de la semaine suivante).

**Tests** : rendu avec et sans points provisoires, ex aequo, challenge terminé.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): show the points category`
**Statut** : À faire

### SC-WEB-063 · Élimination : run_meters devient distance_meters
`F5` · Task · Phase 5 · Estimation 1 · Backend : damchi/sport-challenge-api#259 (SC-API-137), PR damchi/sport-challenge-api#266

**Contexte** : l'élimination se joue sur le sport de référence du challenge, pas toujours la course. Le contrat renomme donc `EliminationProgress.run_meters` en `distance_meters` (même valeur : la distance déjà parcourue dans le sport de référence pendant la semaine en cours ; 0 si éliminé ou hors des semaines). **Changement cassant** : dès le déploiement du backend, `run_meters` n'est plus renvoyé.

Concerne le classement (`GET /challenges/{id}/leaderboard`) et « Mes défis » (rangs du participant), partout où `EliminationProgress` apparaît.

**Critères d'acceptation**
- [ ] Contrat régénéré (`openapi/`, `src/api/generated/schema.ts`) une fois la PR backend fusionnée ; plus aucune référence à `run_meters`.
- [ ] Classement et « Mes défis » lisent `distance_meters` ; affichage inchangé.
- [ ] Mocks (`src/mocks/handlers.ts`) mis à jour.

**Tests** : rendu de la progression d'élimination avec `distance_meters`.
**Revue** : `ts-reviewer`.
**Commit** : `refactor(leaderboard): read distance_meters in the elimination progress`
**Statut** : À faire


### SC-WEB-098 · Classement, page du défi et Mes défis : catégorie D+ cumulé
`F5` · Story · Phase 9 · Estimation 2 · Dépend de : 097 · Backend : damchi/sport-challenge-api#309 (SC-API-169), bloquant

**Contexte** : la catégorie D+ cumulé s'affiche partout où les autres catégories s'affichent.

**Critères d'acceptation**
- [ ] Classement : podium et liste de la catégorie D+ cumulé, valeur en mètres (« 1 250 m D+ »), ex aequo (1, 1, 3), abandons « a abandonné » sans rang ; résultats figés une fois le défi terminé.
- [ ] Page du défi (`CategoryParams`) : la catégorie apparaît avec son explication (tous sports avec D+, mètres réels).
- [ ] « Mes défis » (`MyStandings`) et carte du défi : rang dans la catégorie D+ cumulé.
- [ ] Textes FR/EN ; respect des maquettes de la page d'un défi et de l'accueil.

**Tests** : rendu avec et sans D+, ex aequo, défi terminé, défi sans la catégorie (rien d'affiché).
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): show the cumulative elevation category`
**Statut** : À faire

### SC-WEB-099 · Grand prix : critère « D+ de la semaine »
`F5` · Story · Phase 9 · Estimation 2 · Dépend de : 058, 059 · Backend : damchi/sport-challenge-api#310 (SC-API-170), bloquant · règles : damchi/sport-challenge-api#308 (SC-API-168)

**Contexte** : quatrième critère du Grand prix (catégorie Points) : **D+ de la semaine**. Chaque semaine, mini-classement sur le D+ cumulé de la semaine, points au top 5 ou au top 10 comme les autres critères ; un D+ nul ne marque pas.

**Critères d'acceptation**
- [ ] Création : critère « D+ de la semaine » à cocher avec les trois autres (au moins un) ; envoyé comme `weekly_elevation` ; récapitulatif à jour.
- [ ] Page du défi : le critère apparaît dans les réglages du Grand prix.
- [ ] Explication courte du critère (FR/EN) là où les critères sont expliqués.
- [ ] Classement et « Mes défis » inchangés (les points restent un total).

**Tests** : cocher/décocher, requête envoyée, au moins un critère, affichage des réglages, FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): add the weekly elevation criterion to the grand prix`
**Statut** : À faire

### SC-WEB-102 · Classement : podium toujours visible, puis liste paginée
`F5` · Story · Phase 9 · Estimation 3 · Dépend de : 100 · Backend : damchi/sport-challenge-api#312 (SC-API-171), bloquant

**Contexte** : décision du propriétaire du produit du 2026-11-23 : dans l'onglet **Classement** d'un défi, le **podium (top 3) est toujours visible**, puis vient la liste, avec le choix 10 / 50 / Tout.

**Critères d'acceptation**
- [ ] Podium toujours affiché en entier, ex aequo compris, quel que soit le choix.
- [ ] La liste après le podium suit le choix 10 / 50 / Tout (composant de SC-WEB-100), catégorie par catégorie, avec « Charger plus » (`category`, `limit`, `cursor`).
- [ ] Les abandons restent en fin de liste ; changer de catégorie garde le choix.
- [ ] Classement figé d'un défi terminé : même affichage.
- [ ] Ma ligne toujours visible (décision du 2026-11-23) : si elle n'est ni dans le podium ni dans la partie chargée, elle s'affiche à part, mise en évidence, avec son rang (champ `me`) ; pas de doublon une fois chargée la page qui la contient.

**Tests** : ma ligne (dans le podium, dans la page, hors de la page, non participant), podium avec ex aequo au 3ᵉ rang, pages successives, « Tout », défi terminé, erreur de « Charger plus » (MSW), FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(leaderboard): show the podium then a paginated list`
**Statut** : À faire
---

# F6 — Activités

### SC-WEB-034 · Formulaire de saisie d'activité
`F6` · Story · Phase 6 · Estimation 5 · Dépend de : 012, 020 · Backend : `GET /sports` (SC-API-025), `POST /activities` (SC-API-044)

**Critères d'acceptation**
- [ ] Route `/activities/new` ; sport choisi dans le catalogue de l'API ; option « Autre (préciser) » avec un libellé libre de 2 à 40 caractères, affiché comme du texte.
- [ ] Schéma de saisie d'activité dans `src/domain/schemas` (créé ici).
- [ ] Date et heure de début (champs natifs, jamais dans le futur) ; durée (heures, minutes, secondes) toujours obligatoire.
- [ ] **Distance** : champ affiché et obligatoire seulement si le sport produit des km ; absent pour le yoga ; **facultatif** pour le sport « autre » (D9).
- [ ] **Jamais de champ vitesse ni allure** : l'interface affiche celle que l'API calcule.
- [ ] Clé d'idempotence générée à l'ouverture du formulaire et renvoyée à chaque tentative.
- [ ] Bouton désactivé pendant l'envoi ; erreurs traduites : `week_locked`, `activity_overlap`, `distance_required`, `distance_not_allowed`, `profile_incomplete`.

**Tests** : chaque règle de champ, sport « autre », double envoi, chaque erreur.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(activities): add activity entry form`
**Statut** : À faire

### SC-WEB-035 · Retour après enregistrement et mise à jour du cache
`F6` · Story · Phase 6 · Estimation 2 · Dépend de : 034 · Backend : SC-API-044

**Critères d'acceptation**
- [ ] Message de succès : « Cette activité compte dans N challenge(s) », avec la liste (champ du serveur).
- [ ] Si `contributions` est vide (aucun challenge en cours ne contient l'activité), succès quand même : « Activité enregistrée ; elle ne compte encore dans aucun challenge » (elle comptera dans un challenge rejoint plus tard dont la fenêtre la contient). Jamais présenté comme une erreur.
- [ ] Invalidation des classements, des activités et des challenges concernés.
- [ ] Lien direct vers le classement du challenge concerné.

**Tests** : message avec un et plusieurs challenges, invalidation.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(activities): show affected challenges and refresh data after recording`
**Statut** : À faire

### SC-WEB-036 · Mes activités : liste, modification, suppression, verrouillage
`F6` · Story · Phase 6 · Estimation 5 · Dépend de : 034 · Backend : `GET /me/activities` (SC-API-046), `PATCH` et `DELETE /activities/{id}` (SC-API-045)

**Critères d'acceptation**
- [ ] Liste paginée : sport (ou libellé « autre »), date, durée, distance, vitesse calculée par l'API, mention « manuelle ».
- [ ] Modification et suppression avec confirmation, **seulement** si l'activité n'est pas verrouillée (champ `locked` du serveur).
- [ ] Activité verrouillée : lecture seule, avec explication (« la semaine est terminée dans un de vos challenges »), aucun bouton d'action.
- [ ] Erreur `week_locked` traduite si le serveur refuse malgré tout.

**Tests** : verrouillée ou non, modification, suppression, pagination.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(activities): add own activities list with edit and delete`
**Statut** : À faire

### SC-WEB-037 · Activités d'un participant (lecture seule)
`F6` · Story · Phase 6 · Estimation 3 · Dépend de : 029, 036 · Backend : `GET /challenges/{id}/participants/{userId}/activities` (SC-API-046)

**Critères d'acceptation**
- [ ] Accessible depuis le classement et la liste des participants, réservé aux participants du challenge et aux créateurs.
- [ ] Liste en lecture seule des activités de la fenêtre du challenge, avec la mention « manuelle ».
- [ ] 404 : message sans révéler l'existence (non-participant d'un challenge public ou privé).

**Tests** : accès autorisé, 404, pagination.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`, `spec-guardian`.
**Commit** : `feat(activities): add read-only participant activities view`
**Statut** : À faire

### SC-WEB-060 · Variante « danger » de la boîte de confirmation
`F6` · Story · Phase 6 · Estimation 1 · Dépend de : 036 · Backend : aucun

**Contexte** : relecture UX de SC-WEB-036 (PR #89). `ConfirmDialog` donne au bouton de confirmation le style principal (`--color-accent`) quelle que soit l'action. Une action définitive (supprimer une activité, abandonner un défi) ressemble ainsi à une action ordinaire. `docs/design/design.md` n'a pas de jeton ni de style de bouton « danger » : la couleur est à décider avant de coder.

**Critères d'acceptation**
- [ ] Décision de design : jeton(s) de l'action destructive (clair et sombre, contraste AA) ajoutés à `docs/design/design.md` (couleurs et boutons).
- [ ] `ConfirmDialog` accepte une variante `danger` pour le bouton de confirmation ; la variante par défaut ne change pas.
- [ ] La suppression d'une activité (`ActivityItem`) et l'abandon d'un défi (`ChallengeParticipation`) utilisent la variante `danger` ; la confirmation de sortie de l'assistant de création est à trancher avec la décision.
- [ ] Le focus initial reste sur « Annuler » ; l'action n'est jamais signalée par la couleur seule (libellé explicite).

**Tests** : rendu des deux variantes, focus initial sur « Annuler » conservé.
**Revue** : `ux-reviewer`, `ts-reviewer`.
**Commit** : `feat(ui): add a danger variant to the confirmation dialog`
**Statut** : À valider

### SC-WEB-076 · Mes activités : résumé de la semaine, filtres par sport et totaux
`F6` · Story · Phase 9 · Estimation 3 · Dépend de : 075 · Backend : damchi/sport-challenge-api#282 (SC-API-147) : filtre `sport` de `/me/activities`, `/me/activities/summary`, `/me/activities/weeks`. **Bloquant** jusqu'à sa fusion, puis `pnpm api:sync` et `pnpm api:generate`.

**Contexte** : suite de SC-WEB-075 pour les maquettes `Activites.png` / `WebActivites.png` : les parties qui demandent des totaux du serveur.

**À faire**
- **Carte « Cette semaine · 17 – 23 nov. »** sous l'en-tête : séances, durée (« 1 h 10 de mouvement »), distance (« 32 km parcourus ») ; barres des 7 jours **L M M J V S D** (hauteur selon la durée du jour, jour courant en gras) ; en web, chiffres à gauche et barres à droite.
- **Filtres par sport** : puces « Tous 6 », « Course 4 »… (ordre et nombres du serveur), une seule sélectionnée, groupe accessible ; la liste et les totaux par semaine suivent le filtre.
- **Totaux par semaine** à côté du titre de chaque groupe (« 4 séances · 2 h 36 · 26 km »), sous le titre en mobile, à droite en web.
- `tz` envoyé = fuseau de saisie des activités.

**Critères d'acceptation**
- [ ] Données uniquement par les nouvelles routes (aucun total calculé côté client).
- [ ] Carte de la semaine, filtres et totaux conformes aux maquettes, clair et sombre, FR/EN (pluriels « séance »/« séances »).
- [ ] États chargement, erreur avec réessai, vide (semaine sans activité, filtre sans résultat).
- [ ] Puces en groupe radio accessible ; barres avec un texte accessible (durée de chaque jour).

**Tests** : MSW pour les trois routes, filtre appliqué à la liste et aux totaux, semaine vide, pluriels, erreur.
**Revue** : `ux-reviewer`, `spec-guardian`, `ts-reviewer`.
**Commit** : `feat(activities): show my weekly totals and sport filters`
**Statut** : À faire

### SC-WEB-080 · Saisie du dénivelé positif dans le formulaire d'activité
`F6` · Story · Phase 9 · Estimation 2 · Dépend de : 074 · Backend : SC-API-149 (damchi/sport-challenge-api#286)

**Contexte** : on veut saisir le dénivelé positif d'une activité dans le formulaire d'ajout et de modification.

**Décisions du propriétaire du produit du 2026-11-23** : le dénivelé positif (D+) est **facultatif**, saisi en mètres, seulement pour les sports où le catalogue l'autorise (`Sport.elevation_allowed` : course, marche, randonnée, vélo, roller, ski de fond, « autre » avec distance) et seulement si l'activité a une distance. **Affichage seul** : il ne compte dans aucun classement. Remplacé le même jour par SC-API-168 (README backend §2.3) : le D+ compte pour la catégorie D+ cumulé (SC-WEB-097, SC-WEB-098) et le critère « D+ de la semaine » du Grand prix (SC-WEB-099), et pour rien d'autre.

**Contrat** (SC-API-149) : `Sport.elevation_allowed` ; `ActivityCreate.elevation_gain_meters` (entier de 0 à 20 000, facultatif, non nullable : en modification, l'omettre le retire) ; erreur `elevation_not_allowed` (422).

**Critères d'acceptation**
- [ ] Champ « Dénivelé positif (m) » facultatif, affiché seulement si le sport l'autorise **et** qu'une distance est saisie ; masqué et vidé sinon (changement de sport, distance effacée).
- [ ] Pré-rempli en modification ; vider le champ omet `elevation_gain_meters`, ce qui retire le D+ (le contrat n'accepte pas `null`).
- [ ] Validation côté client (entier ≥ 0, borne du contrat) ; erreurs du serveur traduites d'après le code.
- [ ] Respect des maquettes du formulaire (SC-WEB-074) et du verrouillage des semaines existant.

**Tests** : affichage selon le sport et la distance, envoi avec/sans D+, modification, erreur `elevation_not_allowed` (MSW), FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(activities): enter the elevation gain`
**Statut** : À faire

### SC-WEB-081 · Dénivelé positif dans la liste et le détail des activités
`F6` · Story · Phase 9 · Estimation 1 · Dépend de : 080 · Backend : SC-API-149 (damchi/sport-challenge-api#286)

**Contexte** : le D+ saisi doit apparaître dans la liste et le détail des activités.

**Décisions du propriétaire du produit du 2026-11-23** : le dénivelé positif (D+) est **facultatif**, saisi en mètres, seulement pour les sports où le catalogue l'autorise (`Sport.elevation_allowed` : course, marche, randonnée, vélo, roller, ski de fond, « autre » avec distance) et seulement si l'activité a une distance. **Affichage seul** : il ne compte dans aucun classement. Remplacé le même jour par SC-API-168 (README backend §2.3) : le D+ compte pour la catégorie D+ cumulé (SC-WEB-097, SC-WEB-098) et le critère « D+ de la semaine » du Grand prix (SC-WEB-099), et pour rien d'autre.

**Contrat** (SC-API-149) : `Activity.elevation_gain_meters` (null = non saisi).

**Critères d'acceptation**
- [ ] « Mes activités » (SC-WEB-075) et onglet Activités d'un défi (SC-WEB-071) : D+ affiché à côté de la distance (ex. « ↗ 450 m »), nombres formatés selon la langue.
- [ ] Rien d'affiché quand `elevation_gain_meters` est null (pas de « 0 m » inventé) ; 0 saisi s'affiche « 0 m ».

**Tests** : rendu avec MSW (null, 0, valeur), FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(activities): show the elevation gain`
**Statut** : À faire

### SC-WEB-082 · Dénivelé positif cumulé dans les totaux de la semaine
`F6` · Story · Phase 9 · Estimation 1 · Dépend de : 076 · Backend : SC-API-150 (damchi/sport-challenge-api#287)

**Contexte** : les totaux de la semaine de « Mes activités » affichent séances, durée et distance ; on y ajoute le **D+ cumulé**.

**Décisions du propriétaire du produit du 2026-11-23** : le dénivelé positif (D+) est **facultatif**, saisi en mètres, seulement pour les sports où le catalogue l'autorise (`Sport.elevation_allowed` : course, marche, randonnée, vélo, roller, ski de fond, « autre » avec distance) et seulement si l'activité a une distance. **Affichage seul** : il ne compte dans aucun classement. Remplacé le même jour par SC-API-168 (README backend §2.3) : le D+ compte pour la catégorie D+ cumulé (SC-WEB-097, SC-WEB-098) et le critère « D+ de la semaine » du Grand prix (SC-WEB-099), et pour rien d'autre.

**Contrat** (SC-API-150) : `ActivityWeek.elevation_gain_meters` et `CurrentActivityWeek.elevation_gain_meters` (entiers requis, 0 sans D+).

**Critères d'acceptation**
- [ ] D+ cumulé dans le résumé de la semaine en cours et dans les totaux par semaine, nombres formatés selon la langue.
- [ ] Valeur fournie par le serveur (aucune somme côté client).

**Tests** : rendu avec MSW (0, valeur), FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(activities): show the weekly elevation gain`
**Statut** : À faire


### SC-WEB-071 · Onglet Activités de la page d'un défi
`F6` · Story · Phase 9 · Estimation 3 · Dépend de : 024, 037 · Backend : route à créer, demandée dans damchi/sport-challenge-api#274 (SC-API-143) ; aujourd'hui seulement `GET /challenges/{id}/participants/{userId}/activities` et `GET /me/activities`

**Constat** : l'onglet **Activités** de la page d'un défi (`/challenges/:challengeId/activities`) affiche « Cette section arrive bientôt. » (`TabPending`, route `pages.pending` dans `src/routes/routes.tsx`). SC-WEB-024 a créé les trois onglets, mais aucun ticket ne remplit celui-ci : SC-WEB-036 couvre « Mes activités » (`/activities`, tous défis confondus) et SC-WEB-037 les activités d'**un** participant (depuis le classement ou les participants).

**Décision du 2026-11-21** : l'onglet liste **toutes les activités de tous les participants** du défi (fil du défi).

**Contrat** : manque une route qui liste les activités de tous les participants d'un défi (ex. `GET /challenges/{id}/activities`, paginée, activités de la fenêtre du défi, avec l'auteur de chaque activité, mêmes droits que SC-API-046). Demandée dans damchi/sport-challenge-api#274 (SC-API-143), plutôt que d'agréger les participants côté client. **Bloquant** jusqu'à sa fusion, puis `pnpm api:sync` et `pnpm api:generate`.

**Décisions du 2026-11-21** (réponses du propriétaire du produit)
1. Ordre du fil : les plus récentes d'abord.
2. Les activités d'un participant qui a abandonné **restent** dans le fil.
3. Un visiteur non participant d'un défi public **ne voit pas** l'onglet Activités.
4. Les activités du fil **ne sont pas cliquables** (ni l'activité, ni son auteur).

**Critères d'acceptation** (à préciser après les décisions)
- [ ] L'onglet Activités n'affiche plus « Cette section arrive bientôt. » ; `TabPending` et la clé `challengeDetail.tabs.pending` supprimés s'ils ne servent plus.
- [ ] Fil des activités de tous les participants, avec l'auteur (avatar à initiales, nom) de chacune, dans la fenêtre du défi, dates dans le fuseau du défi (fuseau nommé s'il diffère), distances en km et durées formatées selon la langue, mention « manuelle ».
- [ ] Fil trié des plus récentes aux plus anciennes (ordre du serveur), activités des participants qui ont abandonné comprises.
- [ ] Onglet Activités masqué pour un visiteur non participant (défi public) ; droits identiques à SC-WEB-037 : 404 sans révéler l'existence pour un non-autorisé.
- [ ] Aucun élément du fil n'est cliquable (pas de lien vers l'activité ni vers son auteur).
- [ ] États chargement, erreur avec réessai, vide, connexion requise ; textes FR/EN ; zones tactiles ≥ 44 px ; clair et sombre.

**Tests** : rendu de la liste avec MSW (auteur de chaque activité, participant qui a abandonné, aucun lien), onglet masqué pour un visiteur, pagination, vide, erreur, 404, fuseau différent.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`, `security-reviewer`.
**Commit** : `feat(challenges): fill the challenge activities tab`
**Statut** : À faire

### SC-WEB-074 · Formulaire d'ajout d'activité conforme aux maquettes web et mobile
`F6` · Story · Phase 9 · Estimation 5 · Dépend de : 034, 036 · Backend : aucun (voir « Contrat »)

**Contexte** : le formulaire de saisie d'activité (`/activities/new`, `ActivityForm` / `ActivityFormFields`) ne ressemble pas aux maquettes `docs/design/maquettes/AjoutActivite.png` (mobile, 360 px) et `WebAjoutActivite.png` (web, 1280 px) : sport dans une liste déroulante, date et heure dans un seul champ, pas de résumé.

**Mise en page cible**
- **Cadre mobile** : en-tête « ‹ Ajouter une activité » ; bouton « Enregistrer l'activité » collé en bas de l'écran ; carte « Résumé » sous les champs ; pas de bouton « Annuler ».
- **Quitter** (‹ en mobile, « ‹ Mes activités » et « Annuler » en web) : avertissement de saisie perdue quand le formulaire a été modifié, comme la création de défi.
- **Cadre web** : lien « ‹ Mes activités », titre « Ajouter une activité » ; formulaire dans une carte, pied de carte « Enregistrer l'activité » + « Annuler » ; colonne de droite « Résumé » avec la phrase « Après l'enregistrement, tu verras ce que l'activité apporte à chacun de tes défis. »
- **Sport** : grille de puces (3 colonnes en mobile, 5 en web), une seule sélectionnée (bordure et fond d'accent), dans **l'ordre de la maquette** : Course, Vélo, Marche, Randonnée, Natation, Aviron, Roller, Ski de fond, Yoga, Escalade, Musculation, puis les éventuels autres sports du catalogue, « Autre » en dernier (fait apparaître le libellé libre).
- **Début** : deux champs côte à côte « Date » et « Heure » ; aide sous les champs : fuseau nommé (« Heure de l'Est ») + « Ni le début ni la fin ne peuvent être dans le futur. »
- **Durée** : trois champs h / min / s avec l'unité en suffixe dans le champ ; aide « Obligatoire, 24 h au plus. »
- **Distance** : titre avec mention « obligatoire pour ce sport » (ou « facultative » pour « Autre ») ; champ suffixé « km » ; absent pour un sport sans distance (comportement actuel).
- **Résumé** : lignes libellé / valeur — Sport, Début (« samedi 21 nov. à 7 h 30 », dans le fuseau de saisie), Durée, Distance ; **pas d'allure ni de vitesse** (rien n'est calculé côté client avant l'enregistrement) ; se met à jour pendant la saisie. Texte web : « Après l'enregistrement, tu verras ce que l'activité apporte à chacun de tes défis. »
- **Page de modification** (`ActivityEdit`, mêmes champs) : même mise en page (titre « Modifier l'activité », retour vers « Mes activités »).
- **Liste des activités** (`ActivityCard`) : l'allure (`pace_seconds_per_km`) s'ajoute à la vitesse (`speed_mps`), toutes deux fournies par l'API.

**Décisions du propriétaire (2026-11-22)**
1. Pas d'allure dans le résumé avant enregistrement.
2. Liste des activités : allure **et** vitesse, telles que l'API les donne (`pace_seconds_per_km`, `speed_mps`), sans recalcul.
3. Puces de sport dans l'ordre de la maquette.
4. La page de modification prend la même mise en page.
5. Avertissement de saisie perdue en quittant le formulaire.

**Contrat** : la requête de création ne change pas (clé d'idempotence, champs, erreurs rattachées aux champs).

**Critères d'acceptation**
- [ ] Mise en page mobile et web conforme aux deux maquettes, jetons uniquement, clair et sombre.
- [ ] Comportement inchangé : fuseau de saisie (décision du 2026-11-20), validation, distance selon le sport, erreurs serveur sur les champs, idempotence, écran « enregistrée » avec les apports par défi.
- [ ] Résumé mis à jour pendant la saisie, sans allure, dates dans le fuseau de saisie, distances en km selon la langue.
- [ ] Modification d'une activité dans la même mise en page ; avertissement en quittant un formulaire modifié.
- [ ] Carte d'activité : allure (min/km) et vitesse (km/h) quand l'API donne une vitesse.
- [ ] README §2 Activités : allure affichée en plus de la vitesse, toutes deux issues de l'API.
- [ ] `docs/design/design.md` (§ Écrans de référence) complété pour l'écran d'ajout d'activité.
- [ ] Tous les textes en FR/EN.
- [ ] Zones tactiles ≥ 44 px ; puces de sport en groupe radio accessible au clavier et au lecteur d'écran (rôle, état, libellé) ; la sélection n'est jamais donnée par la couleur seule.

**Tests** : ordre des puces, choix d'un sport par puce (et « Autre » avec libellé), avertissement en quittant, formatage de l'allure (FR/EN), date + heure lues dans le fuseau (date injectée), résumé selon la saisie, distance masquée pour un sport sans km, requête envoyée inchangée (MSW) ; e2e de saisie d'activité mis à jour.
**Revue** : `ux-reviewer`, `spec-guardian`, `ts-reviewer`.
**Commit** : `feat(activities): lay out the activity form like the mockups`
**Statut** : À faire

### SC-WEB-075 · Mes activités conforme aux maquettes web et mobile
`F6` · Story · Phase 9 · Estimation 5 · Dépend de : 036, 074 · Backend : aucun (les totaux, le résumé de la semaine et les filtres sont dans SC-WEB-076, bloqué par damchi/sport-challenge-api#282)

**Contexte** : la page « Mes activités » (`/activities`, `ActivitiesPage`, `ActivityList`, `ActivityItem`) ne ressemble pas aux maquettes `docs/design/maquettes/Activites.png` (mobile) et `WebActivites.png` (web) : tuile « Ajouter une activité » en pointillés, grille de cartes, boutons « Modifier » / « Supprimer » visibles, pas de regroupement par semaine.

**Mise en page cible**
- **En-tête** : titre « Mes activités » et bouton principal « + Ajouter » (mobile) / « + Ajouter une activité » (web) à droite ; **la tuile en pointillés disparaît** (remplace la décision du 2026-11-20).
- **Groupes par semaine**, des plus récentes aux plus anciennes : titre « Cette semaine », « Semaine dernière », sinon « Semaine du 9 nov. », suivi des dates « · 17 – 23 nov. ». Semaine **du lundi au dimanche**, dans le fuseau de saisie des activités (décision du 2026-11-20). Les activités d'une semaine sont dans une seule carte, séparées par un filet. Une semaine coupée par la pagination se complète au chargement suivant.
- **Activité** : pastille d'icône du sport (Lucide, pas d'emoji : `design.md`), sport, début (« Aujourd'hui à 8 h 05 », « Hier à … », sinon « ven. 20 nov. à 12 h »), « Compte pour : Défi d'automne · Les ruelles du Plateau » (titres des `contributions`), « (temps seulement) » quand l'activité n'a pas de distance (elle n'apporte alors que du temps) ; chiffres Durée, Distance (« — » sans distance), Allure (min/km) et Vitesse (km/h) quand l'API les donne (décision SC-WEB-074 conservée : les deux, aucune règle par sport). Mention « manuelle » conservée.
- **Actions** : activité non verrouillée → bouton « … » (44 px, libellé accessible) ouvrant un menu « Modifier » / « Supprimer » (même confirmation qu'aujourd'hui). Activité verrouillée (`locked`) → cadenas seul en mobile, pastille « 🔒 Semaine jugée » en web, avec le même texte accessible.
- **Mise en page web** : une ligne par activité (icône, textes, trois chiffres en colonnes, action à droite).
- **Pied de page** : « Une activité se modifie ou se supprime tant que sa semaine n'est pas jugée dans tes défis. »

**Décisions du propriétaire (2026-11-22)**
1. Bouton « Ajouter » de la maquette à la place de la tuile en pointillés.
2. Semaine du lundi au dimanche, fuseau de saisie.
3. Allure **et** vitesse, comme SC-WEB-074 (la maquette n'en montre qu'une).
4. Résumé de la semaine, filtres par sport et totaux par semaine : demandés au backend (#282), ticket SC-WEB-076.

**Critères d'acceptation**
- [ ] Mise en page mobile et web conforme aux maquettes (sans résumé, filtres ni totaux), jetons uniquement, clair et sombre.
- [ ] Regroupement par semaine (fonction pure de `src/domain`, testée, date injectée), titres relatifs, dates dans le fuseau de saisie, fuseau nommé s'il diffère de l'appareil.
- [ ] Menu « … » accessible (clavier, Échap, focus rendu) ; modification et suppression inchangées (confirmation, erreurs, `week_locked`, annonce « Activité supprimée »).
- [ ] Verrouillage d'après `locked` uniquement ; « Compte pour » d'après `contributions` uniquement.
- [ ] Bouton d'ajout dans l'en-tête ; tuile `AddActivityLink` et ses clés supprimées si elles ne servent plus ; `design.md` (Boutons, Écrans de référence) et README mis à jour.
- [ ] États chargement, erreur avec réessai, vide, connexion requise ; textes FR/EN ; zones tactiles ≥ 44 px.

**Tests** : regroupement par semaine (lundi, changement d'heure, fuseau), titres « Cette semaine » / « Semaine dernière » / « Semaine du … », « Aujourd'hui » / « Hier », « Compte pour » et « temps seulement », menu « … » (modifier, supprimer), activité verrouillée, pagination qui complète une semaine ; e2e de saisie d'activité mis à jour.
**Revue** : `ux-reviewer`, `spec-guardian`, `ts-reviewer`.
**Commit** : `feat(activities): lay out my activities like the mockups`
**Statut** : À faire

### SC-WEB-101 · Choix « 10 / 50 / Tout » : listes d'activités
`F6` · Story · Phase 9 · Estimation 2 · Dépend de : 100 · Backend : aucun changement (listes déjà paginées par curseur)

**Contexte** : le choix « 10 / 50 / Tout » (SC-WEB-100) s'applique aussi aux listes d'activités.

**Critères d'acceptation**
- [ ] Page **Activités** (`ActivityList`, avec le filtre de sport) : choix 10 / 50 / Tout ; les totaux de la semaine (`useWeekTotals`) restent justes quelle que soit la taille choisie.
- [ ] Onglet **Activités** d'un défi (`ChallengeActivities`) et activités d'un participant (`ParticipantActivities`) : choix 10 / 50 / Tout.
- [ ] Les chargements internes qui parcourent toutes les pages (`ActivityEdit`, `useActivityTimeZone`) ne dépendent pas du choix affiché.

**Tests** : `limit` envoyé par liste, « Tout », filtre de sport combiné, modification d'une activité au-delà de la 1re page, FR/EN.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(activities): choose to show 10, 50 or all activities`
**Statut** : À faire

### SC-WEB-103 · Cadenas « Semaine jugée » étiré sur téléphone
`F6` · Task · Phase 9 · Estimation 1 · Dépend de : — · Backend : aucun

**Contexte** : dans « Mes activités » (SC-WEB-075), sur téléphone, le cadenas d'une activité dont la semaine est jugée (`ActivityItem.tsx`, `activity.locked`) s'étire sur toute la hauteur de la ligne : une pilule grise verticale à droite au lieu d'un rond de 44 px. Le conteneur de l'action (`flex flex-none justify-end`) est étiré par l'article (`flex flex-wrap`, alignement par défaut `stretch`) et la pilule (`inline-flex`) le suit. Sur grand écran (`lg:items-center`), le rendu est correct. Vu le 2026-11-23 pendant SC-WEB-081.

**Critères d'acceptation**
- [ ] Sur téléphone (360 px), le cadenas garde sa taille (zone de 44 px au moins), sans s'étirer, aligné comme le bouton « … » des activités modifiables.
- [ ] Rendu inchangé sur grand écran (cadenas et libellé « Semaine jugée »).
- [ ] Texte agrandi : la ligne reste lisible, l'action passe dessous comme aujourd'hui.

**Tests** : vérification visuelle mobile et bureau (capture Playwright), clair et sombre.
**Revue** : `ux-reviewer`.
**Commit** : `fix(activities): keep the lock of a judged week at its size`
**Statut** : À faire
---

# F7 — Invitations

### SC-WEB-038 · Créer et partager un lien d'invitation
`F7` · Story · Phase 7 · Estimation 3 · Dépend de : 024 · Backend : `POST /challenges/{id}/invitations` (SC-API-066)

**Critères d'acceptation**
- [ ] Bouton « Inviter » visible pour les créateurs, et pour les participants seulement si `members_can_invite` est vrai (champ du serveur).
- [ ] Génération du lien, copie dans le presse-papiers et partage par le système (API de partage du navigateur quand elle existe).
- [ ] Mention de la date limite du lien (fin de la semaine 1).
- [ ] Le lien ne contient aucune donnée personnelle ; le jeton n'est jamais journalisé.

**Tests** : droits d'affichage, copie, partage indisponible (repli).
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`.
**Commit** : `feat(invitations): add invitation link creation and sharing`
**Statut** : À faire

### SC-WEB-039 · Page d'invitation et acceptation
`F7` · Story · Phase 7 · Estimation 5 · Dépend de : 017, 025, 038, 056 · Backend : `POST /invitations/open` et `POST /invitations/accept`, jeton dans le corps (SC-API-066) ; `participant_count` de `ChallengeDetail` (SC-API-139), arrivé avec le contrat régénéré par SC-WEB-056

> **Remplacé le 2026-11-23 par SC-WEB-107 (#190)** : le lien d'invitation inscrit directement au défi, sans aperçu ni bouton « Accepter » / « Voir le défi » ; plus d'avertissement de visibilité avant de rejoindre par une invitation.

**Critères d'acceptation**
- [ ] `/invite#<jeton>` (jeton dans le fragment, décision du 2026-11-20, README §4.4) : si l'utilisateur n'est pas connecté, connexion puis **retour automatique** sur l'invitation.
- [ ] Aperçu : titre, dates dans le fuseau du challenge, nombre de participants, avertissement de visibilité des activités.
- [ ] « Accepter » rejoint le challenge privé ; erreurs traduites : `invitation_invalid` (inconnue, expirée, révoquée), `registration_closed`, `participation_abandoned`, `profile_incomplete` (puis onboarding et retour).
- [ ] Le jeton est validé (forme) avant tout appel ; aucune action sensible sans confirmation.

**Tests** : parcours connecté et non connecté, chaque erreur, retour après onboarding.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`, `spec-guardian`.
**Commit** : `feat(invitations): add invitation page and acceptance flow`
**Statut** : À faire

### SC-WEB-070 · Retour arrière après « Voir le défi » depuis une invitation : page d'erreur
`F7` · Bug · Phase 7 · Estimation 2 · Dépend de : 039, 067 · Backend : aucun

> **Remplacé le 2026-11-23 par SC-WEB-107 (#190)** : le lien d'invitation inscrit directement au défi, sans aperçu ni bouton « Accepter » / « Voir le défi » ; plus d'avertissement de visibilité avant de rejoindre par une invitation.

**Constat** : un nouvel utilisateur ouvre un lien d'invitation (`/invite#<jeton>`), se connecte (ou crée son compte), fait son onboarding et revient sur l'invitation (« Rejoindre » / « Voir le défi »). S'il touche **« Voir le défi »** puis la **flèche retour du navigateur**, il arrive sur une page d'erreur au lieu de revenir à l'invitation.

**Reproduction**
1. Déconnecté, ouvrir un lien d'invitation valide.
2. Se connecter avec un compte neuf, terminer l'onboarding.
3. Sur l'invitation, toucher « Voir le défi ».
4. Flèche retour du navigateur → page d'erreur.

**Piste (à confirmer en reproduisant)** : chaque étape interne remplace l'entrée d'historique (`/callback` → `/invite` dans `App.tsx` ; `ProfileGate` vers `/onboarding` puis retour ; lien « Voir le défi » en `replace` dans `InvitationView.tsx`). L'entrée précédant la page du défi est donc la page de connexion **Auth0** (`/u/login?state=…`), dont la transaction est déjà consommée : Auth0 affiche une erreur. À vérifier : quelle page d'erreur exactement (Auth0 ou celle de l'app), et si le même cas existe avec « Rejoindre » (aussi en `replace`) ou sans onboarding.

**Critères d'acceptation**
- [ ] Après invitation → connexion → onboarding → « Voir le défi », la flèche retour n'affiche aucune page d'erreur (ni Auth0 ni app).
- [ ] Décision du 2026-11-21 : depuis la page du défi ouverte par « Voir le défi », la flèche retour **revient à l'invitation** (`/invite#<jeton>`), qui permet encore de rejoindre. Après « Rejoindre », le jeton quitte toujours l'historique (SC-WEB-039, inchangé).
- [ ] Même vérification pour « Rejoindre » et pour un utilisateur déjà connecté / déjà onboardé (pas de régression).
- [ ] Les entrées d'historique de la connexion (`/callback`, pages Auth0) ne sont plus atteignables par le retour, ou y mènent sans erreur.

**Tests** : `InvitationView.test.tsx` (« Voir le défi » ajoute une entrée d'historique : le retour rouvre l'invitation) ; e2e Playwright du parcours d'invitation avec retour arrière si la connexion simulée le permet.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer` (historique et jeton d'invitation).
**Commit** : `fix(invitations): keep the browser back button off the sign-in pages`
**Statut** : À faire

---

# F8 — Profil et compte

### SC-WEB-040 · Page profil
`F8` · Story · Phase 8 · Estimation 3 · Dépend de : 018 · Backend : `GET` et `PATCH /me` (SC-API-021)

**Critères d'acceptation**
- [ ] Route `/me` : pseudo, langue, thème, avatar à initiales.
- [ ] Modification du pseudo (mêmes règles et mêmes erreurs que l'onboarding) et de la langue (appliquée tout de suite).
- [ ] Lien vers « Mes activités ».
- [ ] Déconnexion.

**Tests** : modification valide et invalide, changement de langue.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(profile): add profile page`
**Statut** : À faire

### SC-WEB-053 · Nom, prénom et e-mail : onboarding et profil
`F8` · Story · Phase 8 · Estimation 3 · Dépend de : 018, 040 · Backend : `GET` et `PATCH /me` : prénom, nom et e-mail (SC-API-116) ; pseudo facultatif, retiré par `pseudo: null` (SC-API-118)

**Origine des données**
- **E-mail** : vient du claim `email` du jeton Auth0 ; le backend le lit et le renvoie dans `GET /me`. Il n'est ni saisi ni modifiable dans l'app, et reste **privé** : seul son titulaire le voit.
- **Prénom et nom** : saisis par l'utilisateur à l'onboarding, modifiables ensuite sur `/me` ; **obligatoires**. Le serveur décide si le profil est complet (`profile_complete`) ; l'app ne recalcule pas cette règle.
- **Pseudo** : **facultatif** ; il peut être choisi, changé ou retiré (onboarding ou `/me`) ; retiré, il est envoyé à `null`. Nom affiché aux autres : le pseudo s'il est renseigné, sinon le prénom et le nom.

**Critères d'acceptation**
- [ ] Onboarding (`/onboarding`) : champs **Prénom** et **Nom** obligatoires, **Pseudo** facultatif (non envoyé s'il est vide), envoyés par `PATCH /me` ; validation en ligne avec un schéma de `src/domain/schemas` reprenant les règles du contrat (longueurs, caractères), messages traduits ; erreurs de l'API traduites par leur code.
- [ ] Un utilisateur déjà inscrit sans prénom ni nom repasse par l'onboarding si `profile_complete` est faux (garde existante `ProfileGate`), avec son pseudo pré-rempli.
- [ ] Page `/me` : prénom et nom modifiables (mêmes règles que l'onboarding, jamais retirés), e-mail en lecture seule, tels que `GET /me` les renvoie ; une valeur absente affiche une mention traduite (« non renseigné »), jamais un champ vide ni une valeur inventée.
- [ ] Page `/me` : pseudo modifiable (mêmes règles et mêmes erreurs que l'onboarding), facultatif ; le vider le retire.
- [ ] Nom affiché d'un utilisateur : le pseudo s'il existe, sinon le prénom et le nom (fonction pure de `src/domain`, initiales de l'avatar comprises) ; l'e-mail n'apparaît que sur la page `/me` de son titulaire.
- [ ] Ni le nom, ni le prénom, ni l'e-mail ne partent dans les journaux, les analytics ou Sentry.
- [ ] Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`).

**Tests** : onboarding (noms vides refusés, pseudo vide non envoyé, valeurs valides envoyées, erreur de l'API), utilisateur existant sans nom renvoyé à l'onboarding, profil (noms modifiés, refusés, e-mail présent et absent, pseudo modifié, pris, retiré), nom affiché (pseudo, sinon prénom et nom).
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`, `spec-guardian`.
**Commit** : `feat(profile): collect name at onboarding and show it with the email`
**Statut** : À faire

### SC-WEB-041 · Suppression de compte
`F8` · Story · Phase 8 · Estimation 3 · Dépend de : 040, 025 · Backend : `DELETE /me` (SC-API-039)

**Critères d'acceptation**
- [ ] Accessible depuis `/me`, avec une **confirmation renforcée** qui explique : abandon de tous les challenges, anonymisation, suppression chez Auth0, irréversibilité.
- [ ] Succès : déconnexion, vidage du cache et des données locales, page de confirmation.
- [ ] Une reconnexion avec le même identifiant n'est pas supposée possible : prévoir le message `account_deleted` si elle se produit.

**Tests** : confirmation, succès, échec réseau.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`.
**Commit** : `feat(profile): add account deletion flow`
**Statut** : À faire

### SC-WEB-042 · Pages légales et consentement (abandonné)
`F8` · Task · Phase 8 · Estimation 0 · Backend : —

**Abandonné le 2026-11-20** : l'app est réservée à un cercle d'amis, sans politique de confidentialité, conditions d'utilisation, pied de page légal ni mécanisme de consentement. L'information utile reste dans l'app : les activités, le prénom et le nom sont visibles des autres participants, ce que l'écran du challenge indique avant de rejoindre un défi public (un lien d'invitation inscrit directement depuis SC-WEB-107). À rouvrir si l'app s'ouvre au-delà de ce cercle (et avant toute analytics produit).

**Statut** : Abandonné

### SC-WEB-078 · Page Profil conforme aux maquettes web et mobile
`F8` · Story · Phase 9 · Estimation 5 · Dépend de : 040, 053 · Backend : aucun pour la mise en page (les chiffres de la carte sont dans #142 SC-WEB-079)

**Contexte** : la page Profil (`/me`, `ProfilePage`) ne ressemble pas aux maquettes `docs/design/maquettes/WebProfil.png` (web) et `Profil.png` (mobile, 360 px). Aujourd'hui : avatar et nom, Identité (prénom et nom avec leur propre bouton, e-mail), formulaire du pseudo séparé, lien « Mes activités », réglages, suppression du compte, l'un sous l'autre.

**Ce que montrent les maquettes**
- **Web** : deux colonnes. À gauche, la carte d'identité ; à droite, les cartes Identité, Préférences, Compte. **Mobile** : les mêmes cartes l'une sous l'autre.
- **Carte d'identité** : grand avatar à initiales, prénom et nom complets, `@pseudo` dessous (s'il existe), puis les chiffres (défis, activités, heures, **#142 SC-WEB-079**, hors de ce ticket), puis la ligne « Mes activités » (icône activité, chevron) vers `/activities`.
- **Identité** (« Ce que les autres participants voient de toi. ») : Prénom et Nom (côte à côte sur web), Pseudo (facultatif) avec préfixe `@` et aide « 3 à 20 caractères… », encart en lecture seule « Adresse courriel » + adresse + « Celle de ta connexion : elle ne se change pas ici. », **un seul** bouton « Enregistrer » pour prénom, nom et pseudo (à droite sur web, pleine largeur sur mobile).
- **Préférences** (« Appliquées tout de suite. ») : Langue (Français / English) et Thème (Système / Clair / Sombre) en contrôles segmentés.
- **Compte** : « Se déconnecter » (icône sortie) et « Supprimer mon compte » (icône corbeille, couleur danger), en lignes.

**Décisions du 2026-11-23**
1. Un seul « Enregistrer » pour prénom, nom et pseudo (un seul `PATCH /me`, pseudo vidé → `pseudo: null`), message unique « Profil enregistré. ».
2. « **Courriel** » partout en français (profil, onboarding, suppression du compte). Thème : « **Système** » / « Clair » / « Sombre ».
3. Adresse absente (`email: null`) : « Non renseigné » dans l'encart.

**Critères d'acceptation**
- [ ] Mise en page web et mobile conforme aux deux maquettes (sans les chiffres), jetons uniquement, clair et sombre.
- [ ] Prénom, nom et pseudo enregistrés ensemble ; validation et erreurs inchangées (`pseudo_taken`, etc. traduits).
- [ ] Langue et thème appliqués tout de suite (comportement actuel conservé) ; déconnexion et suppression du compte inchangées (confirmation, défis bloquants).
- [ ] « Supprimer mon compte » en style danger (jeton existant, voir le bouton danger de `ConfirmDialog`).
- [ ] Textes FR/EN ; zones tactiles ≥ 44 px ; `docs/design/design.md` mis à jour si besoin (fichier local, hors git).

**Tests** : enregistrement groupé (prénom, nom, pseudo ; retrait du pseudo), erreur de pseudo pris, carte d'identité avec et sans pseudo, préférences, déconnexion, suppression.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer` (déconnexion, suppression).
**Commit** : `feat(profile): lay out the profile page like the mockups`
**Statut** : À faire

### SC-WEB-079 · Profil : nombre de défis, d'activités et d'heures
`F8` · Story · Phase 9 · Estimation 2 · Dépend de : 078 · Backend : damchi/sport-challenge-api#284 (SC-API-148), bloquant

**Contexte** : la carte d'identité du profil (maquettes `WebProfil.png`, `Profil.png`) affiche trois chiffres sous le nom : **défis**, **activités**, **heures** (ex. « 3 défis · 18 activités · 14 heures »).

**Contrat**
- **Activités** : `GET /me/activities/summary` donne `total` (toutes mes activités, supprimées exclues). ✔
- **Défis** : aucun champ. Le compter côté client à partir de `GET /challenges?filter=mine` (paginé, et quels statuts comptent ?) dupliquerait une règle : demandé dans damchi/sport-challenge-api#284 (`challenge_count`).
- **Heures** : aucun champ (le résumé ne donne la durée que de la semaine en cours). Demandé dans damchi/sport-challenge-api#284 (`total_duration_seconds` dans `ActivitySummary`).

**Décision du propriétaire du produit du 2026-11-23** : le nombre de défis compte les défis que l'utilisateur a **rejoints**, quel que soit leur statut (à venir, en cours, terminés), **abandonnés compris** ; pas ceux qu'il a seulement créés sans y participer ; pas les défis supprimés.

**Décision du 2026-11-23** : la durée totale s'affiche en **heures et minutes** (ex. « 14 h 30 »), formatée selon la langue, secondes ignorées.

**Critères d'acceptation**
- [ ] Trois chiffres dans la carte d'identité, valeurs fournies par le serveur, nombres formatés selon la langue, au singulier et au pluriel (« 1 défi », « 3 défis »).
- [ ] Chargement (squelette) et erreur sans bloquer le reste du profil.

**Tests** : rendu avec MSW (0, 1, plusieurs), pluriels FR/EN, durée en heures et minutes (0 min, moins d'une heure, heures pile, heures et minutes), erreur du résumé.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(profile): show challenge, activity and hour counts on the profile`
**Statut** : À faire

---

# F9 — Qualité et livraison

### SC-WEB-043 · Tests de bout en bout (Playwright)
`F9` · Task · Phase 9 · Estimation 5 · Dépend de : 039, 036, 031 · Backend : API de staging ou mocks

**Critères d'acceptation**
- [ ] Parcours couverts, sur une taille d'écran de téléphone et de bureau : connexion et onboarding, création d'un challenge, rejoindre par invitation, saisie d'une activité, lecture du classement et des statuts, abandon, suppression de compte.
- [ ] Authentification de test sans passer par le vrai Auth0 (double ou jeton de test), jamais en production.
- [ ] Script `pnpm e2e` ajouté au `package.json`, exécutable en local ; l'étape correspondante est ajoutée à la CI (ticket 005).

**Revue** : `ts-reviewer`, `security-reviewer`.
**Commit** : `test(e2e): add Playwright critical journeys`
**Statut** : À faire

### SC-WEB-044 · Accessibilité
`F9` · Task · Phase 9 · Estimation 3 · Dépend de : 043 · Backend : —

**Critères d'acceptation**
- [ ] Audit automatique (axe) sur les écrans clés, sans violation grave.
- [ ] Parcours complet au clavier ; focus visible ; ordre logique.
- [ ] Texte agrandissable jusqu'à 200 % sans perte de contenu ; contraste conforme dans les deux thèmes.
- [ ] Statuts compréhensibles sans la couleur.

**Revue** : `ux-reviewer`.
**Commit** : `fix(a11y): fix accessibility issues found by audit`
**Statut** : À faire

### SC-WEB-045 · Suivi d'erreurs sans donnée personnelle
`F9` · Task · Phase 9 · Estimation 2 · Backend : —

**Critères d'acceptation**
- [ ] Variable `VITE_SENTRY_DSN` ajoutée à `src/lib/config.ts` et à `.env.example` (publique, non secrète).
- [ ] Sentry (ou équivalent) pour les erreurs de l'interface, sans demande de consentement (app entre amis, SC-WEB-042 abandonné) : c'est le nettoyage ci-dessous qui protège les données.
- [ ] Nettoyage avant envoi : aucun nom, pseudo, e-mail, jeton ni corps de requête ; l'identifiant de requête est conservé.
- [ ] Adresse IP non conservée : `sendDefaultPii` désactivé et option « Prevent Storing of IP Addresses » active sur le projet Sentry.
- [ ] Désactivé en développement ; le DSN est public et non secret.

**Revue** : `security-reviewer`.
**Commit** : `feat(web): add error tracking with personal data scrubbing`
**Statut** : À faire

### SC-WEB-046 · Performance
`F9` · Task · Phase 9 · Estimation 3 · Dépend de : 043 · Backend : —

**Critères d'acceptation**
- [ ] Découpage du code par route.
- [ ] Budget de taille du bundle vérifié dans la CI.
- [ ] Listes longues (classement) rendues sans ralentissement visible.
- [ ] Score Lighthouse mobile acceptable (objectif à fixer avec l'utilisateur).

**Revue** : `ts-reviewer`.
**Commit** : `perf(web): split code by route and enforce bundle budget`
**Statut** : À faire

### SC-WEB-015 · Application installable (PWA)
`F9` · Task · Phase 9 · Estimation 2 · Dépend de : 003 · Backend : —

**Critères d'acceptation**
- [ ] Manifeste (nom, icônes, couleurs, affichage autonome) et icônes.
- [ ] Service worker minimal : met en cache l'enveloppe de l'application ; **aucune donnée d'API en cache** ; hors ligne, message « connexion requise ».
- [ ] Mise à jour de l'application sans bloquer l'utilisateur.

**Tests** : manuels (installation sur téléphone) et audit Lighthouse.
**Revue** : `ts-reviewer`, `security-reviewer`.
**Commit** : `feat(web): make the app installable as a PWA`
**Statut** : À faire

### SC-WEB-064 · Tests de bout en bout du service worker (PWA)
`F9` · Task · Phase 9 · Estimation 2 · Dépend de : 015 · Backend : —

**Contexte** : la logique de cache de `public/sw.js` (SC-WEB-015, PR #108) n'est vérifiée qu'à la main dans Chromium. Elle ne peut pas l'être en test unitaire (jsdom n'a ni Cache API ni service worker), et les tests de bout en bout actuels tournent sur le serveur de dev avec les service workers bloqués (`serviceWorkers: 'block'`). La relecture de la PR #108 a demandé deux fois une couverture automatique.

**Critères d'acceptation**
- [ ] Un projet Playwright dédié lance un build de production (`vite build` puis `vite preview`, avec les valeurs de test d'Auth0 et de l'API) avec les service workers autorisés ; les autres parcours gardent leur configuration actuelle.
- [ ] Hors ligne, après une première visite : l'enveloppe démarre, le bandeau « connexion requise » s'affiche et la connexion n'est pas lancée ; au retour du réseau, le bandeau disparaît.
- [ ] Les caches ne contiennent que `/` et des fichiers de `/assets/` : aucune réponse de l'API ni d'Auth0, et l'enveloppe est stockée sans son adresse (pas de `/callback?code=…`).
- [ ] Une réponse HTML pour un fichier de `/assets/` (fichier supprimé par un déploiement) n'est pas mise en cache.
- [ ] Le projet tourne dans la CI ; son coût en temps est indiqué dans la PR.

**Tests** : Playwright (projet dédié au build de production).
**Revue** : `ts-reviewer`.
**Commit** : `test(web): cover the service worker offline behaviour end to end`
**Statut** : À faire

### SC-WEB-047 · Hébergement du web et déploiement en production
`F9` · Ops · Phase 9 · Estimation 3 · Dépend de : 005, 046 · Backend : API de production (pas de staging, décision du 2026-11-21)

**Critères d'acceptation**
- [ ] Choix de l'hébergement confirmé (FD2) : Firebase Hosting, production seule comme le backend, avec réécriture vers `index.html` pour l'application monopage.
- [ ] En-têtes de sécurité (politique de contenu avec `frame-ancestors 'none'`, plus `X-Frame-Options: DENY` pour les anciens navigateurs, contre le clickjacking de « Accepter l'invitation » relevé dans la PR #95 ; `X-Content-Type-Options`, `Referrer-Policy`) ; cache long pour les fichiers versionnés, jamais pour `index.html`.
- [ ] En-têtes de l'application installable (SC-WEB-015, PR #108, relecture `security-reviewer`) :
  - `/sw.js` et `index.html` : `Cache-Control: no-cache` (aussi au CDN : un `sw.js` gardé en cache bloquerait les mises à jour, correctifs d'urgence compris ; un `index.html` en cache annulerait le « réseau d'abord » du service worker) ;
  - `/assets/**` : `Cache-Control: public, max-age=31536000, immutable` ;
  - la réécriture vers `index.html` exclut `/assets/**`, `/sw.js`, `/manifest.webmanifest` et les icônes : un fichier absent renvoie 404 ;
  - `manifest.webmanifest` servi en `application/manifest+json` ;
  - politique de contenu : `worker-src 'self'`, `manifest-src 'self'`, `img-src 'self'` pour les icônes, et une empreinte (hash) pour le script de thème en ligne de `index.html` ;
  - procédure d'urgence documentée : un `sw.js` vide qui vide les caches et se désinscrit.
- [ ] Adresses de production documentées pour Auth0 (rappel, déconnexion, origines) et pour la configuration CORS du backend (`docs/deploiement.md`).
- [ ] Déploiement en production par la CI après chaque fusion sur `main`, **après l'approbation** de l'Environment GitHub `production` ; retour arrière à la main. _(Remplacé par SC-WEB-066 : déploiement automatique, sans approbation.)_

**Revue** : `security-reviewer`.
**Commit** : `chore(deploy): add web hosting configuration and production pipeline`
**Statut** : À faire

### SC-WEB-066 · Déploiement en production sans approbation manuelle
`F9` · Ops · Phase 9 · Estimation 1 · Dépend de : 047 · Backend : —

Décision du 2026-11-21 : le déploiement en production devient automatique après chaque fusion sur `main` (CI verte), sans approbation de l'Environment `production`. Remplace le critère « après l'approbation » de SC-WEB-047.

**Critères d'acceptation**
- [ ] L'Environment `production` est conservé (le jeton OIDC de la fédération d'identité est lié à `environment:production`) et toujours limité à `main`, mais sans **Required reviewers**.
- [ ] `.github/workflows/deploy.yml` : commentaires mis à jour (plus d'approbation) ; la protection « main a avancé, la fusion plus récente déploie » et la file `concurrency` sans annulation restent.
- [ ] `docs/deploiement.md`, `docs/runbook.md` (cas normal, liste de contrôle) et `README.md` §4 décrivent le déploiement automatique et le risque accepté (aucune validation humaine, y compris pour un lancement à la main).
- [ ] Règle de la branche `main` (ruleset, sans contournement) : pull request obligatoire, vérifications `typecheck, lint, test, build` et `end-to-end (Playwright)` vertes, push forcé et suppression interdits.

**Revue** : `security-reviewer`.
**Commit** : `chore(deploy): deploy to production without manual approval`
**Statut** : À faire

### SC-WEB-048 · Runbook et liste de contrôle de mise en production
`F9` · Task · Phase 9 · Estimation 2 · Dépend de : 047 · Backend : —

**Critères d'acceptation**
- [ ] `docs/runbook.md` : déploiement, retour arrière, variables d'environnement par environnement, adresses Auth0 à déclarer, invalidation des caches.
- [ ] Liste de contrôle avant ouverture : suppression de compte testée, jeux de test e2e verts, aucune variable secrète dans le bundle, mocks MSW désactivés en production.

**Revue** : `security-reviewer`.
**Commit** : `docs: add frontend runbook and production readiness checklist`
**Statut** : À faire

### SC-WEB-065 · Survol des boutons (web)
`F9` · Story · Phase 9 · Estimation 2 · Backend : aucun

**Contexte** : sur le web, les boutons ne réagissent pas au passage de la souris : rien n'indique qu'ils sont cliquables avant le clic. Seule `ChallengeCard` a un survol (`[@media(hover:hover)]:hover:border-muted`). `docs/design/design.md` (§ Mise en page, « Survol » 🟡) ne traite que les cartes cliquables et les liens d'action ; la section « Boutons » ne définit aucun état de survol. Le style est donc à décider avant de coder.

**Critères d'acceptation**
- [ ] Décision de design : état de survol de chaque type de bouton (principal, secondaire, icône seule, tuiles « Créer un défi » / « Ajouter une activité »), en clair et en sombre, avec des jetons existants ou nouveaux (contraste AA conservé). Ajouté à `docs/design/design.md` (section « Boutons ») ; le 🟡 « Survol » passe en ✅ si validé.
- [ ] Le survol ne s'applique que sous `@media (hover: hover)` (rien de collant sur téléphone après un toucher).
- [ ] Un style partagé (classe ou variante Tailwind) plutôt qu'une répétition par composant ; couleurs uniquement via les jetons, jamais en dur.
- [ ] Les boutons désactivés et en cours d'envoi ne changent pas au survol ; `cursor: pointer` sur les éléments actifs.
- [ ] Le survol ne remplace pas le focus clavier (`:focus-visible` inchangé) et aucune information n'est disponible uniquement au survol.
- [ ] Transition courte, désactivée sous `prefers-reduced-motion: reduce`.

**Tests** : rendu des variantes (classes de survol présentes, absentes quand désactivé) ; vérification visuelle clair/sombre.
**Revue** : `ux-reviewer`, `ts-reviewer`.
**Commit** : `feat(ui): add hover states to buttons`
**Statut** : À faire

---

# F11 — Administration (section `/admin`, rôle Auth0 « admin »)

### SC-WEB-084 · Administration : accès, routes et sous-navigation
`F11` · Story · Phase 10 · Estimation 3 · Dépend de : — · Backend : damchi/sport-challenge-api#293 (SC-API-153) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 1, local, non versionné)

**Description** : Ouvrir une section `/admin` aux seuls comptes qui ont le rôle Auth0 « admin ». Le garde de route n'est qu'un confort d'affichage : l'API répond 404 à un non-admin.

**Critères d'acceptation**
- [ ] `is_admin` lu dans `GET /me` ; lien « Administration » dans le profil (`ProfileLinks`) pour un admin seulement.
- [ ] Routes `/admin`, `/admin/challenges`, `/admin/challenges/:id`, `/admin/users`, `/admin/users/:id`, `/admin/journal`, dans la coque, gardées (un non-admin voit la page 404 de l'app) et chargées à part : jamais dans le bundle d'un non-admin.
- [ ] Sous-navigation : Tableau de bord, Défis, Comptes, Journal (onglets de la barre web en `md`, sélecteur en mobile).

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : lien visible ou non selon `is_admin`, garde (admin, non-admin, non connecté), sous-navigation, chunk séparé vérifié par le budget.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`.
**Commit** : `feat(admin): open the admin section to admins` (`Closes #N` puis `Refs: SC-WEB-084`)
**Statut** : À faire

### SC-WEB-085 · Administration : tableau de bord
`F11` · Story · Phase 10 · Estimation 2 · Dépend de : 084 · Backend : damchi/sport-challenge-api#296 (SC-API-156) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 2, local, non versionné)

**Description** : Page d'accueil de l'administration : chiffres de l'app et santé du worker.

**Critères d'acceptation**
- [ ] Tuiles de chiffres : comptes, défis par statut, activités de la semaine, suppressions Auth0 en attente.
- [ ] Carte « Worker » : dernier passage et dernier échec de chaque tâche ; un échec en rouge seulement avec une icône et un libellé.
- [ ] Version de l'API.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : rendu avec MSW (valeurs, aucun échec, échec), erreur avec réessai.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(admin): add the dashboard` (`Closes #N` puis `Refs: SC-WEB-085`)
**Statut** : À faire

### SC-WEB-086 · Administration : liste et fiche des défis
`F11` · Story · Phase 10 · Estimation 5 · Dépend de : 084 · Backend : damchi/sport-challenge-api#294 (SC-API-154), damchi/sport-challenge-api#297 (SC-API-157) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 3, local, non versionné)

**Description** : Voir tous les défis, privés et supprimés compris, et ouvrir leur fiche d'administration.

**Critères d'acceptation**
- [ ] Liste : recherche sur le titre, puces de statut, visibilité, « Supprimés » ; colonnes titre, créateurs, participants, période, statut ; « Charger plus ».
- [ ] Fiche : réglages, liens d'invitation (actifs, expirés, révoqués), semaines verrouillées, éliminations, résultats figés, dernières actions admin.
- [ ] Lien « Voir la page du défi » vers la page normale, lisible par l'admin grâce à la lecture admin des routes existantes.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.
- [ ] Choix « 10 / 50 / Tout » (composant de SC-WEB-100, #167) sur la liste des défis (décision du 2026-11-23).

**Tests** : filtres et recherche (paramètres envoyés), pagination, fiche d'un défi supprimé, états vides et erreurs.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(admin): list and open every challenge` (`Closes #N` puis `Refs: SC-WEB-086`)
**Statut** : À faire

### SC-WEB-087 · Administration : liste et fiche des comptes
`F11` · Story · Phase 10 · Estimation 3 · Dépend de : 084 · Backend : damchi/sport-challenge-api#298 (SC-API-158) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 4, local, non versionné)

**Description** : Voir tous les comptes et ouvrir leur fiche d'administration.

**Critères d'acceptation**
- [ ] Liste : recherche (pseudo, nom, e-mail), état en pastille (actif, bloqué, supprimé, suppression Auth0 en attente), inscription, dernière activité, nombre de défis.
- [ ] Fiche : profil avec e-mail, défis (rôle, statut, lien vers la fiche du défi), activités (pagination).
- [ ] Aucun e-mail ni nom dans les logs ni dans Sentry.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.
- [ ] Liste des comptes, défis et activités de la fiche : pagination « Charger plus » avec le choix « 10 / 50 / Tout » (composant de SC-WEB-100, #167 ; décision du 2026-11-23).

**Tests** : recherche, pastilles d'état, fiche, pagination des activités, états vides et erreurs.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`.
**Commit** : `feat(admin): list and open every account` (`Closes #N` puis `Refs: SC-WEB-087`)
**Statut** : À faire

### SC-WEB-088 · Administration : journal et boîte « Motif »
`F11` · Story · Phase 10 · Estimation 3 · Dépend de : 084 · Backend : damchi/sport-challenge-api#299 (SC-API-159) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 5, local, non versionné)

**Description** : Toute modification admin exige un motif ; le journal les retrace.

**Critères d'acceptation**
- [ ] `ReasonDialog` : résumé de l'action, champ « Motif » (3 à 500 caractères, compteur), « Annuler » avec le focus, bouton de confirmation désactivé sous 3 caractères, variante « danger » pour une suppression ou un blocage.
- [ ] `/admin/journal` : date, admin, action, cible (lien), motif, ancienne et nouvelle valeur dépliables ; filtres par cible ; pagination.
- [ ] Erreur `validation_failed` sur `reason` traduite.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.
- [ ] Choix « 10 / 50 / Tout » (composant de SC-WEB-100, #167) sur le journal (décision du 2026-11-23).

**Tests** : bornes du motif (2, 3, 500, 501 caractères), focus initial, variante danger, journal avec MSW (filtres, dépliage).
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(admin): add the journal and the reason dialog` (`Closes #N` puis `Refs: SC-WEB-088`)
**Statut** : À faire

### SC-WEB-089 · Administration : aperçu du recalcul
`F11` · Story · Phase 10 · Estimation 5 · Dépend de : 088 · Backend : damchi/sport-challenge-api#300 (SC-API-160) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 6, local, non versionné)

**Description** : Une action qui recalcule les classements montre son effet avant d'être confirmée. Un seul composant d'aperçu sert toutes les modifications.

**Critères d'acceptation**
- [ ] `RecomputePreview` : pour chaque défi touché, classement avant et après par catégorie ; rangs qui bougent signalés par une flèche et un texte, pas par la couleur seule ; éliminations qui changent.
- [ ] Parcours commun de toute action qui recalcule : saisie → aperçu (`dry_run`) → motif → confirmation.
- [ ] Le classement s'affiche comme ailleurs (ex aequo au même rang, « a abandonné » hors podium).

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : aperçu avec MSW (rang qui monte, descend, ex aequo, élimination annulée), parcours complet, `dry_run` envoyé avant la confirmation.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(admin): preview the recompute before confirming` (`Closes #N` puis `Refs: SC-WEB-089`)
**Statut** : À faire

### SC-WEB-090 · Administration : modifier les réglages d'un défi
`F11` · Story · Phase 10 · Estimation 5 · Dépend de : 086, 089 · Backend : damchi/sport-challenge-api#301 (SC-API-161) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 7, local, non versionné)

**Description** : L'admin peut changer tout réglage d'un défi, mêmes validations qu'à la création.

**Critères d'acceptation**
- [ ] L'assistant de création en mode admin, pré-rempli avec les réglages du défi, toutes les étapes modifiables.
- [ ] Avertissement « les classements seront recalculés » ; aperçu puis motif avant la confirmation.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : pré-remplissage, envoi `PATCH /admin/challenges/{id}` avec motif, aperçu, erreurs de validation.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(admin): edit any challenge setting` (`Closes #N` puis `Refs: SC-WEB-090`)
**Statut** : À faire

### SC-WEB-091 · Administration : participants et créateurs d'un défi
`F11` · Story · Phase 10 · Estimation 3 · Dépend de : 086, 089 · Backend : damchi/sport-challenge-api#302 (SC-API-162) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 8, local, non versionné)

**Description** : Gérer les participants et les créateurs depuis la fiche d'un défi.

**Critères d'acceptation**
- [ ] Ajouter un participant (recherche d'un compte), réintégrer, exclure (créateur compris).
- [ ] Nommer ou retirer un créateur ; `last_creator` traduit.
- [ ] Aperçu, motif et confirmation (danger pour une exclusion).

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : chaque action avec MSW, recherche de compte, erreur `last_creator`.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(admin): manage participants and creators` (`Closes #N` puis `Refs: SC-WEB-091`)
**Statut** : À faire

### SC-WEB-092 · Administration : activités d'un compte
`F11` · Story · Phase 10 · Estimation 3 · Dépend de : 087, 089 · Backend : damchi/sport-challenge-api#303 (SC-API-163) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 9, local, non versionné)

**Description** : Ajouter, modifier ou supprimer une activité d'un compte, dans n'importe quelle semaine.

**Critères d'acceptation**
- [ ] Dans la fiche d'un compte : formulaire d'activité réutilisé, sans verrou de semaine ni de fin de défi ; clé d'idempotence à la création.
- [ ] L'aperçu liste tous les défis touchés ; motif et confirmation (danger pour une suppression).

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : ajout, modification, suppression avec MSW, semaine verrouillée acceptée, aperçu de plusieurs défis.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(admin): edit any activity` (`Closes #N` puis `Refs: SC-WEB-092`)
**Statut** : À faire

### SC-WEB-093 · Administration : supprimer et restaurer un défi
`F11` · Story · Phase 10 · Estimation 2 · Dépend de : 086, 089 · Backend : damchi/sport-challenge-api#304 (SC-API-164) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 10, local, non versionné)

**Description** : Supprimer un défi, ou restaurer un défi supprimé, depuis sa fiche.

**Critères d'acceptation**
- [ ] « Supprimer » (motif, variante danger).
- [ ] « Restaurer » pour un défi supprimé, avec aperçu du recalcul et motif.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : suppression, restauration avec aperçu, boutons selon l'état du défi.
**Revue** : `ts-reviewer`, `ux-reviewer`.
**Commit** : `feat(admin): delete and restore a challenge` (`Closes #N` puis `Refs: SC-WEB-093`)
**Statut** : À faire

### SC-WEB-094 · Administration : modifier, bloquer, supprimer un compte ; page « Compte bloqué »
`F11` · Story · Phase 10 · Estimation 3 · Dépend de : 087, 088 · Backend : damchi/sport-challenge-api#305 (SC-API-165) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 11, local, non versionné)

**Description** : Gérer un compte depuis sa fiche, et informer l'utilisateur bloqué.

**Critères d'acceptation**
- [ ] Fiche d'un compte : modifier pseudo, prénom, nom (mêmes règles que le profil) ; bloquer, débloquer ; supprimer le compte (motif, variante danger).
- [ ] Côté utilisateur : l'erreur `account_blocked` (403) mène à une page « Compte bloqué » (même mécanique que la fin de session), avec la déconnexion ; clé `errors.account_blocked` FR et EN.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : chaque action avec MSW, `account_blocked` sur n'importe quelle requête mène à la page, déconnexion.
**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`.
**Commit** : `feat(admin): edit, block and delete an account` (`Closes #N` puis `Refs: SC-WEB-094`)
**Statut** : À faire

### SC-WEB-095 · « Corrigé par l'administrateur » sur la page d'un défi
`F11` · Story · Phase 10 · Estimation 1 · Dépend de : — · Backend : damchi/sport-challenge-api#306 (SC-API-166) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 12, local, non versionné)

**Description** : Transparence : tous ceux qui voient un défi savent qu'un admin l'a corrigé (jamais le motif ni l'auteur).

**Critères d'acceptation**
- [ ] Page d'un défi, « Détails » : « Corrigé par l'administrateur le <date> » quand `admin_corrected_at` est renseigné, date dans le fuseau du défi.
- [ ] FAQ de la landing (si elle existe déjà, SC-WEB-083) : « Ton e-mail n'est visible que de toi et de l'administrateur de l'app. »

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : mention présente ou absente selon `admin_corrected_at`, format de date FR/EN dans le fuseau du défi.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(challenges): show when an admin corrected a challenge` (`Closes #N` puis `Refs: SC-WEB-095`)
**Statut** : À faire

### SC-WEB-096 · 🟡 Administration : annuler ou forcer une élimination
`F11` · Story · Phase 10 · Estimation 2 · Dépend de : 086, 089 · Backend : damchi/sport-challenge-api#307 (SC-API-167) ; sans lui, travailler contre les mocks MSW et le signaler.

Spec : `docs/superpowers/specs/2026-11-23-administration-design.md` et README §2.12 de `sport-challenge-api` · plan frontend : `docs/superpowers/plans/2026-11-23-administration.md` (tâche 13, local, non versionné)

**Description** : 🟡 À confirmer avant de commencer (comme le ticket backend) : les autres corrections (activités, réglages) suffisent peut-être.

**Critères d'acceptation**
- [ ] Fiche d'un défi, section Éliminations : « Annuler l'élimination » et « Éliminer à la semaine N ».
- [ ] Aperçu, motif et confirmation.

**Contraintes communes**
- Contrat synchronisé (`pnpm api:sync`, `pnpm api:generate`) avant d'appeler une route ; hooks de `src/api`, aucun appel HTTP dans un composant.
- Textes FR **et** EN, erreurs par `errors.<code>` ; états chargement, erreur avec réessai, vide, connexion requise.
- Design `docs/design/design.md` ; tableaux en `<table>` dans une carte qui défile horizontalement en mobile ; zones tactiles de 44 px ; clair et sombre.
- Pages admin chargées à part (`lazy`) ; `pnpm check` et `pnpm bundle:check` passent.

**Tests** : chaque action avec MSW, aperçu.
**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(admin): override an elimination` (`Closes #N` puis `Refs: SC-WEB-096`)
**Statut** : À valider


---

# F10 — Reportés en V1.1 (avatar, badges)

### SC-WEB-049 · Avatar : upload et affichage
`F10` · Story · V1.1 · Estimation 5 · Dépend de : 040 · Backend : SC-API-023

**Critères d'acceptation**
- [ ] Choix d'une image (JPEG, PNG, WebP, 2 Mo au plus), recadrage et compression côté client.
- [ ] Demande d'URL signée à l'API, envoi direct au bucket, puis enregistrement de la clé dans le profil.
- [ ] Avatar affiché partout à la place des initiales ; repli sur les initiales en cas d'erreur de chargement.
- [ ] Suppression des métadonnées de localisation de l'image avant l'envoi.

**Revue** : `ts-reviewer`, `ux-reviewer`, `security-reviewer`.
**Commit** : `feat(profile): add avatar upload`
**Statut** : Reporté (V1.1)

### SC-WEB-050 · Badges : liste et affichage
`F10` · Story · V1.1 · Estimation 3 · Dépend de : 024 · Backend : SC-API-063

**Critères d'acceptation**
- [ ] Onglet ou section « Badges » du challenge : définitions avec leur condition en une phrase lisible, badges gagnés, progression si l'API la fournit.
- [ ] Badges obtenus visibles sur le profil.
- [ ] Message de félicitations au rechargement quand un nouveau badge est gagné (pas de temps réel).
- [ ] Jamais « attribué en fin de semaine » : les badges sont gagnés dès que la condition est atteinte.

**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(badges): add badge list and earned badges display`
**Statut** : Reporté (V1.1)

### SC-WEB-051 · Badges : création par les créateurs
`F10` · Story · V1.1 · Estimation 5 · Dépend de : 050 · Backend : SC-API-061, 063

**Critères d'acceptation**
- [ ] Assistant de condition (jamais de saisie libre) : mesure (nombre d'activités, distance, temps) → portée (sur tout le challenge, une semaine, une seule sortie, plusieurs semaines de suite) → filtre de sport → seuil, avec aperçu en une phrase (« 10 km sur une seule course »).
- [ ] Création, modification et suppression réservées aux créateurs ; actions cachées si le badge a déjà été gagné (champ du serveur).
- [ ] Limite de 50 badges par challenge : message clair à l'atteinte (`badge_limit_reached`).
- [ ] Un badge créé en cours de challenge s'applique aussi aux activités passées : l'assistant l'indique.

**Revue** : `ts-reviewer`, `ux-reviewer`, `spec-guardian`.
**Commit** : `feat(badges): add badge creation wizard for creators`
**Statut** : Reporté (V1.1)
