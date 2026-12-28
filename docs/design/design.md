# Design de l'interface

Référence visuelle du frontend. Toute nouvelle page ou tout nouveau composant
suit ce document. En cas de conflit avec une décision déjà prise dans ce dépôt
(bibliothèque de composants, outil CSS), la décision du dépôt l'emporte : on
applique alors ces règles avec l'outil choisi, sans en ajouter un autre.

Les maquettes d'origine (accueil, page d'un défi, classement, en mobile clair,
mobile sombre et web) sont sur un canevas Claude privé du propriétaire du
projet ; leurs captures sont dans `docs/design/maquettes/`, en local
seulement (hors git). Ce fichier en est
la traduction et fait foi pour le code ; les noms et chiffres des maquettes
sont des exemples.

## Principes

- **Mobile d'abord, web à part entière.** Une seule application, la même pour
  le téléphone et l'ordinateur : mêmes routes, mêmes composants, mêmes
  tokens ; seule la mise en page change avec la largeur (section « Mobile et
  web »). Les écrans fonctionnent dès 360 px de large (règle de CLAUDE.md) ;
  les maquettes mobiles sont dessinées à 390 px, les maquettes web à 1280 px.
- **Périmètre V1** : badges, photo d'avatar (V1.1, décision D10) et
  notifications (V3) apparaissent dans les maquettes mobiles mais ne sont pas
  construits en V1. Les maquettes mobiles montrent aussi une activité
  « synchronisée depuis Garmin » : aucune synchronisation n'est prévue, c'est
  un exemple. Les maquettes web respectent déjà ce périmètre.
- **Répondre en une seconde à « où j'en suis cette semaine ? ».** Le chiffre
  de la semaine, l'objectif et le temps avant la clôture sont toujours visibles
  en premier.
- **Clair et sportif pour les chiffres, chaleureux pour le social** : gros
  chiffres, cartes nettes, une seule couleur d'accent ; avatars ronds et
  badges pour le côté « entre amis ».
- **Pas de décoration gratuite** : pas de dégradé de fond, pas de carte à
  bordure gauche colorée, pas d'emoji dans l'interface, pas d'ombre forte
  (sauf le bouton d'action flottant).

## Mobile et web

Points de rupture : ceux de Tailwind par défaut (`md` = 768 px,
`lg` = 1024 px). Mises en page mobile d'abord : les styles de base sont ceux
du téléphone, `md:` et `lg:` les complètent.

| Largeur | Nom | Mise en page |
|---|---|---|
| < 768 px | mobile | une colonne pleine largeur, marges latérales 20 px ; barre de navigation en bas ; action principale en bouton flottant |
| 768–1023 px | tablette | barre de navigation en haut ; une colonne centrée de 720 px maximum ; action principale dans l'en-tête de page. 🟡 Non dessinée : c'est la mise en page mobile, élargie |
| ≥ 1024 px | web | barre de navigation en haut ; conteneur centré de 1120 px maximum, marges latérales 32 px ; écrans en deux colonnes (voir « Écrans de référence ») |

Règles communes :

- **Deux colonnes** (web) : un rang `flex-wrap: wrap` dont la colonne
  principale a `flex: 999 1 560px; min-width: 0` et la colonne secondaire
  `flex: 1 1 300px` (ou `340px`) ; sous 1024 px, elles s'empilent sans
  media query supplémentaire. Ce qui répond à « où j'en suis ? » vient
  toujours en premier dans le document (à gauche en web, au-dessus quand les
  colonnes s'empilent), qu'il soit dans la colonne large (cartes de
  l'accueil) ou étroite (bloc « Ta semaine » de la page d'un défi).
- **Titre de page** : 28–30 px en mobile, 36 px à partir de `lg`.
- **Action principale** : bouton flottant en bas à droite en mobile ; à
  partir de `md`, bouton principal (hauteur 48 px) aligné à droite du titre de
  page, jamais flottant.
- **Retour** : flèche seule (44 × 44, `aria-label`) en mobile ; à partir de
  `md`, lien « ‹ Nom de la page parente » au-dessus du titre.
- **Survol** ✅ (décision du 2026-11-23, SC-WEB-065) : seulement sous
  `@media (hover: hover)` ; une carte cliquable prend la bordure
  `--color-muted` (sauf la carte à risque, qui garde la sienne) ; les liens
  d'action se soulignent ; les boutons suivent la section « Boutons ».
  Jamais d'information disponible uniquement au survol.
- **Propre au mobile** : bouton flottant, barre en bas, tirer pour
  rafraîchir. **Propre au web** : colonne latérale, tableau du classement,
  classement complet intégré à la page d'un défi.

## Couleurs

À définir une seule fois comme variables CSS (ou tokens du thème Tailwind),
jamais en dur dans les composants.

| Token | Clair | Sombre | Usage |
|---|---|---|---|
| `--color-bg` | `#F5F4F0` | `#0F1115` | fond des pages |
| `--color-surface` | `#FFFFFF` | `#1A1D23` | cartes, lignes, barre de navigation |
| `--color-surface-raised` | `#16181D` | `#23272F` | blocs mis en avant : bandeau de clôture, bloc « Ta semaine » |
| `--color-raised-border` | `#16181D` | `#2F343D` | bordure des blocs mis en avant (invisible en clair) |
| `--color-ink` | `#16181D` | `#F3F4F6` | texte principal |
| `--color-muted` | `#5B5F68` | `#A1A6B0` | texte secondaire, rangs, libellés |
| `--color-on-raised` | `#FFFFFF` | `#F3F4F6` | texte principal des blocs mis en avant |
| `--color-on-raised-muted` | `#C9CCD2` | `#A1A6B0` | texte secondaire des blocs mis en avant |
| `--color-on-raised-soft` | `#C9CCD2` | `#D4D7DD` | phrase du bloc « Ta semaine » |
| `--color-border` | `#E2E0DA` | `#2A2E36` | bordures de cartes et de lignes |
| `--color-border-dashed` | `#C9C6BE` | `#3A3F48` | bordure pointillée (éliminé, à venir) |
| `--color-track` | `#EDEBE6` | `#2A2E36` | fond des barres de progression |
| `--color-track-raised` | `#33363D` | `#33373F` | fond des barres de progression dans les blocs mis en avant |
| `--color-rank-bar` | `#16181D` | `#E5E7EB` | barres des autres participants dans un classement |
| `--color-segment` | `#EAE8E2` | `#22262D` | fond du sélecteur à onglets |
| `--color-segment-active` | `#FFFFFF` | `#343943` | onglet actif du sélecteur (ombre légère en clair, aucune en sombre) |
| `--color-accent` | `#C2410C` | `#FB923C` | couleur d'accent : bouton principal, onglet actif, ma ligne, liens d'action ; l'orange foncé manque de contraste sur fond sombre |
| `--color-accent-hover` | `#9A3412` | `#FDBA74` | survol du bouton principal (SC-WEB-065) |
| `--color-on-accent` | `#FFFFFF` | `#16181D` | texte du bouton principal : foncé en sombre |
| `--color-danger` | `#B91C1C` | `#F87171` | bouton de confirmation d'une action définitive (supprimer, abandonner, exclure), distinct de l'accent (décision du 2026-11-21) |
| `--color-danger-hover` | `#991B1B` | `#FCA5A5` | survol du bouton danger (SC-WEB-065) |
| `--color-on-danger` | `#FFFFFF` | `#16181D` | texte du bouton danger : foncé en sombre (6,4:1 dans les deux thèmes) |
| `--color-accent-soft` | `#FFF4EB` | `#2A1D14` | fond de « ma ligne » dans un classement, onglet actif de la barre de navigation web |
| `--color-risk-bg` | `#FFEDD5` | `#3B2414` | fond du badge « À risque » |
| `--color-risk-fg` | `#9A3412` | `#FDBA74` | texte et icône du badge « À risque » |
| `--color-risk-bar` | `#FB923C` | `#FB923C` | barre de progression d'un participant à risque |
| `--color-risk-border` | `#FDBA74` | `#C2410C` | bord 2 px d'une carte à risque |
| `--color-ok-bg` | `#DCFCE7` | `#12301F` | fond du badge « Objectif atteint » |
| `--color-ok-fg` | `#166534` | `#86EFAC` | texte du badge « Objectif atteint », « Réussie » des tuiles de semaines |
| `--color-ok-bar` | `#16A34A` | `#22C55E` | barre de progression complète |
| `--color-out-bg` | `#E5E7EB` | `#2A2E36` | avatar d'un éliminé |
| `--color-out-fg` | `#4B5563` | `#A1A6B0` | initiales d'un éliminé |
| `--color-gold` | `#B7860B` | `#E3B341` | pastille d'une médaille d'or (classement général) |
| `--color-silver` | `#7C848F` | `#B8BEC7` | pastille d'une médaille d'argent |
| `--color-bronze` | `#A8602A` | `#D68A4C` | pastille d'une médaille de bronze |

Palette des avatars (fond / texte), attribuée de façon stable par utilisateur
(par exemple un hachage de son identifiant), jamais au hasard à chaque rendu.
Chaque couple est un token (`--color-avatar-N-bg` / `--color-avatar-N-fg`) ;
un utilisateur garde le même numéro, donc « sa » couleur, d'un thème à
l'autre :

| N | Fond clair | Texte clair | Fond sombre | Texte sombre |
|---|---|---|---|---|
| 1 | `#DBEAFE` | `#1E3A8A` | `#1E3A5F` | `#BFDBFE` |
| 2 | `#EDE9FE` | `#4C1D95` | `#3B2A63` | `#DDD6FE` |
| 3 | `#DCFCE7` | `#14532D` | `#14402A` | `#BBF7D0` |
| 4 | `#FCE7F3` | `#831843` | `#4A1D35` | `#FBCFE8` |
| 5 | `#FFEDD5` | `#7C2D12` | `#4A2A12` | `#FED7AA` |
| 6 | `#E0F2FE` | `#0C4A6E` | `#10364D` | `#BAE6FD` |

Contrastes : tous les couples texte/fond dépassent 4,5:1 dans les deux thèmes
(vérifié par `src/styles/tokens.test.ts`). Toute nouvelle couleur de texte doit
aussi passer 4,5:1 (3:1 au-delà de 24 px).

L'accent est un seul token : changer de couleur de marque ne doit demander
qu'une modification.

## Thème sombre

Le thème sombre redéfinit les mêmes tokens (colonne « Sombre » ci-dessus,
`src/styles/tokens.css`) ; aucun composant ne teste le thème lui-même, et la
mise en page ne change pas, en mobile comme en web. Par défaut, l'application
suit le réglage de l'appareil (`prefers-color-scheme: dark`) ; le choix manuel
(Système, Clair, Sombre) est dans l'onglet Profil. Les maquettes
`*-sombre.png` montrent les mêmes écrans avec les tokens sombres ; il n'y a
pas de maquette web sombre, les mêmes tokens s'appliquent.

Ombres en sombre : aucune, sauf le bouton d'action flottant
(`0 6px 16px rgba(0,0,0,.45)`). Les reliefs viennent des surfaces plus claires
(`--color-surface-raised`) et des bordures.

## Typographie

Polices **Space Grotesk** (titres et grands chiffres) et **Inter** (tout le
reste), **auto-hébergées** : servies par l'application, jamais chargées depuis
les serveurs de Google, qui recevraient l'adresse IP de l'utilisateur avant
tout consentement : paquets Fontsource (`@fontsource-variable/inter` et
`@fontsource-variable/space-grotesk`), empaquetés par Vite. Chiffres
tabulaires (`font-variant-numeric: tabular-nums`) dans les classements et les
compteurs.

| Rôle | Police | Taille / graisse | Divers |
|---|---|---|---|
| Titre de page (h1) | Space Grotesk | 28–30 px / 700 ; 36 px à partir de `lg` | `letter-spacing: -0.5px` |
| Grand chiffre (carte) | Space Grotesk | 34 px / 700 | `letter-spacing: -1px` |
| 🟡 Type d'un WOD (carte « affiche ») | Space Grotesk | 34 px / 700 ; 30 px en mobile | majuscules, `letter-spacing: -1px`, `line-height: 1` |
| Grand chiffre (bloc « Ta semaine ») | Space Grotesk | 48 px / 700 | `letter-spacing: -1.5px`, `line-height: 1` |
| Titre de carte ou de section (h2) | Space Grotesk | 17–18 px / 700 | |
| Nom de l'application (barre web) | Space Grotesk | 20 px / 700 | |
| Texte courant | Inter | 14–15 px / 400–600 | |
| Méta, aide | Inter | 12–13 px / 400 | `--color-muted` |
| Libellé de section, en-tête de tableau | Inter | 12–13 px / 600–700 | majuscules, `letter-spacing: 0.6px` |
| Barre de navigation | Inter | 11 px / 600 (700 si actif) en bas ; 14 px en haut | |

## Espacements, formes, ombres

- Échelle de 4 px. Marges latérales des pages : **20 px** en mobile, **32 px**
  à partir de `lg`. Espace entre cartes : 12–14 px en mobile, 16 px en web ;
  entre colonnes : 24 px. Rembourrage des cartes : 16–18 px (20 px pour les
  grands blocs en web).
- Rayons : badges et pastilles `999px` ; boutons d'onglet et onglets de la
  barre web 10 px ; lignes de liste 12–14 px ; cartes 18–20 px ; boutons
  ronds 22 px (44 × 44).
- Ombres (jetons de `src/styles/tokens.css`, jamais en dur) : aucune sur les
  cartes (bordure `--color-border` à la place) ; `shadow-segment`
  (`0 1px 3px rgba(22,24,29,.12)`) sur l'onglet actif et le bouton d'un
  interrupteur ; `shadow-menu` (`0 4px 16px rgba(22,24,29,.12)`) sur les menus ;
  `shadow-floating` (`0 6px 16px rgba(22,24,29,.18)`) sur le bouton d'action
  flottant seulement.
- Toute zone cliquable fait au moins **44 × 44 px**, y compris en web.

## Icônes

Icônes au trait, épaisseur 2, 20–22 px (14–16 px dans un badge), couleur
`currentColor`. ✅ Bibliothèque : **Lucide** (`lucide-react`, validée au
ticket SC-WEB-019 ; réservée au web, le mobile en V2 aura son équivalent).
Correspondances : défis `trophy`, activités `activity`, badges `award`, profil
`user`, notifications `bell`, à risque `triangle-alert`, atteint `check`,
retour `chevron-left`, suite `chevron-right`, inviter `user-plus`, compte à
rebours `timer`, ajouter `plus`, résultats définitifs `flag`.

Une icône décorative porte `aria-hidden="true"` ; un bouton qui n'a qu'une
icône porte un `aria-label`.

## Composants

### Statuts d'un participant

La couleur ne porte jamais seule l'information : chaque statut a aussi une
icône ou un libellé.

| Statut | Rendu |
|---|---|
| À risque (sous l'objectif à l'approche de la clôture) | badge `--color-risk-bg` / `--color-risk-fg` avec icône `triangle-alert` et le texte « À risque » ; carte entourée d'un bord 2 px `--color-risk-border` ; barre `--color-risk-bar` |
| Objectif atteint | badge `--color-ok-bg` / `--color-ok-fg` avec icône `check` et « Objectif atteint » ; barre `--color-ok-bar` |
| Quitte ou double (semaine de sursis, `double_or_nothing`) | badge sombre `--color-surface-raised` / `--color-on-raised`, bordure `--color-raised-border`, icône `dices` et « Quitte ou double », placé avant le badge de statut habituel, qui reste ; « 14,2 km sur 20 km pour rester en lice » contre l'objectif doublé que donne l'API ; dans le classement, ces lignes forment le groupe « En sursis » (icône `dices`, phrase de la règle) entre la suite du classement et « Éliminés », hors podium (maquettes « Élimination · quitte ou double », SC-WEB-426) |
| Éliminé | carte ou ligne en bordure pointillée `--color-border-dashed`, fond transparent, texte `--color-muted`, avatar gris, mention « Éliminé en semaine N » ; regroupés en fin de liste sous le libellé « Éliminés » |
| A abandonné (a quitté le défi) | même rendu qu'« Éliminé », avec la mention « A abandonné » à la place de la semaine ; hors podium, dans la section « Éliminés » |

Tous les statuts viennent de l'API, y compris le seuil « à risque »
(`AT_RISK_THRESHOLD` côté backend) : le frontend ne les déduit jamais des
chiffres.

### Barre de progression

Piste `--color-track`, hauteur 10 px (cartes) ou 6 px (lignes de classement),
rayon égal à la moitié de la hauteur. Remplissage selon le statut (accent, à
risque, atteint, ou `--color-rank-bar` pour les autres dans un classement).
Toujours accompagnée du chiffre en texte ; la barre seule a un `role="img"` et
un `aria-label` du type « 72 % de l'objectif de la semaine », ou `aria-hidden`
si le chiffre est juste à côté.

### Carte de défi (accueil)

Lien vers la page du défi, fond `--color-surface` (fond de la page pour un
défi terminé), rayon 18 px, bordure `--color-border` (`--color-risk-border`,
2 px, quand l'élimination est à risque). Le contenu dépend du statut : voir
« Écrans de référence », 1. « Accueil ».

Disposition : une carte par ligne en mobile ; à partir de `md`, grille
`repeat(auto-fill, minmax(288px, 340px))`, gap 16 px. ✅ « Créer un défi » est
un bouton (à droite du titre à partir de `md`, flottant en mobile) ; la grille
ne se termine plus par une tuile (décision du 2026-11-22, qui remplace
SC-WEB-054).

### Bandeau de clôture

Fond `--color-surface-raised`, bordure `--color-raised-border`, texte
`--color-on-raised` (secondaire `--color-on-raised-muted`), rayon 14 px, icône
`timer` : « Semaine 3 · clôture dans 2 j 14 h » puis « Dimanche 23 h 59, heure
de Montréal ». L'heure est toujours donnée dans le fuseau du défi (fourni par
l'API), pas celui de l'appareil ; la mention du fuseau (« heure de Montréal »)
n'apparaît que si le fuseau de l'utilisateur est différent. En mobile, sous le
titre de page ; en web, en tête de la colonne latérale.

### Bloc « Ta semaine » (page d'un défi)

Fond `--color-surface-raised`, bordure `--color-raised-border`, rayon 20 px :
libellé en majuscules, badge de statut, grand chiffre 48 px, barre (piste
`--color-track-raised`), phrase explicite (`--color-on-raised-soft`) sur ce
qui se passe à la clôture.

### Ligne de classement

Rang (22 px de large, `--color-muted`), avatar, nom, valeur à droite, barre de
6 px sous le nom (classement complet), badge « À risque » si besoin. Ma
ligne : contour 2 px `--color-accent` et fond `--color-accent-soft` ; mon nom
s'affiche « Toi ». Utiliser `<ol>` pour un classement, avec le rang écrit en
texte (pas la numérotation automatique de la liste) : les ex aequo ont le même
rang (1, 1, 3), tel que fourni par l'API. Le classement se met à jour au
rafraîchissement (ouverture et retour dans l'app ; ni bouton ni geste maison,
le tirer pour rafraîchir natif du navigateur recharge la page), pas en temps
réel.

**Élimination classée par progression** (maquettes « Élimination ·
progression · début de semaine », SC-WEB-428) : la valeur d'un survivant est
sa progression totale (« +2,5 km », « 0 km » sans signe, police d'affichage
en grand), « de progression » dessous en petit `--color-muted` ; ses km
cumulés passent sous la barre (« 62,5 km au total »), sur la ligne comme sur
le podium. Une personne en sursis et un défi classé par km cumulés gardent les
km en valeur ; un éliminé reste sans valeur. Une carte du podium montre aussi
la semaine du survivant, comme sa ligne : badge de statut, « 15,1 km sur 14 km
cette semaine » et la barre, centrés ; sur téléphone, la carte est trop étroite
et le badge y perd son icône, son libellé et sa couleur restent (décisions du
2026-12-14, SC-WEB-434 ; les maquettes ne l'ont pas).

**Classement général** (maquettes `Web · Classement · Général …`) : même
ligne, avec à droite les médailles au lieu d'une valeur, dans l'ordre or,
argent, bronze : pastille de 10 px (`--color-gold`, `--color-silver`,
`--color-bronze`) et nombre en gras, chiffres tabulaires ; un nombre nul en
`--color-muted`, non gras. Sans médaille : « Aucune médaille » en
`--color-muted`. Un lecteur d'écran lit « Médailles : 4 d'or, 0 d'argent,
2 de bronze », jamais la couleur. Sous le podium, « Suite du classement »
(les autres médaillés) porte à droite de son titre les en-têtes de colonnes
« Or », « Arg. », « Br. » (12 px, gras, `--color-muted`, majuscules,
alignés sur les médailles, masqués aux lecteurs d'écran) ; les participants
sans médaille suivent dans leur section « Sans médaille », titrée « Tous
les participants » quand personne n'a de médaille (podium vide), suivi de
« · ex æquo » quand au moins deux de ses lignes partagent le rang (comme la
marque « ex æquo » des lignes). « Général » est la première entrée du
sélecteur de catégorie ; les abandons suivent sous « Abandons », sans rang,
avec les compteurs de leurs médailles s'ils en ont gardé (jamais sur le
podium). En haut, le podium (rangs 1 à 3 du serveur, ex æquo compris, que
des médaillés) : mêmes
cartes que le podium d'une catégorie, avec les médailles à la place de la
valeur, empilées en mobile et en ligne à partir de `md`.
Chaque ligne et chaque carte (abandons compris) est un bouton qui ouvre, comme
le détail des points du Grand prix, le panneau « Médailles de <pseudo> »
(« Tes médailles » pour soi) : en haut, trois tuiles « Or », « Argent »,
« Bronze » (pastille de 10 px décorative, libellé en majuscules
`--color-muted`, nombre du serveur en `font-display` 30 px), puis « 119
médailles, dont 4 finales · 1er au général » en `--color-muted` (sans rang
pour un abandon) ; ensuite une ligne par semaine, de la plus récente à la
plus ancienne, la ligne « Finale » en dernier (décision du 2026-12-14,
SC-WEB-436) : bordure `--color-border`, rayon de ligne, 44 px de haut au
moins, « Semaine 3 » en gras dans une colonne de 96 px (dessous, « en cours »
en `--color-accent` pour la semaine en cours du défi, ou « provisoire » en
`--color-muted` pour une autre semaine pas encore verrouillée et, jusqu'au gel
des résultats, la ligne « Finale » : `computed_at` du classement avant le
`locks_at` de la semaine, la dernière pour la Finale, décision du 2026-12-14,
SC-WEB-437), puis ses médailles en
puces (pastille de la place, décorative, la place en toutes lettres et en
gras, « · », le nom de la catégorie ; fond `--color-segment`, arrondies) qui
passent à la ligne, dans l'ordre du serveur (de l'or au bronze, puis l'ordre
des catégories) ; rien n'est recompté. La ligne « Finale »
est mise en avant : fond `--color-accent-soft` sans bordure, trophée et
« Finale » en `--color-accent`, puces sur `--color-surface`. Sans médaille,
l'état vide « Aucune médaille ». En bas, pour qui peut les voir, le bouton secondaire
« Voir les activités » du participant.
En Temps cumulé, en Distance cumulée et en D+ cumulé, chaque ligne et chaque
carte (podium, ma ligne et abandons compris) ouvre de même le panneau des
semaines « Temps de <pseudo> », « Distance de <pseudo> » ou « D+ de <pseudo> »
(« Ton temps », « Ta distance », « Ton D+ » pour soi ; décisions du 2026-12-14,
SC-WEB-438 à 440, repris par Élimination avec SC-WEB-441) : en haut,
« Total » en majuscules `--color-muted` et le total du serveur en
`font-display` 24 px, puis le fuseau
du défi s'il diffère ; ensuite une ligne par semaine donnée, dans l'ordre du
serveur : bordure `--color-border`, rayon de ligne, 44 px de haut au moins,
« Semaine 2 » en gras, ses dates en `--color-muted`, « en cours » en
`--color-accent` tant qu'elle n'est pas verrouillée, et sa valeur à droite
(h:mm, 0:00 sans activité ; en km selon la langue, 12,5 km / 12.5 km, 0 km
sans activité ; en mètres selon la langue, 1 250 m D+ / 1,250 m climbed,
0 m D+ sans activité).
En Élimination, chaque ligne et chaque carte (podium, « En sursis », éliminés
et ma ligne compris) ouvre ce panneau « Progression de <pseudo> » (« Ta
progression » ; SC-WEB-441) : en haut « Progression totale » et la progression
du serveur (+43 km), aucune une fois éliminé ; dans un défi classé en km
cumulés, « Total » et la distance cumulée, sans progression. Chaque semaine a
sa distance à droite et, sous ses dates, son issue en badge (icône et texte) :
« Objectif atteint », « Manqué · quitte ou double » (`triangle-alert`, tons
« À risque »),
« Éliminé » (`circle-x`, tons `--color-out-*`), « Non jugée » (`minus`, tons
neutres), aucun badge en cours (l'API ne marque pas le quitte ou double d'une
semaine : rien n'est déduit) ; « Minimum : 15 km » sauf en semaine non jugée ;
puis « +6 km de progression », ou « Ne compte pas dans la progression » pour
toute semaine que le serveur ne compte pas (base, manquée, quitte ou double,
élimination ; rien dans un défi classé en km cumulés).
Rien n'est recompté. Sans semaine, l'état vide « Aucune semaine ».
En bas, pour qui peut les voir, « Voir les activités » du participant.
Sans médaillé (podium du serveur vide) mais avec des participants classés,
le podium vide : trois places en pointillés (`--color-border-dashed`,
« 1er », « 2e », « 3e » et un rond en pointillés, en `--color-muted`,
masquées aux lecteurs d'écran), puis la phrase « Aucun participant classé
n'a encore de médaille. Le podium se remplit dès qu'une catégorie a ses
premiers classés de la semaine. » (un abandon peut avoir gardé des
médailles), la même dans un défi terminé (cas rare accepté, décision du
2026-12-07) ; sans participant classé, pas de podium : l'état vide du
classement, ou seulement « Abandons » s'il ne reste que des abandons.

### Tableau du classement (web)

🟡 À partir de `lg`, la page Classement présente les participants encore en
course dans un vrai `<table>` (en-têtes `<th scope="col">`) dans une carte
`--color-surface` : colonnes **Rang**, **Participant** (avatar + nom),
**Semaine N** (valeur + barre de 6 px vers l'objectif de la semaine),
**Général** (aligné à droite, chiffres tabulaires) et **Statut** (badge). En
tête de tableau : libellés en majuscules `--color-muted`. Ma ligne : fond
`--color-accent-soft` et contour intérieur 2 px `--color-accent`. Lignes
séparées par une bordure haute `--color-border`, sans fond alterné. Le
tableau défile horizontalement dans sa carte (`overflow-x: auto`) s'il ne
tient pas. Les éliminés suivent dans une grille de cartes pointillées
(`repeat(auto-fill, minmax(280px, 1fr))`). Sous `lg`, la page reste la liste
de lignes de classement avec le sélecteur « Semaine N » / « Général ».

### Avatar

Cercle de 32 px (lignes) avec initiales en 12 px / 700. En V1, initiales
seulement ; la photo arrive avec l'upload d'avatar (V1.1). Le nom est toujours
affiché à côté : l'avatar est `aria-hidden`.

### Tuiles de semaines

Grille de 4 colonnes égales, gap 8 px : « Sem. N », valeur, statut
(« Réussie » en vert, « En cours » en accent avec bord 2 px accent, « À
venir » en pointillés).

### Boutons

- **Principal** : fond `--color-accent`, texte `--color-on-accent` 15 px / 700,
  hauteur 52 px, rayon 26 px. Une seule action principale par écran.
  ✅ « Ajouter une activité » n'est ni un bouton flottant ni sur l'accueil :
  c'est le bouton principal de l'en-tête de « Mes activités », à droite du
  titre (« + Ajouter » en mobile, « + Ajouter une activité » en web)
  (décisions du 2026-11-20, tuile en pointillés remplacée le 2026-11-22,
  SC-WEB-075).
- **Danger** ✅ (décision du 2026-11-21) : forme du bouton principal, fond
  `--color-danger`, texte `--color-on-danger`. Réservé au bouton de
  confirmation d'une action définitive sur des données enregistrées
  (supprimer une activité, un défi ou le compte, abandonner un défi, exclure
  un participant). Quitter l'assistant de création garde le style principal.
  Le libellé dit l'action (« Supprimer », « Abandonner ») : la couleur n'est
  jamais le seul signal, et le focus initial reste sur « Annuler ».
- **Secondaire** : fond `--color-surface`, bordure `--color-border`, hauteur
  40–44 px (« Inviter » en mobile, « Inviter des amis » en web).
- **Icône seule** : 44 × 44, rond.
- Toujours de vrais `<button>` ou `<a href>`, jamais un `div` cliquable.
- **Survol** ✅ (décision du 2026-11-23, SC-WEB-065) : seulement sous
  `@media (hover: hover)` (rien ne reste allumé après un toucher), jamais sur
  un bouton désactivé (`disabled`, `aria-disabled`) ou en cours d'envoi
  (`aria-busy`). Le fond change en 150 ms, sans transition sous
  `prefers-reduced-motion: reduce`. Le focus clavier (`:focus-visible`) ne
  change pas. Un bouton actif a le curseur main, un bouton désactivé le
  curseur normal.

  | Bouton | Clair | Sombre | Utilitaire |
  |---|---|---|---|
  | Principal | `--color-accent-hover` (#9a3412) | `--color-accent-hover` (#fdba74) | `hover-accent` |
  | Danger | `--color-danger-hover` (#991b1b) | `--color-danger-hover` (#fca5a5) | `hover-danger` |
  | Secondaire, icône seule, élément de menu | fond `--color-segment` | fond `--color-segment` | `hover-fill` |
  | Icône seule sur fond `--color-surface-raised` (bandeau d'erreur) | fond `--color-track-raised` | fond `--color-track-raised` | `hover-fill-raised` |
  | Carte ou tuile cliquable, bouton de section d'un défi, puce de filtre inactive | bordure `--color-muted` | bordure `--color-muted` | `hover-border` |
  | Choix d'un formulaire (carte ou puce de radio, case à cocher) non coché | bordure `--color-muted` | bordure `--color-muted` | `hover-choice` |
  | Onglet inactif d'un sélecteur | texte `--color-ink` | texte `--color-ink` | `hover-ink` |
  | Onglet inactif de la barre de navigation | fond `--color-segment` | fond `--color-segment` | `hover-fill` |
  | Lien texte souligné | soulignement de 2 px | soulignement de 2 px | `hover-link` |

  Le texte garde sa couleur (`--color-on-accent`, `--color-on-danger`,
  `--color-ink`, `--color-on-raised`), sauf un texte accent : avec `hover-fill-accent`,
  il passe à `--color-ink` (accent sur `--color-segment` : 4,23:1) ; chaque paire reste au-dessus de 4,5:1
  (`tokens.test.ts`). Les utilitaires sont définis dans `src/styles/index.css`.
  Tout ce qui est cliquable a un survol. Un élément actif (onglet ou puce
  sélectionnés, entrée courante de la navigation, choix coché, carte ou ligne
  « moi » ou à risque) n'en a pas : son état reste visible.

### Sélecteur à onglets (« Semaine 3 » / « Général »)

Conteneur `--color-segment`, rayon 14 px, padding 4 px, colonnes égales.
Onglet actif : fond `--color-segment-active`, ombre légère en clair seulement,
texte `--color-ink` ; inactif : transparent, texte `--color-muted`.
Un choix parmi quelques options est un groupe de boutons radio (composant
`Segmented`) : une légende, visible ou réservée aux lecteurs d'écran, et les
flèches du clavier pour changer d'option. `aria-pressed` reste pour les boutons
qui filtrent une liste (« Mes défis » / « Publics », puces), pour deux choix du
classement (la catégorie, « Total » / « Par semaine ») et pour la langue au
pied de la page d'accueil. En web, il se place
à droite du titre de sa carte (largeur minimale 240 px).

### Carte de WOD « affiche »

🟡 Proposition de SC-WEB-363, construite par SC-WEB-365 (maquettes
`Mobile · Carte de WOD affiche · Programme@2x.png` et `· Saisie@2x.png`, leurs
versions `Mobile sombre` et `Web`) : un WOD lu comme l'affiche d'une box, avec
les seuls jetons de l'app, sans photo ni illustration de personne. Même carte
dans le programme, l'aperçu du formulaire (`WodAside`), le classement d'un
WOD et la saisie. ✅ Un WOD n'a plus de parties notées chacune (Q-N, décision
du 2026-12-13, SC-WEB-417 ; celles de Q-AH n'ont pas de score) : ces
maquettes, qui en montrent, sont à refaire. ✅ Un WOD n'a
plus de nature (Q-X, décision du 2026-12-15, SC-WEB-444) : les maquettes qui en
montrent une sont dépassées sur ce point (celles de cette carte, `Programme`,
`Programme de la semaine`, `Classement d'un WOD` et ses variantes, `Dupliquer
un WOD`, `Séance CrossFit et scores`). ✅ Un WOD se construit d'exercices (Q-AB
à Q-AH, décisions du 2026-12-17, SC-WEB-455, SC-WEB-456 ; maquettes `Web -
Programme de la semaine les 5 affiches.png` et `Mobile - Programme lundi et
mardi.png`) : toutes les maquettes qui montrent une description, dont `Ajouter
un WOD` refaites le 2026-12-15, sont dépassées sur ce point.

- **En-tête** : jour, nom du WOD en gras (son titre, sinon « AMRAP 15 min du
  mardi 8 déc. », SC-WEB-414), puis le **type en grand** (style
  « Type d'un WOD » du tableau de typographie) :
  « AMRAP 20 MIN », « EMOM 12 MIN », « FOR TIME », « TABATA », « MAX · KG »,
  « MAX 10 MIN · CM » (temps imparti d'un Max, ✅ Q-Y, SC-WEB-445), « MAX 10
  MIN · POUCES » (Q-AD) ; dessous, en
  `--color-muted` 14 px / 600, ce qui le règle : icône `timer` et « Time cap
  30 min » (For Time avec cap), icône `repeat` et la variante (« Max reps »,
  « Pire intervalle · 8 × 20 s / 10 s ») ou les séries (« 5 séries · départ
  toutes les 3 min 30 », « 4 séries de 8 reps » d'un Max), et un filet
  `--color-border`.
- **Corps** : une ligne par exercice, la quantité en gras, le nom (exercice
  de base traduit d'après son code, exercice créé tel quel), puis la charge
  ou la hauteur en `--color-muted` : « **10** Box jumps · 30/24 in »,
  « **12/10 cal** Air bike » (hommes/femmes, une valeur si elles sont
  égales) ; reps qui changent : « **21-15-9 reps** de chaque exercice », puis
  les exercices sans quantité ; AMRAP d'un exercice sans quantité : « **Max
  reps** Bar muscle-ups ». Plusieurs parties : un intertitre en petites
  capitales par partie (« PARTIE 1 · UNE FOIS », « PARTIE 2 · 3 SÉRIES »,
  « TOURS JUSQU'À LA FIN » pour la dernière d'un AMRAP). Puis l'encadré
  « Version assouplie (Scaled) » (fond `--color-segment`, rayon 14 px, titre
  en petites capitales), les seuls exercices qui changent, et l'encadré
  « Coach » (fond `--color-bg`, bordure `--color-border`, rayon 14 px, icône
  `message-square`, libellé « COACH » en `--color-muted`). Sans version
  assouplie ou sans note, aucun bloc vide. Plus de description (✅ Q-AB) ni de
  bandeau de nature (✅ Q-X).
- **Résumé sur une ligne** (listes de la saisie d'une activité et de l'étape
  « WODs » de la création, SC-WEB-456) : « 5 séries : 60 Double unders, 20
  Toes-to-bar, 10 Box jumps », « 1000 m Run, puis 3 séries : 15 Thrusters,
  12 Toes-to-bar », « Shoulder press, 4 séries de 8 reps ».
- **Saisie** (maquettes `Mobile - Valider - …` et `Web - Valider un WOD - un
  temps par série.png`) : la case du WOD coché s'ouvre sur Rx / Scaled en
  sélecteur à onglets, au-dessus des exercices qu'il change (sauf un Max),
  avec « Valeurs femmes, d'après ton profil. » quand les valeurs hommes et
  femmes diffèrent ; puis la carte, aux valeurs de la division et du niveau
  choisis (les deux sans division), sans encadré « Version assouplie »
  (SC-WEB-470) ; puis le texte explicatif du type
  (icône `info`, fond `--color-segment`, rayon 14 px), les champs du score
  selon le type, l'unité dans le champ : AMRAP, « Tours » et « Reps du tour
  entamé » ; EMOM Death by, « Minutes réussies » et « Reps de la minute
  ratée » ; For Time et EMOM Temps cumulé, min et s (For Time avec cap :
  case « Pas fini avant le cap », qui les remplace par les reps) ; EMOM Max
  reps et Tabata, un champ de reps nommé d'après la variante (« Reps du
  second mouvement », « Total des 8 intervalles », « Ta plus petite
  série ») ; Max, un champ de valeur, l'unité du WOD dedans (« kg », « lbs »,
  « cm », « in »), sans Rx / Scaled (SC-WEB-419) ; For Time à départ régulier,
  case « Je n'ai pas fini toutes les séries à temps », une ligne min et s par
  série (« Série 1 »…), puis « Total » en grand, « Total (4 sur 5) » pendant
  la saisie (SC-WEB-471) ; des repères sous les champs (« Un tour fait 24
  reps. », « sur 100 », SC-WEB-472) ; sauf pour un Max, « Rx passe toujours
  devant Scaled. » en `--color-muted`. Le résumé reprend le type (« AMRAP
  20 min ») et le score en grand chiffre (« 14 + 22 », pastille Rx).
- **Accessibilité** : titres dans l'ordre, sous le titre de la page : le
  type du WOD ; en saisie, seul le nom du WOD est le libellé de la case, la carte
  ouverte et ses champs viennent après lui, hors du libellé ; le type lu
  en entier (« AMRAP 20 min », pas l'abréviation seule) ; les intertitres de
  partie sont des titres du niveau suivant ; en saisie, Rx / Scaled précède
  les exercices dans l'ordre de lecture, et chaque champ d'une série est
  nommé (« Série 1, minutes ») ; icônes décoratives `aria-hidden`.

### Bandeau d'erreur

🟡 Pour une erreur qu'aucun écran n'affiche lui-même (une action qui échoue, un
rafraîchissement raté alors que l'écran montre déjà des données) : bandeau en
haut de page, fond `--color-surface-raised`, texte `--color-on-raised`, rayon
14 px, message traduit (`errors.<code>`, repli `errors.unknown`) et bouton de
fermeture de 44 × 44 avec `aria-label`. `role="alert"` pour qu'il soit
annoncé. ✅ Il disparaît au changement de page. Une erreur de chargement reste
affichée par l'écran (état d'erreur avec « Réessayer »). En web, il reste dans
le conteneur de 1120 px, sous la barre de navigation.

### Barre de navigation

**Mobile** (< `md`) : en bas, 72 px, fond `--color-surface`, bordure haute :
**Défis**, **Activités**, **Profil** en V1 (**Badges** s'ajoute en V1.1, entre
Activités et Profil), icône au-dessus du libellé. Onglet actif en
`--color-accent` avec `aria-current="page"`. ✅ Un onglet (mobile et web) reste actif sur les
pages qui en dépendent : **Défis** sur la page d'un défi (et ses sections) et
sur la création d'un défi, **Activités** sur l'ajout et la modification d'une
activité, **Profil** sur la section d'administration, qu'on ouvre depuis le
profil (décision du 2026-11-26, SC-WEB-123) ; pour un compte qui n'est pas
admin, la page y est introuvable et aucun onglet n'est actif. Dans un
`<nav aria-label="Navigation principale">`.

✅ **Web** (à partir de `md`) : la même barre passe en haut de page, icône à
gauche du libellé. Barre de 64 px, fond `--color-surface`, bordure basse
`--color-border`, contenu dans le conteneur de la page (1120 px maximum). À
gauche, le nom de l'application (pastille 32 px `--color-accent` avec l'icône
`trophy` en `--color-on-accent`, puis « Olympish »), lien vers
l'accueil ; puis les onglets : 44 px de haut, padding 0 14 px, rayon 10 px,
texte 14 px ; actif en `--color-accent` sur fond `--color-accent-soft`,
inactif en `--color-muted`. La barre passe à la ligne plutôt que de déborder.

Les réglages (langue, thème, déconnexion) sont dans l'onglet Profil ; le thème
(système, clair ou sombre) est mémorisé sur l'appareil.

## Écrans de référence

Captures dans `docs/design/maquettes/` (local, hors git) : `accueil.png`, `classement.png`
(mobile clair), `*-sombre.png` (mobile sombre), `*-web.png` (web à
1280 px) ; accueil : `Web · Défis (mes défis)@2x.png` et
`Mobile mes defis.png` ; page d'un défi : `Web · Page d'un défi · catégories@2x.png` et
`Mobile · Page d'un défi · catégories@2x.png`.

1. **Accueil « Défis »** (maquettes `Web · Défis (mes défis)@2x.png` et
   `Mobile mes defis.png`, décisions du 2026-11-22)
   - En-tête : « Salut <prénom> » (sinon le pseudo, sinon rien) puis le titre
     « Défis » ; « + Créer un défi » en bouton principal à droite du titre à
     partir de `md`, en bouton flottant au-dessus de la barre de navigation
     en mobile. Plus de tuile « Créer un défi » en fin de liste ; une liste
     vide propose le même bouton.
   - Onglets « Mes défis » (par défaut) / « Publics », puis puces de statut
     avec compteur (`counts` de l'API, quel que soit le filtre) : « Tous 4 ·
     En cours 2 · À venir 1 · Terminés 1 » ; défilement horizontal en mobile,
     à droite des onglets en web.
   - Sous « Tous », une section par statut (« En cours », « À venir »,
     « Terminés », dans cet ordre, absente quand son compteur vaut 0), chacune
     avec sa requête et son « Charger plus » ; ordre des cartes = ordre du
     serveur. Une puce choisie montre sa seule section.
   - Grille de cartes de 340 px au plus à partir de `md`, une colonne en
     mobile. « Publics » montre les mêmes cartes ; les lignes « où tu en es »
     n'existent que pour un défi où je participe.
   - Carte en cours : titre ; badge « À risque » et bordure
     `--color-risk-border` quand l'élimination est à risque ; méta
     « Public · 8 participants · tu l'as créé » (fuseau nommé en tête s'il
     diffère) ; bandeau sombre « Semaine 3 sur 4 · se termine dimanche 29 nov.,
     23:59 », dernière minute de la semaine (« Sem. » et jour abrégé en
     mobile, `week_count` ; décision du 2026-11-30) ; une ligne par
     catégorie : nom et rang « 4e sur 8 » ; élimination : badge de statut,
     « 18 km / 25 km » et barre (en sursis : badge « Quitte ou double »
     et « Quitte ou double : 20 km pour rester en lice »), ou la distance de
     la semaine et « Pas de minimum en semaine 1 », ou « Éliminé en semaine N » ; Grand prix :
     points provisoires sous le nom. Défi CrossFit (absent des maquettes) : une
     ligne par classement du WOD, « WOD · Hommes » puis « WOD · Scratch »
     (scratch seul sans division), points provisoires sous le nom comme le Grand
     prix (SC-WEB-215, décision du 2026-12-02).
   - Carte à venir : badge « Tu as abandonné » (« Abandonné » en mobile) ;
     icône calendrier et « Commence mardi 1 déc. · dans 9 jours » (jours
     comptés dans le fuseau du défi) ; « Du … au … · Public · 1 participant ·
     tu l'as créé ».
   - Carte terminée : fond de la page ; icône médaille et « 2e en distance
     cumulée · ton meilleur résultat » (`best_result`, « ton meilleur
     résultat » masqué en mobile, ligne absente quand il est null) ;
     « Terminé le 31 oct. 2026 · Privé · 5 participants ».
2. **Page d'un défi** (maquettes `Web · Page d'un défi · catégories@2x.png`
   et `Mobile · Page d'un défi · catégories@2x.png`, décisions du 2026-11-21)
   - En-tête : retour (flèche seule en mobile, « ‹ Mes défis » à partir de
     `md`) ; titre ; à droite « Inviter des amis » (bouton secondaire, rond à
     icône seule en mobile, selon les droits d'invitation) et un bouton rond
     « … » (menu des actions du rôle : Modifier et Supprimer pour un
     créateur, Abandonner pour un participant actif d'un défi non terminé ;
     absent s'il est vide) ; méta « 8 participants · 4 catégories · Semaine 3
     sur 4 » (`participant_count`, `categories`, `current_week`,
     `week_count`) et pastille « Tu participes » (participant actif) ;
     description. Plus de pastilles de statut ni de rôle.
     ✅ « + Ajouter une activité », bouton principal (le même que « Mes
     activités »), pour un participant actif d'un défi en cours seulement
     (`my_status`, `status`) : à gauche d'« Inviter des amis » à partir de
     `md`, sur sa propre ligne sous le titre en mobile (quatre boutons ne
     tiennent pas sur une ligne avec le texte à 200 %) (décisions du
     2026-12-07, SC-WEB-313).
   - Bandeau de clôture pleine largeur (défi en cours) : « Semaine 3 · se
     termine dimanche 29 novembre à 23:59 », dernière minute de la semaine
     (fuseau du défi, nommé s'il diffère ; décision du 2026-11-30)
     et « Classements mis à jour : … » (`computed_at`). Défi terminé : à sa
     place, la ligne « Résultats définitifs » une fois la dernière semaine
     verrouillée (`locks_at`, 7 h le lendemain) ; avant, « Le défi s'est
     terminé le 29 nov. 2026. Les résultats deviennent définitifs lundi 30 novembre à 07 h » (décision du
     2026-12-28, SC-WEB-510). Défi à venir : rien.
   - « Où tu en es » (participant actif d'un défi commencé) : d'abord la
     carte « Général » (sauf CrossFit) : icône médaille, les trois médailles
     en grand (pastille et nombre, or, argent, bronze ; un nombre nul en
     `--color-muted`), « médailles sur 4 catégories », rang « 3e sur 8 » ;
     puis une carte par catégorie dans leur ordre : libellé en majuscules avec icône, grand chiffre, sous-titre,
     rang « 4e sur 8 » (`ranked_count`) ; élimination : « 18 km / 25 km »,
     barre, progression totale (« +43 km de progression ») quand le serveur
     la donne, badge de statut, bordure à risque ; en sursis, badge « Quitte
     ou double » sous le libellé et « pour rester en lice, en course, cette
     semaine » ; Grand prix : points et
     points provisoires. ✅ Les cartes sont le choix du classement (décisions
     du 2026-12-14, SC-WEB-430) : phrase « Choisis une vignette pour voir son
     classement. » sous le titre ; toutes visibles en grille (2 colonnes en
     mobile, 3 à partir de `md`), sans défilement de côté ; chaque carte est
     un lien avec un rond à cocher décoratif en haut à droite (`aria-current`
     porte l'état), coché (icône `Check`)
     sur le classement affiché (le général par défaut, sauf CrossFit), qui a
     aussi la bordure accent et le fond accent léger ; aucune n'est cochée
     sur les pages Activités et Participants.
   - ✅ Sections du défi, sans barre d'onglets (décisions du 2026-12-14,
     SC-WEB-430) : Programme (défi CrossFit), Activités et Participants (avec
     le nombre de participants) sont des boutons en haut de la carte « Détails » à partir
     de `md`, sous le titre du défi en mobile (44 px de haut au moins) ;
     celui de la section ouverte a
     `aria-current="page"` et la bordure accent (Participants aussi sur la
     page d'un participant). Une carte « Où tu en es » ramène au classement ;
     sans cartes (visiteur, abandon), un bouton « Classement » vient en
     premier. Programme et Activités seulement pour qui peut les lire. Les adresses ne
     changent pas.
   - Colonne de gauche : la section ouverte, avec son titre. Classement :
     carte « Classement · <catégorie> » avec la phrase de la catégorie,
     podium (3 colonnes, ex æquo compris), « Suite du classement », « En
     sursis » (seulement s'il a des membres) et « Éliminés ». Sans cartes (visiteur, abandon), un
     sélecteur à onglets choisit la catégorie. « Activités du défi » :
     groupées par semaine du défi, sous un titre « Semaine 3 » (« · en
     cours » pour la semaine en cours d'un défi en cours), d'après la semaine
     que donne l'API ; une semaine coupée par une page n'a qu'un titre.
   - Sous la section, « Comment on gagne » : d'abord la carte « Général »
     (icône médaille sur `--color-surface`, fond `--color-accent-soft` sans
     bordure visible : des médailles par podium de la semaine et par podium
     final de chaque catégorie, ex æquo compris, « Le plus d'or gagne, puis… »), puis une carte par
     catégorie (règle, réglages figés, « Le plus de … gagne ») ; colonne de
     droite, « Détails » (période, durée, fuseau, visibilité, invitations,
     sport de référence) ; en mobile, dans cet ordre sous le classement.
     Mêmes encarts que la page d'un défi à venir (décision du 2026-11-22).
   - Défi CrossFit : la carte « WOD » seule (icône `dumbbell`, barème et
     règles en liste, types dont Max ; Q-U, décision du 2026-12-13,
     SC-WEB-413) de « Comment on gagne » reprend les textes de « Règles des
     catégories » des maquettes `Web · Page d'un défi CrossFit@2x.png` et
     `Mobile · Page d'un défi CrossFit@2x.png`, avec le scratch, absent des
     maquettes (SC-WEB-157) ; ces maquettes, qui montrent encore une
     deuxième catégorie, sont à refaire.
     Classement du WOD (SC-WEB-209) : sélecteur à onglets « Hommes », « Femmes »,
     « Scratch » sous la phrase de la catégorie ;
     au-dessus en mobile, à sa gauche en web, « Général » / « Semaine N » (ouvre
     celle en cours, la dernière une fois le défi terminé, puis nomme la
     choisie), avec la mise en page du général et une phrase « provisoires » ou « acquis »
     (SC-WEB-164) ; dessous, dans la même colonne, les puces S1…Sn du Programme
     pour les semaines commencées, sans puces au général ni pour une seule
     semaine (SC-WEB-214, décision du 2026-12-02). Troisième choix « Par WOD »,
     pour les membres (comme le Programme) : mêmes puces, puis les WODs de la
     semaine par jour, ceux d'un jour sous son titre dans l'ordre de création
     (SC-WEB-415), chacun nommé (SC-WEB-414) et ouvrant son classement, sans
     sélecteur Hommes/Femmes/Scratch (SC-WEB-245) ; points et points provisoires
     comme le Grand prix, avec la phrase qui dit quand ils sont acquis. Ouvert
     sur la division de la personne, sinon sur le scratch (SC-WEB-212). ✅ Si
     le classement entier ne charge pas, cet onglet (sans division dans
     l'adresse) et la page « Classement d'un WOD » affichent une erreur avec
     « Réessayer » à la place du choix de la division, jamais une division
     devinée ; dans l'onglet, une division donnée par l'adresse s'affiche quand
     même, comme la liste « Par WOD » demandée par l'adresse, sans division
     (décision du 2026-12-08, SC-WEB-338).
     « Où tu en es » : une carte par classement du WOD, « WOD · Hommes » puis
     « WOD · Scratch » (absente des maquettes), avec points, « + 33 pts
     provisoires » comme le Grand prix et « 2e sur 5 », sans « cette semaine » ni
     « hommes » des maquettes ; sans division, le scratch seul. Une carte ouvre
     le classement général (SC-WEB-165, décision du 2026-12-02).
     Page « Classement d'un WOD » (`Mobile · Classement d'un WOD@2x.png`, même
     colonne en web ; SC-WEB-246) : la carte du WOD (« Carte de WOD
     « affiche » »), puis en gras la règle de gain et « Rx passe devant
     Scaled. » (pas la phrase de la maquette) ; un Max : la valeur la plus
     haute d'abord, avec son unité, sans phrase ni pastille Rx (SC-WEB-419).
     For Time à un temps par série (Q-AG, SC-WEB-473, pas de maquette) : le
     total (« 12:48 »), sinon « 3 séries sur 5 · 7:13 », « 0 série sur 5 » ;
     les temps de chaque série dans l'encart du WOD des activités seulement,
     en `--color-muted` (« 2:02 · 2:26 · 2:45 · – · – », chaque « – » lu
     « série N pas finie »).
     Classement calculé avant le `locks_at` de la semaine : « points
     provisoires » à droite de « PODIUM », et « Les points deviennent
     définitifs … » (fuseau du défi, nommé s'il diffère) sous le classement, en
     `--color-muted` ; rien une fois la semaine verrouillée.
     Dessous, « PAS ENCORE DE SCORE » (SC-WEB-247) : les participants que
     l'API donne (`unscored`, pour tout lecteur, vide une fois la semaine
     verrouillée), lignes en pointillés comme « A abandonné »
     (`--color-border-dashed`) mais avatar et nom pleins, « Toi » pour la
     personne, et à droite en `--color-muted` « jusqu'au 7 déc., 7:00 » (le
     `locks_at`, fuseau du défi, nommé sous la liste s'il diffère et que la
     note des points ne le nomme pas déjà, pas le « jusqu'à dimanche » de la
     maquette) ; rien quand la liste est vide.
     Création, étape 3 (`Mobile · Créer un défi · étape 3@2x.png`, à refaire) :
     la carte WOD seule, toujours incluse (Q-U, SC-WEB-412) ; « Bon à savoir »
     aussi en mobile (SC-WEB-178).
     Section « Programme » (`Web - Programme de la semaine les 5
     affiches.png`, `Mobile - Programme lundi et mardi.png`, décisions du
     2026-12-17 ; les maquettes `Programme` plus anciennes sont dépassées) : les WODs d'un
     jour l'un sous l'autre, dans l'ordre de création, sous un seul titre de
     jour (✅ Q-M, décision du 2026-12-13, SC-WEB-415) ; chaque WOD, la carte
     « affiche » (SC-WEB-417).
     « Valider ce WOD » (SC-WEB-483) : lien en bouton bordé sur la carte, avant
     « Classement », quand le participant peut saisir ce WOD (README §2,
     Activités) ; déjà saisi : « Modifier mon résultat ».
     Choix de la semaine (SC-WEB-180) : puces S1…Sn (44 px, rayon 10 px,
     `aria-pressed`), sous les dates en web, au-dessus du titre en mobile, où
     elles défilent sur une ligne ; la choisie en `--color-accent` sur
     `--color-accent-soft`, bordure de 2 px ; les suivantes (créateurs) en
     `--color-muted`, bordure en tirets, « à venir » pour les lecteurs d'écran ;
     pas de puces pour une seule semaine. Jour en cours, dans le fuseau du défi
     (SC-WEB-182) : pastille « Aujourd'hui » (`--color-accent` sur
     `--color-accent-soft`) après la date et bordure de 2 px en
     `--color-accent`, en tirets sans WOD.
     « + Ajouter un WOD » (SC-WEB-220), bouton principal pour les créateurs tant
     qu'un jour reste, aujourd'hui ou à venir, même avec des WODs (Q-M) : sous les dates en web ; en
     mobile, flottant en bas à droite tant que le programme est à l'écran, posé
     à sa fin. ❓ Lien « Ajouter » par jour de la maquette
     web : pas encore fait, à décider.
     « Modifier » (SC-WEB-240, pas de maquette, décision du 2026-12-03) : lien
     texte en `--color-accent`, souligné, comme ceux du récapitulatif de
     création, en haut à droite de chaque WOD, zone de 44 px, nommé
     « Modifier » et le nom du WOD (SC-WEB-414) ; pour les créateurs, tant que le WOD est modifiable
     (`editable` du WOD : jusqu'au verrouillage de sa semaine, 7 h le premier
     jour de la semaine suivante, avec ou sans score ; SC-WEB-234, SC-WEB-342,
     SC-WEB-368).
     « Dupliquer » (✅ Q-W, décision du 2026-12-13, SC-WEB-421, pas de
     maquette) : même lien, à côté de « Modifier », pour les créateurs, sur
     tout WOD, même d'une semaine verrouillée ; libellé accessible
     « Dupliquer le WOD {nom du WOD} » ; il ouvre « Ajouter un WOD » prérempli (type,
     réglages, exercices, séries, parties, nom, note du coach), le jour vide : la
     liste commence par « Choisis un jour » (désactivé), « Publier » sans jour
     dit « Choisis un jour, aujourd'hui ou plus tard. » sous le jour, et
     l'aperçu n'affiche le jour qu'une fois choisi (SC-WEB-421).
     Page « Modifier le WOD » (SC-WEB-239) : celle d'« Ajouter un WOD », remplie,
     avec « Enregistrer » ; le jour du WOD reste dans la liste même passé. Un
     WOD disparu ou devenu non modifiable laisse le titre et une phrase.
     WOD dont un résultat compte (`has_counting_result`, SC-WEB-234,
     SC-WEB-404, pas de maquette) : le jour est grisé (`disabled`, fond
     `--color-segment`), sa phrase d'aide remplacée par « Un résultat de ce WOD
     compte déjà : le jour ne change plus. » ; le nom et la note du coach
     restent modifiables (SC-WEB-416) ; les exercices, les séries, les parties
     et le départ sont grisés comme le type, sans ajout, retrait ni
     déplacement, avec « Un résultat de ce WOD compte déjà : ses exercices ne
     changent plus. » (Q-AI, SC-WEB-467). Le type du WOD et ses
     réglages, unité et temps imparti d'un Max compris (SC-WEB-418, SC-WEB-445), sont
     grisés (`disabled`, fond `--color-segment`, texte `--color-muted`, curseur
     interdit, sans survol), le type choisi gardé en `--color-accent`, et « Un
     résultat de ce WOD compte déjà : son type ne change plus. » sous le rappel
     Rx (SC-WEB-344, Q-H) ; jamais pour un admin. Sans résultat qui compte, le WOD se modifie
     entièrement. Verrou lu à l'ouverture : un résultat qui compte arrivé
     pendant la saisie est refusé par le serveur, les champs restant libres.
     « Supprimer le WOD » (SC-WEB-235, pas de maquette) : sous une bordure en bas
     du formulaire, bouton de 44 px bordé en `--color-danger` (`trash-2`) tant
     qu'aucun résultat ne compte, confirmé par `ConfirmDialog` danger ; sinon,
     sa phrase en `--color-muted` ; un refus dessous, focalisé.
     Page « Ajouter un WOD » (créateurs, SC-WEB-183 ; maquettes `Web · Ajouter
     un WOD@2x.png` et `Mobile · Ajouter un WOD@2x.png`, refaites le 2026-12-15
     pour le temps d'un Max et le nom ou la description, dépassées par les
     exercices ; maquettes du 2026-12-17 : `Web - Créer un WOD - Lundi For
     Time en séries.png`, `· Mardi 100 back squats.png`, `· en plusieurs
     parties.png`, `Mobile - Créer - Lundi For Time en séries.png`, `· Lundi
     Max.png`, `· Mardi AMRAP.png`, `· For Time en plusieurs parties.png`,
     `· AMRAP en plusieurs parties.png`) : en mobile, croix à
     gauche du titre et nom du défi dessous ; en web, « ‹ nom du défi » au-dessus
     du titre. Le titre reste pendant le chargement, l'erreur et le refus d'accès,
     celui-ci avec « ‹ nom du défi » vers le défi, en mobile aussi (SC-WEB-192).
     Encart en tirets quand aucun jour ne reste, aujourd'hui ou à venir. Formulaire
     (SC-WEB-189) dans une carte en web, sans carte en mobile : d'abord « Type
     du WOD » (SC-WEB-344, pas de maquette), cinq cartes radio (AMRAP, For
     Time, EMOM, Tabata, Max ; une colonne en mobile, deux en web), chacune avec son
     nom en gras et son texte explicatif en `--color-muted` 14 px, aucune
     choisie au départ, puis en `--color-muted` « Rx passe toujours devant
     Scaled. », caché sous un Max ; sous un AMRAP, « Temps imparti », champs « min » et « s » côte
     à côte, 360 px au plus en web, de 1 min à 4 h, l'erreur sous les deux
     champs, tous deux en erreur (SC-WEB-377) ; sous un For Time, de même,
     « Time cap (facultatif) », 1 s à 4 h (SC-WEB-378), caché avec un départ
     régulier, et « Nombre de séries », 1 par défaut (SC-WEB-463), dès 2
     séries « Départ toutes les (facultatif) », min et s, à côté en web,
     dessous en mobile, avec sa phrase (« 5 séries, 17 min 30 en tout. … »,
     SC-WEB-465) et la case « Les reps changent à chaque série (ex.
     21-15-9) », qui ouvre un petit champ par série (SC-WEB-463) ; sous un EMOM, « Variante », trois
     cartes comme celles du type, chacune avec son texte, aucune choisie au départ
     (SC-WEB-379), puis « Durée », un champ « min », 360 px au plus en web,
     de 1 à 240 minutes entières (SC-WEB-382) ; sous un Tabata, « Variante »,
     deux cartes de même, « Total » choisie au départ (SC-WEB-380) ; sous un
     Max (SC-WEB-464), « Exercice » (un seul, « Choisir l'exercice »),
     « Résultat en », cartes des seules unités de l'exercice (lbs et kg, ou
     in et cm), aucune choisie au départ, « Séries » et « Reps (facultatif) »,
     dès 2 séries « Départ toutes les (facultatif) », et le texte « Ta meilleure charge, ou ta meilleure hauteur, dans
     le temps imparti s'il y en a un. Saisis-la dans l'unité du WOD. La plus
     haute gagne. » (SC-WEB-418), puis « Temps imparti (facultatif) », champs
     « min » et « s » comme ceux d'un AMRAP, de 1 min à 4 h, avec l'aide « Le
     temps donné pour atteindre son max. Il s'affiche avec le WOD et ne change
     pas le classement. » (✅ Q-Y, décision du 2026-12-15, SC-WEB-445) ; tous
     grisés avec le type ; puis « Exercices » (✅ Q-AB à Q-AE, décisions du
     2026-12-17), l'aide « Dans l'ordre du WOD. « idem » : la même valeur que
     les hommes, ou que la version Rx. », une carte numérotée par exercice,
     ouverte ou repliée par son titre (repliée, ce qu'elle contient), avec
     les lignes « Reps », « Distance » ou « Calories », « Charge » et
     « Hauteur » qu'il demande, colonnes « HOMMES » et « FEMMES » (vide :
     « idem »), l'unité à droite (SC-WEB-458, SC-WEB-459), le lien « Ajouter
     une version assouplie (Scaled) », encadré fond `--color-bg` avec
     « Exercice » (« Le même », ou un autre) et les mêmes lignes, une croix le
     retire (SC-WEB-461), et en bas monter, descendre, dupliquer, retirer
     (44 px, nommés « Monter l'exercice {nom} » et de même, SC-WEB-462), le
     titre de la carte étant un bouton `aria-expanded` ; « Ajoute au moins un exercice. » sans exercice
     (SC-WEB-468) ; « + Ajouter un exercice », bouton bordé, ouvre la feuille
     « Ajouter des exercices » (maquettes `Web -` et `Mobile - Choisir les
     exercices.png`, `· Exercice absent de la liste.png`, `· Créer un
     exercice.png`, `· Exercice créé prêt à ajouter.png`) : « Chercher un
     exercice », juste dessous le bouton en tirets « Créer un exercice »
     (SC-WEB-460), « MES EXERCICES » puis « TOUS LES EXERCICES » en cases à
     cocher, ce que chacun demande à droite, « Ajouter 3 exercices » toujours
     visible en bas (SC-WEB-457) ; pour un For Time ou un AMRAP sans départ
     régulier, « + Ajouter une partie » (« Ajouter une partie avant les
     tours » pour un AMRAP), puis une section par partie avec ses séries et
     ses exercices et la phrase du résultat unique (✅ Q-AH, SC-WEB-466) ;
     puis le jour (aujourd'hui et chaque jour à venir non
     verrouillé, même avec des WODs ; le jour choisi y reste, refusé, s'il passe
     pendant la saisie), « Nom du WOD (facultatif) », l'aide « Sans nom, le WOD
     s'appelle par son type et son jour. », et note du coach (facultative) ;
     plus de description (✅ Q-AB, SC-WEB-468, qui remplace Q-Z) ni de nature
     (✅ Q-X, SC-WEB-444) ;
     puis la phrase des classements en `--color-muted` (trois classements, hommes, femmes et scratch, top 10 de
     chacun).
     « Publier le WOD » sur toute la largeur en mobile ; en web, sous un filet,
     avec « Annuler » ; le refus du serveur au-dessus (SC-WEB-193). Un champ
     refusé porte aussi son erreur, le premier prend le focus ; semaine
     terminée : sous le jour seulement (SC-WEB-190). Quitter une saisie
     commencée demande confirmation, pas après la publication (SC-WEB-195).
     À partir de `lg`, colonne de droite « Aperçu dans le programme » (le WOD
     comme le programme le montre, mis à jour pendant la saisie) et « Bon à
     savoir » ; avant `lg`, ses deux premières phrases sous le bouton. Malgré les
     maquettes, un WOD d'une semaine suivante se voit au début de sa semaine
     (SC-WEB-187).
2 bis. **Page d'un défi à venir** (maquettes `Web · Défi à venir@2x.png` et
   `mobile defis a venir.png`, décisions du 2026-11-22)
   - En-tête : pastilles « À venir · Public/Privé · Tu participes » au-dessus
     du titre, description ; « Inviter des amis » en bouton principal et
     menu « … » à droite. Pas de ligne de faits.
   - Bandeau « Départ dans » (fond `--color-surface-raised`) : compte à
     rebours jours / h / min, départ dans le fuseau du défi (nommé s'il
     diffère), « N semaines, jusqu'au … inclus » (`week_count`), frise
     S1…Sn (dates de chaque semaine : à venir du backend, SC-API-143), phrase
     « Seules les activités faites à partir du départ compteront ».
   - Pas de sections avant le départ (ni boutons ni onglets). Colonne principale :
     pour les créateurs d'un défi CrossFit seulement, la carte « Programme » (celle
     de la section, ouverte à la semaine 1, toutes les semaines « à venir », avec
     « + Ajouter un WOD » ; pas de maquette, SC-WEB-186), puis carte
     « Participants » (inscrits seulement : invitations par lien), « Comment
     on gagne » (la carte « Général » d'abord, comme sur la page d'un défi
     commencé, puis une carte par catégorie : icône, règle, « Le plus de …
     gagne »).
     Colonne latérale : « Détails » (période, durée, fuseau, visibilité,
     invitations, sport de référence) puis, pour un créateur, la carte
     pointillée « Tu as créé ce défi » (titre et description modifiables)
     avec « Modifier le défi ». En mobile, tout s'empile dans cet ordre.
   - L'encart du lien d'invitation de la maquette n'est pas fait.
   - Onglet « Activités » et activités d'un participant (maquettes `Web ·
     Activités du défi avec scores de WOD@2x.png` et `Mobile · Activités d'un
     participant avec scores@2x.png`, à refaire, SC-WEB-207) : sous la durée, l'encart
     de chaque WOD du défi (fond `--color-bg`, sans nom du défi) : son nom
     (titre, sinon « AMRAP 15 min du mardi 1 déc. », SC-WEB-414), son résultat
     et la pastille Rx (fond `--color-segment`) ou Scaled (bordure
     `--color-muted`) ; un Max, sa valeur et son unité, sans pastille
     (SC-WEB-419).
3. **Classement**
   - Mobile : retour, titre et nom du défi ; sélecteur « Semaine N » /
     « Général » ; phrase de contexte (objectif, clôture et fuseau) ; liste
     classée ; section « Éliminés ».
   - Web : lien « ‹ Nom du défi » ; titre et phrase de contexte ; tableau du
     classement (semaine et général côte à côte, donc sans sélecteur) ;
     éliminés en grille.

4. **Création d'un défi** (maquettes `CreerDefi1.png` à `CreerDefi4.png` et
   `WebCreerDefi1.png` à `WebCreerDefi4.png`, SC-WEB-073, décisions du
   2026-11-22 ; étape « WODs » : `Web · Créer un défi · étape 4 WODs@2x.png`,
   `· étape 4 saisie d'un WOD@2x.png`, `· étape 5 vérifier@2x.png`, leurs
   versions `Mobile` et `Mobile · Créer un défi · étape 4 sans WOD@2x.png`,
   décisions du 2026-12-15)
   - Assistant en 4 étapes : Infos, Dates, Catégories, Vérifier ; ✅ 5 pour un
     défi CrossFit, « WODs » entre Catégories et Vérifier (Q-AA, SC-WEB-447),
     « Étape N sur 5 ». Mobile :
     croix « Quitter la création » à gauche du titre, « Étape N sur 4 · Nom »
     (« sur 5 » pour un défi CrossFit)
     au-dessus d'une barre d'un segment par étape, boutons « Retour » / « Suivant »
     tenus en bas de l'écran, au-dessus de la barre de navigation. Web : lien
     « ‹ Défis », étapes numérotées (coche une fois faites), formulaire dans
     une carte (« Étape N sur 4 », ou sur 5, + titre de l'étape), « Annuler » à
     l'étape 1 ; à partir de `lg`, colonne de droite « Aperçu dans la liste
     des défis » (pastilles « En cours » si le premier jour est aujourd'hui,
     sinon « À venir », et visibilité ; titre ; période ; catégories ; sport
     de référence) et encadré « Bon à savoir » propre à l'étape.
   - Infos (« Le défi ») : titre avec compteur « 14 / 80 », description,
     visibilité en cartes radio (côte à côte en web), « Les participants
     peuvent inviter » en interrupteur, activé par défaut.
   - Dates (« Quand ça se passe ») : durée en compteur − / +, premier jour,
     fuseau ; bloc « Calendrier du défi » : premier et dernier jour en toutes
     lettres, jour et fuseau où commence chaque semaine, une tuile par
     semaine (2 colonnes en mobile, 4 en web).
   - Fuseau (SC-WEB-177, décision du 2026-12-01, maquettes à venir) : champ de
     recherche, aussi par pays (SC-WEB-175), avec liste de suggestions
     « Ville — nom du fuseau · Pays » dessous (forme à valider sur la maquette ;
     le pays propre du fuseau seul, aucun pour UTC), groupées par région ; les
     fuseaux propres au pays cherché et leur région d'abord, puis ceux qu'il
     partage (décision du 2026-12-02) ; un texte sans choix dans la liste est
     refusé, Échap rend le fuseau précédent ; option active sur
     `--color-segment` avec contour accent, fuseau choisi en gras ; « Aucun
     fuseau ne correspond. » sous le champ. Même champ dans les réglages admin.
   - Catégories (« Comment on gagne ») : sport de référence, puis une carte
     par catégorie (icône, nom, règle, interrupteur ; temps cumulé « Toujours
     inclus ») avec ses réglages dedans une fois activée ; critères du Grand
     prix en puces à cocher, barème en cartes radio.
   - WODs (« Les WODs », défi CrossFit seulement, facultative, ✅ Q-AA) : la
     phrase « Ajoute les WODs que tu connais déjà. C'est facultatif : tu
     pourras en ajouter tout au long du défi, depuis le Programme. », puces
     S1…Sn comme celles du Programme, « Semaine N du … au … » (nombre de WODs à
     droite en web), les WODs groupés par jour, chacun dans une carte : nom en
     gras (titre, sinon type et jour), dessous en `--color-muted` le type et ses
     réglages (« Max 10 min · cm ») et le résumé de ses exercices sur une
     ligne (SC-WEB-456), liens
     « Modifier », « Dupliquer », « Retirer » (SC-WEB-448), zones de 44 px,
     nommés « Modifier le WOD {nom du WOD} » et de même ; semaine vide :
     encart en tirets « Pas encore de WOD en semaine N. » ; « + Ajouter un
     WOD » en bouton bordé accent (SC-WEB-452). Il ouvre dans l'assistant
     (« ‹ WODs », sous-titre « Ajouter un WOD ») le formulaire d'« Ajouter un
     WOD », exercices compris (SC-WEB-469), bouton « Ajouter au défi » et
     « Annuler ». Bon à savoir : « Les
     participants voient les WODs de la semaine en cours. Ceux des semaines
     suivantes apparaissent au début de leur semaine. » et « Rien n'est figé ici : tu pourras ajouter, modifier ou retirer des WODs après la
     création. » Dates changées ensuite : chaque WOD garde sa semaine et sa
     place dans la semaine, les WODs en trop d'un défi raccourci sont signalés
     (décision frontend du 2026-12-15, SC-WEB-450).
   - Vérifier (« Tout vérifier ») : sections Infos, Dates, Catégories (et
     WODs pour un défi CrossFit) avec
     « Modifier » (retour à l'étape, saisie gardée), lignes libellé / valeur /
     précision (libellé à gauche en web), avertissement sur les réglages
     figés, « Créer le défi ». Section « WODs » : une ligne par
     semaine qui en a (« N WODs », puis chaque jour en gras et ses WODs), les
     autres regroupées (« Semaines 2 à 6 » : « Pas encore de WOD », « À
     ajouter quand tu veux, depuis le Programme ») ; l'avertissement ajoute que
     les WODs s'ajoutent et se modifient ensuite depuis le Programme
     (SC-WEB-449) ; Bon à savoir : « Tout est figé à la création, sauf le
     titre, la description et les WODs : ils se modifient depuis la page du
     défi. » Refus du serveur sur un WOD : SC-WEB-451.

5. **Ajout et modification d'une activité** (maquettes `AjoutActivite.png`
   et `WebAjoutActivite.png`, SC-WEB-074, décisions du 2026-11-22)
   - En-tête : flèche à gauche du titre en mobile, « ‹ Mes activités »
     au-dessus du titre à partir de `md`. Même mise en page pour « Modifier
     l'activité ». ✅ Ouverte depuis un défi (`?from=<id>`), la flèche
     (« ‹ Retour au défi »), « Annuler » et le lien du résultat mènent à ce
     défi (décisions du 2026-12-07, SC-WEB-314).
   - Sport : puces radio (3 colonnes en mobile, 5 en web), dans l'ordre de
     la maquette (Course, Vélo, Marche, Randonnée, Natation, Aviron, Roller,
     Ski de fond, Yoga, Escalade, Renforcement musculaire, « Musculation »
     sur la maquette), autres sports du catalogue
     ensuite, « Autre » en dernier (libellé libre dessous). La puce choisie a
     la bordure, le fond et le texte accent.
   - Début : « Date » et « Heure » côte à côte (l'heure sous la date sur
     téléphone), fuseau de l'appareil nommé dessous, puis l'équivalent dans
     l'heure des défis en cours quand ils en partagent un autre. L'heure se
     tape sur 24 h dans deux cases numériques « h » et « min », comme la durée : « 8 » dans
     la case h suffit (minutes vides = 00). Pas de champ heure natif : il
     suit la langue du navigateur (AM/PM en anglais). Durée : h / min / s,
     unité dans le champ. Distance : mention « obligatoire pour ce sport » ou
     « facultative » à côté du titre, « km » dans le champ ; absente pour un
     sport sans distance.
   - « Scores de WOD » (maquettes `Web · Séance CrossFit et scores@2x.png` et
     `Mobile · 2e séance du jour (deux défis CrossFit)@2x.png`, SC-WEB-223) :
     sous la durée d'une séance CrossFit, par défi, titre en petites
     capitales, semaine, puis une case par WOD (nom du WOD en gras, résumé de
     ses exercices sur une ligne, SC-WEB-456), autant qu'on en veut, aucune cochée au
     départ (✅ Q-S, décision du 2026-12-13, SC-WEB-420 ; maquettes à refaire :
     elles montrent un seul choix et « Aucun WOD »).
     Sans la phrase « restent à faire un autre jour » : fausse en fin de semaine.
     Un WOD déjà saisi dans une autre séance de la semaine reste à sa place,
     sans case : cadenas, fond `--color-segment`, nom du WOD, puis « déjà
     saisi dans ta séance du » et son début dans le fuseau du défi
     (SC-WEB-202).
     Sous chaque WOD coché, sa carte et les champs de son type (« Carte de WOD
     « affiche » »).
   - Page « Valider un WOD » (`/activities/new?from=<défi>&wod=<wod>`,
     SC-WEB-474 ; maquettes `Web - Valider un WOD - un temps par série.png`,
     `Mobile - Valider - AMRAP.png`, `· Max.png`, `· un temps par série.png`,
     `· séries pas toutes finies.png`, `· For Time en plusieurs parties.png`,
     `· AMRAP en plusieurs parties.png`) : « ‹ Retour au défi » ; « Ton
     résultat » avec ce WOD seul, déjà coché, puis « Valider aussi un autre
     WOD de la semaine », qui montre les autres ; ensuite « Début » (il recule
     de la durée saisie, README §2, Activités) et « Durée
     de la séance », sans choix du sport ; bouton « Valider le WOD », puis
     retour au Programme.
   - Carte « Résumé » (sport, début avec le jour, durée, distance), remplie
     au fil de la saisie, sans allure ni vitesse : sous les champs en
     mobile, en colonne de droite à partir de `lg`, avec la phrase sur
     l'allure et la vitesse calculées après l'enregistrement. Séance CrossFit
     dans un défi CrossFit : chaque WOD coché, nommé, et son résultat avec Rx
     ou Scaled (sans pour un Max), à la place de cette phrase (SC-WEB-206).
     Sous les WODs cochés, une seule fois, « Scores modifiables jusqu'à … » : l'échéance
     que donne l'API, le plus proche des verrous des défis où la séance
     compte, dans le fuseau qu'elle donne, nommé s'il diffère ; rien si elle
     est déjà passée (SC-WEB-341).
     Pour l'admin, qui saisit même dans une semaine verrouillée, cette
     échéance n'est pas affichée (décision du 2026-12-04, SC-WEB-294). Semaine
     déjà verrouillée (hors admin) : encadré au cadenas à la place du choix,
     sans échéance pour ce défi (décision du 2026-12-09,
     SC-WEB-340).
   - « Enregistrer l'activité » tenu en bas de l'écran en mobile ; à partir
     de `md`, dans le pied de la carte avec « Annuler ». Quitter une saisie
     modifiée demande confirmation.
   - Liste des activités : allure (« 5:07 /km ») et vitesse (km/h), toutes
     deux fournies par l'API.
6. **Mes activités** (maquettes `Activites.png` et `WebActivites.png`,
   SC-WEB-075, décisions du 2026-11-22)
   - En-tête : titre et bouton principal « + Ajouter » (voir Boutons).
   - Activités groupées par semaine, du **lundi au dimanche**, dans le fuseau
     de l'appareil : « Cette semaine », « Semaine dernière », sinon « Semaine du
     9 nov. », suivi des jours (« · 16–22 nov. ») ; les activités d'une
     semaine dans une seule carte, séparées par un filet.
   - Une activité : icône du sport (Lucide, pas d'emoji) dans une pastille
     accent, sport, début (« Aujourd'hui à 8:05 », « Hier à … », sinon
     « Ven. 20 nov. à 12:00 »), « Compte pour : » et les défis où elle
     compte (« (temps seulement) » sans distance), puis Durée, Distance
     (« — » sans distance), Allure et Vitesse (2 × 2 en mobile, en ligne à
     partir de `lg`).
   - Action à droite : bouton « … » (Modifier, Supprimer) tant que la
     semaine n'est pas jugée ; sinon cadenas en mobile, pastille « Semaine
     jugée » à partir de `lg`. Sous la liste : « Une activité se modifie ou
     se supprime tant que sa semaine n'est pas jugée dans tes défis. »
   - Sous l'en-tête (SC-WEB-076, chiffres fournis par l'API) : carte
     « Cette semaine · 23–29 nov. » avec séances, durée (« 1:10 de
     mouvement », h:mm comme les autres totaux) et distance (« 32 km
     parcourus »), puis une barre par jour **L M M J V S D** (hauteur selon
     la durée du jour, `--color-accent`, jour sans activité en
     `--color-track`, jour courant en gras) ; en web, chiffres à gauche et
     barres à droite. La carte n'apparaît pas avant la première activité.
   - Puces de sport « Tous 24 », « Course 6 »… (ordre et nombres de l'API),
     une seule choisie (groupe radio) : la puce choisie en couleurs
     inversées (`--color-ink` sur `--color-bg`). La liste et les totaux par
     semaine suivent le filtre, gardé dans l'adresse (`?sport=`).
   - Totaux de chaque semaine (« 4 séances · 2:36 · 26 km », distance omise
     à 0) : sous le titre en mobile, à droite à partir de `lg`.
   - Scores de WOD (maquettes `Web · Mes activités avec scores de WOD@2x.png`
     et `Mobile · …`, à refaire, SC-WEB-208) : un encart par WOD, comme dans les
     activités d'un défi, suivi de « · » et du titre de son défi en
     `--color-muted` (omis pour un défi quitté, son encart en dernier), dans
     l'ordre de « Compte pour ». Sous les chiffres en mobile, l'un sous
     l'autre ; sous les détails à partir de `lg`, deux côte à côte.

7. **Profil** (maquettes `WebProfil.png` et `Profil.png`, décisions du
   2026-11-23, SC-WEB-078)
   - Web (à partir de `lg`) : deux colonnes, 1/3 à gauche pour la carte
     d'identité, 2/3 à droite pour les cartes Identité, Préférences et Compte ;
     mobile : les mêmes cartes l'une sous l'autre. Cartes `--color-surface`,
     rayon 20 px, bordure `--color-border`.
   - Carte d'identité : avatar à initiales de 72 px, prénom et nom complets
     (même avec un pseudo), `@pseudo` dessous s'il existe, puis, sous un
     filet, trois chiffres en colonnes (SC-WEB-079) : défis rejoints,
     activités et temps total (« 14 h 30 de sport », heures et minutes),
     tous fournis par le serveur ; squelette au chargement, message et
     « Réessayer » en cas d'erreur, sans bloquer le reste. Puis la ligne
     « Mes activités » (icône `activity` en accent, chevron) vers
     `/activities`, fond `--color-bg`.
   - Identité (« Ce que les autres participants voient de toi. ») : Prénom et
     Nom côte à côte à partir de `md`, Pseudo (facultatif) précédé de `@`,
     Division (Hommes / Femmes en sélecteur à onglets, rien de coché pour un
     compte sans division, changeable mais jamais retirée, SC-WEB-172),
     encart en lecture seule « Adresse courriel » (fond `--color-bg`) avec
     « Celle de ta connexion : elle ne se change pas ici. ». Un seul bouton
     « Enregistrer » (à droite en web, pleine largeur en mobile) pour prénom,
     nom, pseudo et division, inactif tant que rien ne change ; message « Profil
     enregistré. ». On écrit « courriel » en français.
   - Préférences (« Appliquées tout de suite. ») : Langue (Français / English)
     et Thème (Système / Clair / Sombre) en sélecteurs à onglets.
   - Compte : lignes « Se déconnecter » (icône `log-out`) et « Supprimer mon
     compte » (icône `trash-2`, texte `--color-danger`), séparées par une
     bordure.

8. **Bienvenue** (onboarding, maquettes `WebBienvenue.png` et
   `Bienvenue.png`, SC-WEB-077, décisions du 2026-11-23)
   - Hors de la navigation : logo et « Olympish » en tête (centrés en
     web). Mobile : pleine largeur sur `--color-surface` ; à partir de `md` :
     carte centrée de 560 px (`--color-surface`, rayon 20 px, bordure) sur
     `--color-bg`.
   - « Bienvenue ! », puis « Présente-toi en quelques secondes. Ton courriel
     reste privé. ».
   - Encart « Les autres te verront ainsi » (fond `--color-bg`) : avatar à
     initiales de 52 px et nom affiché (pseudo, sinon prénom et nom), mis à
     jour pendant la saisie ; tant que rien n'est saisi, avatar neutre sans
     initiales (`--color-segment`) et « Ton nom apparaîtra ici » en
     `--color-muted`. La couleur de l'avatar reste celle de l'utilisateur.
   - Prénom et Nom côte à côte à partir de `md` ; Pseudo (facultatif) précédé
     de `@`, exemple en placeholder et aide « S'il est rempli, il remplace ton
     nom dans les défis… » ; Langue en sélecteur à onglets, appliquée tout de
     suite.
   - Bouton pleine largeur « C'est parti », puis « Tout se change plus tard
     dans ton profil. ».

9. **Page de présentation : le CrossFit** (maquettes `Web · Landing · défi
   CrossFit@2x.png`, `Mobile · Landing · défi CrossFit@2x.png` et `Mobile
   sombre · Landing · défi CrossFit@2x.png`, à refaire : elles montrent une
   deuxième catégorie)
   - Sous les cinq cartes de « Comment on gagne », un bloc `--color-surface`
     à bordure accent de 2 px : icône `dumbbell`, titre et texte à gauche en
     web, au-dessus en mobile, puis la carte « WOD » seule sur
     `--color-bg`, toujours incluse (Q-U, SC-WEB-412). Carte « WOD » : icône `dumbbell`, comme
     partout dans l'application, malgré le trophée des maquettes ; ses trois
     classements en encadrés (SC-WEB-211).
   - « Tous les sports » : pastille CrossFit à bordure accent de 2 px,
     « temps · WOD », et sa phrase sous les coefficients
     (SC-WEB-169).

À dessiner plus tard dans le même style, en mobile et en web : lien
d'invitation à partager, et en V1.1 les badges (obtenus en
couleur, à obtenir en silhouette avec leur condition).

## États des écrans

Chaque écran gère quatre états en plus du contenu (CLAUDE.md). 🟡 Rendu
proposé, à affiner avec le premier écran qui les construit :

- **Chargement** : squelettes aux dimensions des cartes et des lignes (fond
  `--color-track`), sans texte factice ; pas d'animation si
  `prefers-reduced-motion`. En web, les squelettes reprennent la mise en page
  à deux colonnes.
- **Erreur** : message traduit depuis le code d'erreur de l'API
  (`errors.<code>`, jamais le message brut du serveur) et bouton secondaire
  « Réessayer ».
- **Vide** : une phrase qui dit quoi faire et l'action principale de l'écran
  (par exemple « Créer un défi » sur l'accueil).
- **Connexion requise** : une phrase et le bouton principal « Se connecter ».

## Rédaction

- Français et anglais : chaque texte existe dans les deux langues, via
  i18next (aucune chaîne en dur). En français, tutoiement ; dans les deux
  langues, phrases courtes. Le texte dit ce qui va se passer (« Encore 7 km
  avant la clôture, sinon tu es éliminé »).
- Nombres et dates formatés selon la langue active, avec `Intl.NumberFormat`
  et `Intl.DateTimeFormat` (option `timeZone` du défi). En français : `8,2 km`,
  `23 h 59`, `5e sur 8`, `dimanche`, espace insécable avant les unités et `:` ;
  en anglais (`en-CA`) : `8.2 km`, `Sunday 11:59 p.m.`, `5th of 8`.
  🟡 Locales proposées : `fr-CA` et `en-CA`, à confirmer à la mise en place de
  l'i18n.
- Le web, avec plus de place, peut employer un libellé plus complet
  (« Inviter des amis » au lieu de « Inviter », « Tableau complet ») : ce sont
  deux clés de traduction distinctes, pas une troncature.
- Pas de texte factice dans le code livré : tout chiffre vient de l'API.

## Accessibilité (obligatoire)

- Contraste 4,5:1 pour tout texte, y compris les petits libellés gris.
- Statuts jamais portés par la couleur seule (icône ou texte).
- Éléments natifs : `<button>`, `<a href>`, `<input>` avec `<label>`, listes
  `<ol>`/`<ul>`, `<table>` avec `<th scope="col">` pour le tableau du
  classement, titres hiérarchisés.
- Cibles tactiles de 44 px minimum ; focus visible (contour 2 px
  `--color-accent`, décalé de 2 px).
- Au clavier (web) : tout est atteignable avec Tab dans l'ordre visuel
  (barre de navigation, puis colonne principale, puis colonne latérale) ;
  rien ne dépend du survol.
- Respecter `prefers-reduced-motion` pour toute animation (célébration d'un
  badge, apparition d'une carte).
