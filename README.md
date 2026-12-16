# Olympish — App (web d'abord, mobile en V2)

Projet **frontend** de l'application de challenges sportifs entre amis : **application web (React)** en V1 ; **application mobile (React Native avec Expo)** en V2, dans un second temps (le dépôt deviendra alors un monorepo). Objectif : une V1 utilisable le plus vite possible, sans les synchronisations des marques sportives (saisie manuelle).

Le **backend** (API Go) est un projet séparé, avec son propre README. Il reste la **source de vérité** des règles du produit et du contrat d'API (`openapi.yaml`).

> **Légende** : ✅ décidé · 🟡 proposition par défaut, à confirmer · ❓ question ouverte

---

## 1. Contexte

Une personne crée des challenges sportifs entre amis, choisit une durée, la visibilité (privé ou public) et si les invités peuvent inviter à leur tour. Chaque challenge a plusieurs catégories, chacune avec son podium, et, sauf dans un défi CrossFit, un podium général qui classe tous les participants par médailles. Les activités sont saisies à la main en V1, puis synchronisées depuis Strava, Garmin, Polar et Coros dans une version ultérieure.

---

## 2. Règles produit à connaître côté interface

Résumé des règles décidées. Le détail complet est dans le README du backend.

**Challenges**
- ✅ Public (listé sur l'accueil) ou privé (sur invitation d'un créateur ou d'un participant).
- ✅ Plusieurs créateurs possibles.
- ✅ La durée se choisit en **nombre entier de semaines, de 1 à 52** (décision du 2026-12-01, SC-WEB-173) ; un défi d'une semaine peut avoir l'élimination (décision du 2026-12-07, SC-WEB-300, README backend §2.1 : sa semaine 1 est jugée ; le serveur la refuse encore dans un défi d'une semaine dont la semaine 1 n'est pas jugée, et l'erreur s'affiche sur la catégorie). ✅ Catégories à la carte (décision du 2026-11-20, README backend §2.1) : un challenge a **toujours** le temps cumulé (sauf un défi CrossFit, qui a le WOD seul) ; la distance cumulée, l'élimination, le Grand prix et le D+ cumulé sont **au choix** (un challenge peut n'avoir que le temps cumulé). Le créateur choisit un **sport de référence** parmi les sports à distance obligatoire et les sports sans distance, jamais « autre » (**course par défaut** ; sports sans distance comme le yoga ajoutés par SC-WEB-133, README backend §2.1, décisions du 2026-11-27 : la distance cumulée, le D+ cumulé, l'élimination et les critères séance la plus longue en distance, D+ de la semaine et sortie course la plus rapide du Grand prix ne sont alors ni proposés ni envoyés ; l'élimination aux répétitions (SC-WEB-134 à SC-WEB-141) est retirée, voir Élimination ci-dessous) et règle l'incrément X (en km) de l'élimination. La catégorie Points (au choix, README backend §2.3), nommée « Grand prix » dans l'interface, s'affiche avec SC-WEB-059 (classement, détail, « Mes défis ») et se crée avec SC-WEB-058. Le D+ cumulé (README backend §2.3, décision du 2026-11-23, SC-API-168) se crée avec SC-WEB-097 et s'affiche avec SC-WEB-098. ✅ Le CrossFit se choisit comme sport de référence à la création (SC-WEB-178) : le défi a alors le WOD seul, sans rien à choisir. Les réglages admin ne le proposent pas : un défi ne devient pas un défi CrossFit après sa création (README backend §2.1).
- ✅ Début et fin selon le **fuseau du lieu de lancement** (ex. Montréal) : l'interface affiche les dates dans ce fuseau. ✅ À la création, le fuseau proposé par défaut est celui de l'appareil, Montréal s'il n'en donne pas de valide (décision du 2026-12-01, SC-WEB-174).
- ✅ Catégories, sport de référence, incrément X et réglages du Grand prix (critères, barème, durée minimale) **figés à la création** (README backend §2.3 ; sauf un admin, README backend §2.12) ; ✅ à tout moment (avant comme après le début), seuls le titre et la description sont modifiables (sauf un admin, README backend §2.12) : dates, fuseau, visibilité, « les participants peuvent inviter » et catégories sont figés à la création (décision du 2026-11-20, alignée sur le contrat `PATCH /challenges/{id}`). ✅ L'admin ne change ni le sport de référence, ni les catégories, ni le fuseau d'un défi CrossFit, et ne fait pas passer un autre défi au CrossFit (README backend §2.12, Q12) : les réglages admin les montrent désactivés, avec une explication ; une durée ou un premier jour qui laisserait un WOD hors du défi est refusé par le serveur, avec la marche à suivre (SC-WEB-170), de même qu'un premier jour qui séparerait une séance de la semaine du WOD dont elle porte un score (README backend §2.12, SC-WEB-219). ✅ Pour tout défi, des réglages qui le rendraient à venir ou en cours sans créateur ayant encore un compte sont refusés de la même façon : l'admin nomme d'abord un créateur (README backend §2.12, SC-WEB-219).
- ✅ Création (décisions du 2026-11-22, SC-WEB-073) : « les participants peuvent inviter » est activé par défaut ; l'aperçu de l'assistant (web) montre « En cours » si le premier jour choisi est aujourd'hui, sinon « À venir ». C'est un aperçu avant la création, pas le statut du serveur : il ne sert pour aucun défi existant.

**Participation**
- ✅ On peut rejoindre jusqu'à la fin de la **première semaine**.
- ✅ Un participant est classé dans **toutes** les catégories.
- ✅ Les activités détaillées (date, sport, durée, distance) de chaque participant sont visibles par les autres participants du challenge. ✅ L'app n'a plus à le dire avant de rejoindre : un lien d'invitation inscrit directement (décision du 2026-11-23, SC-WEB-107). ✅ Rejoindre un défi **depuis sa page** (en pratique un défi public) garde une confirmation qui le rappelle : on y rejoint des inconnus (décision du 2026-11-26, SC-WEB-124).
- ✅ « Quitter » = **abandon** : éliminé de toutes les catégories, définitivement (affiché « a abandonné »). Un compte supprimé est traité de la même façon. Les créateurs peuvent supprimer le challenge, ajouter un créateur et exclure un participant.

**Catégories** (1 à 5, un podium chacune, affichées dans l'ordre du challenge : temps, distance, élimination, Grand prix, D+ cumulé ; un défi CrossFit a exactement le WOD, ✅ décision du 2026-12-13, Q-U, README backend §2.1, SC-WEB-411)
- ✅ **1. Temps cumulé** : toutes les activités, tous sports confondus ; plus de temps cumulé.
- ✅ **2. Distance cumulée** (au choix) : activités avec km de tous les sports, **chaque km parcouru comptant pour 1 km** (voir Activités) ; plus de distance (« 12,5 km »).
- ✅ **3. Élimination** (au choix), nommée d'après le sport de référence (« Course avec élimination », « Vélo avec élimination ») : sport de référence seul, en distance réelle ; la distance d'une semaine doit être **au minimum** celle de la semaine précédente plus X km (incrément choisi à la création) ; si la personne court plus que le minimum, sa distance réelle devient la nouvelle base (X = 2 : 5 km, puis minimum 7 km ; 10 km courus, puis minimum 12 km). ✅ Un premier minimum manqué ouvre un **quitte ou double** (décisions du 2026-12-13, README backend §2.3, SC-WEB-425) : la semaine suivante, le minimum est le double de l'objectif manqué ; réussi, le minimum d'après est l'objectif manqué plus X ; manqué, éliminé. Une seule fois par défi ; un deuxième minimum manqué, ou celui de la dernière semaine, élimine directement. La semaine manquée et celle du quitte ou double ne comptent pas dans la progression totale de la personne et ne lui donnent aucune médaille d'élimination (README backend §2.3, élimination et médailles). L'API donne l'objectif doublé et l'indicateur du quitte ou double : l'interface ne les calcule pas. ✅ Pendant le sursis, la personne est hors du podium affiché, même avec moins de 3 survivants, et apparaît dans le groupe « En sursis » du classement, entre les survivants et « Éliminés » (décision du 2026-12-14, SC-WEB-426). Éliminé de cette catégorie seulement. En semaine 1 (décision du 2026-12-07, SC-WEB-299, README backend §2.3), le minimum est celui que le serveur fige sur le défi (`elimination_first_week_minimum_meters`, 1 km) ; une personne arrivée après le début n'est pas jugée cette semaine-là, et un défi déjà commencé à la livraison garde « pas d'élimination en semaine 1 » (champ `null`) : l'interface affiche le minimum et le statut que donne l'API, sans les calculer. Seuls les textes de la création (aucun défi n'existe encore) et de la page d'accueil citent 1 km d'eux-mêmes, à aligner si le backend le change. Pendant la semaine, statut « objectif atteint », « en cours » ou « à risque ». ✅ Les survivants sont classés par **progression totale** (décision du 2026-12-10, README backend §2.3, SC-WEB-383 à SC-WEB-387) : chaque semaine, les km au-dessus de la semaine de départ (la semaine 1, ou celle de l'arrivée) s'additionnent ; une semaine en dessous ne retire rien, la progression n'est jamais sous 0 (décision du 2026-12-14, README backend §2.3, SC-API-728). Dans le classement, la progression est le grand chiffre d'un survivant (« +2,5 km de progression »), ses km cumulés passent sous la barre (« 62,5 km au total ») ; une personne en sursis et un défi classé par km cumulés gardent les km en grand, un éliminé reste sans valeur (SC-WEB-428) ; à égalité, le plus de km cumulés passe devant. Un défi terminé avant cette règle garde le classement par km cumulés : l'interface suit `elimination_ranking` du défi. La création, le récapitulatif et la page d'accueil citent la nouvelle règle d'eux-mêmes. ✅ L'**élimination aux répétitions** (SC-WEB-134 à SC-WEB-141) est **retirée** avec le catalogue des exercices (décision du 2026-11-30, README backend §2.1) : l'élimination n'existe qu'avec un sport de référence à distance, et un sport sans distance ne la propose pas. Retirée de tous les écrans (SC-WEB-153 à SC-WEB-155).
- ✅ **4. Grand prix** (catégorie `points` de l'API, au choix, README backend §2.3 ; nom affiché décidé le 2026-11-21) : critères choisis à la création (séance la plus longue en temps, séance la plus longue en distance (km parcourus, quel que soit le sport), nombre de séances d'au moins une durée minimale, D+ de la semaine, cumulé sur tous les sports en mètres réels, ajouté par SC-WEB-099, README backend §2.3, décision du 2026-11-23 ; sortie course la plus rapide, nom descriptif plutôt que « Speed Gonzales » du README backend : meilleure allure d'une seule séance de course, la plus basse gagnant, en distance réelle, sans distance minimale, quel que soit le sport de référence, affichée en min/km dans le détail des points, ajoutée par SC-WEB-130, décisions du 2026-11-26) ; chaque semaine et chaque critère, le **top 5** marque 10, 8, 6, 4 et 2 points, ou le **top 10** 25, 18, 15, 12, 10, 8, 6, 4, 2 et 1 point. Les points d'une semaine sont **acquis à son verrouillage** (7 h, heure du challenge, le premier jour de la semaine suivante) ; avant, ils sont provisoires et affichés à part (« 43 pts + 12 pts provisoires »), le rang portant sur les points acquis seuls. Le contrat donne `podium` (5 ou 10) et les points ; l'interface écrit le barème et l'heure de verrouillage dans ses textes, à aligner si le backend les change.
- ✅ **5. D+ cumulé** (catégorie `cumulative_elevation` de l'API, au choix, README backend §2.3, décision du 2026-11-23) : le dénivelé positif de toutes les activités, tous les sports où le D+ est autorisé, en **mètres réels**, sans sport de référence (une activité sans D+ compte pour 0 m) ; plus de D+ cumulé ; aucun réglage à la création.
- ✅ **6.** Position libre : la catégorie retirée le 2026-12-13 (Q-U, README backend §2.3) n'a plus aucun défi ; une séance de CrossFit sans résultat de WOD ne compte plus dans un défi CrossFit, et compte toujours dans ses autres défis (temps cumulé…). Retrait des écrans : SC-WEB-412 et SC-WEB-413.
- ✅ **7. WOD** (catégorie `wod`, défi CrossFit seulement, README backend §2.3 et §2.5, décisions du 2026-11-30) : chaque WOD a trois classements, hommes, femmes et scratch (sans division : au scratch seulement), chacun avec ses points ; Rx passe devant Scaled, sauf pour un Max, qui n'a pas de Rx/Scaled (Q-T, décision du 2026-12-13) ; ✅ le top 10 de chaque WOD marque 25, 18, 15, 12, 10, 8, 6, 4, 2 et 1 point, une journée vaut la somme de ses WODs (Q-R, décision du 2026-12-13), la semaine additionne les points de ses WODs et le général ceux des semaines (README backend §2.3, Q-F, décision du 2026-12-09), points acquis au verrouillage de la semaine comme au Grand prix. Un WOD se saisit une seule fois par participant, n'importe quel jour de sa semaine ; une séance porte autant de WODs qu'elle veut, de chacun de ses défis (Q-S, décision du 2026-12-13, SC-WEB-420). Un admin le change à tout moment, sur n'importe quel jour du défi, plusieurs le même jour compris (README backend §2.12, Q-M, SC-WEB-287) ; hors de sa semaine, le serveur juge les scores qui restent après la modification et refuse le déplacement d'un WOD qui garde des scores qui comptent (`wod_session_separated`, affiché sous le jour ; README backend §2.12, SC-API-463 ; décision du 2026-12-09, SC-WEB-343, qui remplace la limite à sa semaine de SC-WEB-289). La page du défi nomme et explique la catégorie (SC-WEB-157) ; l'explication du WOD dit que son type (AMRAP, For Time, EMOM, Tabata ou Max) décide de ce qu'on saisit et de qui gagne, et renvoie à son texte, affiché à la saisie du score ; la page d'accueil (`LandingCrossfit`) et le « Bon à savoir » du formulaire du WOD sont à réaligner sur les décisions du 2026-12-13 (SC-WEB-412 à SC-WEB-420) ; le barème et ces règles sont écrits dans les textes, à aligner si le backend les change. Création : SC-WEB-178 ; classements : SC-WEB-209 (hommes, femmes et scratch, un à la fois, chacun avec son podium et ses pages ; il s'ouvre sur la division de la personne, sinon sur le scratch, SC-WEB-212 ; ✅ si le classement entier ne charge pas, l'onglet Classement (sans division dans l'adresse) et la page du classement d'un WOD affichent une erreur avec « Réessayer » à la place du choix de la division, jamais une division devinée ; dans l'onglet, une division donnée par l'adresse s'affiche quand même, comme la liste « Par WOD » demandée par l'adresse, sans division (décision du 2026-12-08, SC-WEB-338) ; au général ou sur les points d'une semaine commencée : celle en cours d'abord, la dernière une fois le défi terminé, SC-WEB-164, les précédentes par des puces, SC-WEB-214, décision du 2026-12-02). « Où tu en es » a une carte par classement du WOD de la personne : sa division, puis le scratch (SC-WEB-165) ; la carte du défi dans « Mes défis », une ligne par classement du WOD (SC-WEB-215). La section Programme (SC-WEB-158) montre aux membres les jours d'une semaine, chacun avec ses WODs, l'un sous l'autre dans l'ordre de création (✅ Q-M, décision du 2026-12-13, SC-WEB-415), ou « Pas de WOD » : celle en cours par défaut (celle du WOD juste après sa publication, SC-WEB-194 ; en quittant sans enregistrer, celle du WOD modifié ou celle d'où l'on ajoutait, SC-WEB-328), les semaines passées au choix, et les suivantes pour les créateurs seulement (SC-WEB-180) ; le jour en cours, dans le fuseau du défi, est marqué « Aujourd'hui » (SC-WEB-182). ✅ Un WOD n'a **pas de parties** (Q-N, décision du 2026-12-13, README backend §2.5, SC-WEB-416, SC-WEB-417) : chaque bloc d'une affiche est un WOD classé, avec un titre (80 caractères au plus) et une description (2 000 caractères au plus : les mouvements et les charges), ✅ **au moins l'un des deux** (Q-Z, décision du 2026-12-15, qui remplace la description obligatoire de Q-N, SC-WEB-446), et une note du coach facultative (500 caractères au plus), montrés dans la carte du WOD (SC-WEB-365 ; mise en page : 🟡 `docs/design/design.md`, « Carte de WOD « affiche » »). Ces trois champs se modifient même après un résultat qui compte, jusqu'au verrouillage de la semaine (`editable`, README backend §2.5). ✅ Un WOD n'a **plus de nature** (Q-X, décision du 2026-12-15, qui remplace la nature de Q-N, SC-WEB-444) : ni champ ni bandeau ; « Metcon » disparaît, un bloc Metcon prend le type qui le classe. ✅ Un WOD **sans titre** se nomme par son type et son jour (Q-V, décision du 2026-12-13, SC-WEB-414) : « AMRAP 15 min du mardi 8 déc. », « EMOM 12 min du samedi 12 déc. », « For Time du mardi 8 déc. », « Tabata du dimanche 13 déc. », « Max du lundi 7 déc. » ; l'API ne rend aucun texte. ✅ Les créateurs **dupliquent** un WOD dans le même défi (Q-W, décision du 2026-12-13, SC-WEB-421) : « Ajouter un WOD » s'ouvre prérempli (type, réglages, titre, description, note du coach), le jour à choisir ; la copie est une création ordinaire, et un WOD d'une semaine verrouillée se duplique aussi. ✅ Décisions du 2026-12-02 : la dernière semaine une fois le défi terminé ; pas d'onglet pour un admin qui n'est pas membre, comme pour Activités ; avant le départ, le programme s'ouvre aux créateurs seuls, avec l'ajout d'un WOD (SC-WEB-186 ; affichage : `docs/design/design.md`, « Page d'un défi à venir ») ; un créateur n'ajoute un WOD que pour aujourd'hui ou un jour à venir, dans le fuseau du défi (SC-WEB-159), ✅ autant qu'il veut par jour (Q-M, décision du 2026-12-13), et ne le déplace pas non plus vers un jour passé (SC-WEB-160) ; le README backend §2.5 dit de même depuis SC-API-324. ✅ Décisions du 2026-12-03 : un WOD se modifie tant qu'il est modifiable (`editable`, décidé par le serveur : ni score ni semaine verrouillée) ; une fois un résultat qui compte (`has_counting_result`, lu sur le WOD depuis SC-WEB-404, `editable` ne disant plus que le verrouillage de la semaine), il se modifie encore, jour figé (SC-WEB-234) ; quitter une modification commencée demande confirmation, comme l'ajout (SC-WEB-239). ✅ Décision du 2026-12-09 : ce WOD saisi se modifie jusqu'au verrouillage de sa semaine (7 h le premier jour de la semaine suivante, fuseau du défi), et non plus seulement tant que sa semaine n'est pas avant la semaine en cours (SC-WEB-342) ; l'app le lit sur le WOD (`editable`, SC-API-514), sans le calculer (SC-WEB-368). ✅ Décisions du 2026-12-09 (README backend §2.3 et §2.5, Q-A, Q-G, Q-H) : le créateur choisit le type du WOD (AMRAP, For Time, EMOM, Tabata ou ✅ Max, Q-O, décision du 2026-12-13), qui vaut pour tout le WOD ; chaque type a son texte explicatif dans l'app (SC-WEB-344) ; une fois un score qui compte, le type est grisé pour le créateur, jamais pour l'admin. Réglages du type (Q-B, Q-I) : temps imparti d'un AMRAP (SC-WEB-377), time cap d'un For Time (SC-WEB-378), variante d'un EMOM (SC-WEB-379) et sa durée (SC-WEB-382), variante d'un Tabata (SC-WEB-380), unité d'un Max (SC-WEB-418), grisés avec le type. ✅ **Max** (Q-O, Q-T, décisions du 2026-12-13, SC-WEB-418, SC-WEB-419) : le créateur choisit l'unité, charge en kg ou en lbs, ou hauteur en cm ; le participant saisit une valeur dans cette unité, la plus haute gagne, égalité ex aequo ; ni variante, ni time cap (celui d'un For Time, qui change la saisie), ni Rx/Scaled ; ✅ un **temps imparti facultatif**, de 1 min à 4 h, à la seconde (Q-Y, décision du 2026-12-15, SC-WEB-445), affiché avec le WOD (« Max 10 min · cm ») mais jamais classé : il ne change ni la saisie ni le classement, et se fige avec le type après un résultat qui compte ; bornes : charge de 0,5 à 1 000 au 0,5 près, hauteur de 1 à 500 cm, entière. Texte explicatif : « Ta meilleure charge, ou ta meilleure hauteur, dans le temps imparti s'il y en a un. Saisis-la dans l'unité du WOD. La plus haute gagne. » ✅ **WODs à la création du défi** (Q-AA, décision du 2026-12-15, README backend §2.1, SC-API-749) : le créateur d'un défi CrossFit ajoute ses WODs dès la création, à l'étape « WODs », facultative (il en ajoute toujours ensuite) ; le défi et ses WODs sont créés ensemble, ou rien ne l'est, avec les règles d'un WOD ajouté ensuite (jour du défi, aujourd'hui ou à venir). ✅ 50 WODs au plus à la création (borne validée le 2026-12-16), les suivants s'ajoutent ensuite. ✅ Décision frontend du 2026-12-15 : si les dates du défi changent ensuite dans l'assistant, chaque WOD garde sa semaine et sa place dans la semaine ; les WODs en trop d'un défi raccourci sont signalés (SC-WEB-447 à SC-WEB-453).

**Podium général** (décisions du propriétaire du produit du 2026-12-07, README backend §2.3 et §2.6, SC-API-448 ; médailles de semaine et finales : décisions du 2026-12-13, SC-API-683) : en plus du podium de chaque catégorie, un classement de tous les participants du défi par médailles, comme le tableau des médailles des Jeux olympiques.
- ✅ **Médailles de semaine** : chaque semaine commencée, chaque catégorie a son podium de la semaine, sur la valeur de la semaine (pour l'élimination, la progression de la semaine) ; la semaine en cours donne déjà ses médailles, provisoires jusqu'à son verrouillage. Une **médaille** y est le rang 1 (**or**), 2 (**argent**) ou 3 (**bronze**), ex aequo compris, jamais pour une valeur nulle (décisions du 2026-12-07 et du 2026-12-13).
- ✅ **Médailles finales** : à la fin du défi, le podium final de chaque catégorie donne en plus ses médailles, selon la même règle. Toutes les médailles se valent (décision du 2026-12-13).
- ✅ Le général classe par nombre d'**or**, puis d'**argent**, puis de **bronze** ; encore égaux : ex aequo (1, 1, 3) (décision du 2026-12-07).
- ✅ **Tous les participants** y figurent : ceux sans médaille sont ex aequo après les médaillés ; les abandons viennent en dernier, sans rang, comme dans une catégorie, avec leurs médailles des semaines verrouillées avant leur départ (décisions du 2026-12-07 et du 2026-12-13).
- ✅ Il est visible **pendant le défi**, provisoire, puis **figé** avec les résultats (décision du 2026-12-07).
- ✅ **Pas de podium général dans un défi CrossFit** (décision du 2026-12-07).
- ✅ « Général » est le premier choix du classement et s'**ouvre par défaut** quand l'adresse ne choisit pas de catégorie (décision du 2026-12-07, SC-WEB-303 à SC-WEB-309). Sa présence se lit sur le défi (`has_overall`), et non sur le classement entier : il s'ouvre même quand celui-ci ne charge pas (décision du 2026-12-08, SC-WEB-338).
- ✅ Les rangs, l'ordre et les médailles sont **ceux du serveur** : l'interface les affiche sans les recalculer (décision du 2026-12-07).

**Activités**
- ✅ V1 : saisie manuelle uniquement.
- ✅ La durée est toujours demandée ; la distance seulement pour les sports qui produisent des km (pas pour le yoga).
- ✅ L'heure de début d'une activité est saisie dans le fuseau de l'appareil, nommé à côté du champ, et envoyée en UTC ; quand tous les challenges en cours de l'utilisateur partagent un fuseau différent de celui de l'appareil, l'équivalent dans l'heure du challenge s'affiche sous le champ (aucune ligne s'ils sont dans plusieurs fuseaux ou s'il n'en a aucun). Le serveur compte ensuite l'activité dans chaque challenge en cours dont la fenêtre la contient. Durée saisie en heures, minutes et secondes (décision du 2026-11-30, qui remplace celle du 2026-11-20 sur le fuseau ; SC-WEB-150).
- ✅ Une activité est saisie **une seule fois** et compte dans tous les challenges de l'utilisateur dont la fenêtre la contient (l'interface l'indique après l'enregistrement). Elle devient non modifiable dès que sa semaine est verrouillée dans l'un d'eux.
- ✅ Si le sport n'est pas proposé, l'utilisateur choisit « Autre » et écrit un libellé libre (2 à 40 caractères). ✅ Ce sport compte pour le temps ; la distance est facultative et, si elle est saisie, il compte aussi pour la distance (README backend §2.5), 1 km pour 1 km comme les autres sports (voir ci-dessous).
- ✅ Une activité peut être ajoutée tant que sa semaine n'est pas verrouillée (la dernière semaine reste ouverte jusqu'à 7 h, heure du défi, le lendemain de la fin ; README backend §2.3).
- ✅ Une semaine se verrouille à 7 h, heure du défi, le premier jour de la semaine suivante (README backend §2.3) : l'interface affiche l'échéance de la semaine (dans le fuseau du challenge), refuse une activité datée d'une semaine verrouillée et ne permet plus de modifier ni de supprimer les activités de cette semaine.
- ✅ Jusqu'au verrouillage de sa semaine, un participant peut modifier ou supprimer ses propres activités.
- ✅ Modifier une activité CrossFit ouvre « Scores de WOD » avec les WODs qu'elle porte cochés et leurs résultats remplis, ces WODs n'étant pas « déjà saisis ». Une modification remplace tous les champs, scores compris : ceux d'un défi dont la section montre le choix partent comme saisis (une autre semaine du défi les décoche et les retire, décision du 2026-12-03) ; ceux d'un défi qu'elle ne montre pas (autre sport, début hors du défi, semaine verrouillée, chargement) repartent tels que l'API les liste, et le serveur refuse une modification qui ne permet plus le WOD : l'app explique et propose de le retirer, rien n'est retiré sans accord et un refus garde la saisie (README backend §2.5, Q13, SC-WEB-161, SC-WEB-204, SC-WEB-205).
- ✅ À la création d'une activité CrossFit, son début saisi, la section « Scores de WOD » nomme les défis CrossFit où elle compte, même terminés (SC-WEB-199), chacun avec la semaine du défi où elle commence, dans son fuseau, nommé quand il diffère de celui de la saisie (SC-WEB-222), et une case par WOD de cette semaine, autant qu'on en veut, aucune cochée au départ (✅ Q-S, décision du 2026-12-13, SC-WEB-420, qui remplace le choix d'un WOD de SC-WEB-223), les cases gardées tant que la semaine ne change pas, même quand le début est retapé, la section étant cachée tant qu'il est incomplet (SC-WEB-224). Décocher un WOD, changer de semaine ou de sport retire ce qui était saisi (SC-WEB-200). ✅ Chaque WOD coché (README backend §2.3 et §2.5, Q-C, Q-D, Q-I) se saisit d'un seul résultat : il montre son type et sa variante (avec le temps imparti d'un AMRAP ou d'un Max, le time cap d'un For Time ou la durée d'un EMOM), le texte explicatif de sa variante, sinon de son type, sa carte en lecture seule, puis les champs de sa façon de compter, nommés par sa variante ou son type, et Rx ou Scaled, Scaled au départ ; un Max, une valeur dans l'unité du WOD, sans Rx/Scaled (Q-O, Q-T, SC-WEB-419). Un temps (For Time, EMOM Temps cumulé) se saisit en minutes et secondes, de 1 s à 4 h, au plus le time cap d'un For Time (égal, le WOD est fini) ou la durée de l'EMOM ; un For Time avec time cap a la case « Pas fini avant le cap », qui demande les reps faites à la place du temps (SC-WEB-390). Des tours et des reps (AMRAP : « Tours » et « Reps du tour entamé » ; EMOM Death by : « Minutes réussies », au plus les minutes de l'EMOM, et « Reps de la minute ratée ») ont deux champs, un champ vide comptant pour 0 ; des reps seules (EMOM Max reps : « Reps du second mouvement » ; Tabata : « Total des 8 intervalles » ou « Ta plus petite série ») ont un champ, 0 étant un résultat ; tours et reps vont de 0 à 10 000 (SC-WEB-389). Le résultat part dans `wod_results` (SC-WEB-388). ✅ Un seul résultat par WOD : le backend n'a plus de WOD sans type (SC-API-551, SC-API-552 ; décision du 2026-12-10, SC-WEB-399). Un WOD coché sans résultat demande d'en saisir un ou de le décocher (SC-WEB-230). Une valeur que le serveur refuse l'est sous son champ, qui prend le focus (SC-WEB-392) ; un refus dû au WOD (déjà saisi, autre semaine, plus disponible) s'affiche dans la section, et s'efface quand le sport, le début ou les WODs cochés changent (SC-WEB-203). Quand la semaine du défi est déjà verrouillée (son `locks_at`, lu dans l'API, est passé), un encadré au cadenas remplace aussi le choix : « La semaine de cette date est terminée dans ce défi : la séance ne peut plus y être enregistrée. Vérifie la date de début. », sans échéance pour ce défi dans le résumé, le serveur refusant la séance (`week_locked`) ; l'admin, qui corrige les semaines verrouillées, garde le choix (décision du 2026-12-09, SC-WEB-340). ✅ Sous les WODs cochés, une seule échéance « Scores modifiables jusqu'à … » : le plus proche des verrous de la semaine parmi les défis où la séance compte, CrossFit ou non, donné par l'API (`GET /me/activities/lock`, README backend §2.5), dans le fuseau qu'elle donne, nommé s'il diffère de celui de la saisie ; aucune quand elle est déjà passée, quand la séance ne compte dans aucun défi, ni pour l'admin (décisions du 2026-12-09, SC-WEB-341).
- ✅ Une activité n'a **pas de répétitions** par exercice : ni saisie, ni correction admin, ni affichage, et la requête n'en envoie jamais (retirées avec l'élimination aux répétitions, décision du 2026-11-30, README backend §2.1, SC-API-246 ; SC-WEB-154).
- ✅ La vitesse et l'allure ne sont **jamais saisies** : l'interface affiche les deux, telles que l'API les calcule à partir de la durée et de la distance (`speed_mps`, `pace_seconds_per_km`). Le résumé affiché pendant la saisie n'en montre aucune (décisions du 2026-11-22).
- ✅ « Mes activités » groupe les activités par semaine, **du lundi au dimanche**, dans le fuseau de l'appareil, celui de la saisie (ce ne sont pas les semaines d'un challenge). Le résumé de la semaine, les filtres par sport et les totaux par semaine viennent de l'API (damchi/sport-challenge-api#282), jamais d'un calcul côté client (décisions du 2026-11-22, SC-WEB-075 et SC-WEB-076).
- ✅ Les activités manuelles sont marquées « manuelle » (décision du propriétaire du 2026-11-20, consignée dans la PR #89).
- ✅ **1 km = 1 km** (décision du 2026-12-09, epic backend damchi/sport-challenge-api#965, epic SC-WEB-369) : la distance cumulée et le critère « séance la plus longue en distance » du Grand prix comptent la distance parcourue de toute activité qui en a une, quel que soit le sport, y compris un sport ajouté au catalogue après la création du défi. La règle vaut pour tous les défis, à venir, en cours ou terminés (les résultats figés ne changent que si un admin recalcule le défi). Rien ne se règle à la création ni dans les réglages admin, et l'interface affiche des km parcourus. Le CrossFit n'a pas de distance, comme la musculation (README backend §2.5, SC-API-174).

**Classement**
- ✅ Mis à jour **au rafraîchissement** en V1 (pas de temps réel).
- ✅ Égalités en ex aequo (1, 1, 3).
- ✅ Résultats figés au verrouillage de la dernière semaine (7 h, heure du défi, le premier jour après le défi ; README backend §2.6).

**Profil et divers**
- ✅ Prénom et nom **obligatoires** (1 à 50 lettres de tout alphabet, en mots séparés par une espace, `-`, `'` ou `’`) ; pseudo **facultatif** (unique sans tenir compte de la casse, 3 à 20 caractères : lettres, chiffres, `_`, `.`, `-` , modifiable et retirable) ; nom affiché aux autres : le pseudo s'il existe, sinon le prénom et le nom ; e-mail venu de la connexion, **privé** (seul son titulaire le voit, sur son profil) ; avatar ; français et anglais ; distances en km uniquement.
- ✅ **Division** (hommes ou femmes, README backend §2.8, décisions du 2026-11-30, SC-API-247) : le premier passage (onboarding) l'exige de toute personne qui y arrive, avec le prénom et le nom, vieux compte incomplet compris (l'app ne distingue pas un nouveau compte d'un ancien ; décision du 2026-11-30, SC-WEB-156 ; l'API, elle, ne l'exige que d'un nouveau compte) ; un compte complet sans division n'y est pas renvoyé, ni bloqué ni relancé. Elle se change dans le profil sans se retirer, et les autres ne la voient que dans les classements du WOD d'un défi CrossFit. Un admin la voit sur la fiche du compte et l'y renseigne ou la change, avec motif, sans toucher aux participations (SC-WEB-218) ; il change ou renseigne celle d'un participant d'un défi CrossFit sur la fiche du défi, abandon et exclusion compris, avec aperçu et motif (SC-WEB-217).
- ✅ **Badges (V1.1, reportés après la V1)** : le créateur d'un challenge en crée autant qu'il veut, chacun avec une condition (mesure, portée, filtre de sport, seuil) ; un participant le gagne dès qu'il l'atteint. 🟡 Un badge gagné est conservé ; 50 badges maximum par challenge.
- ✅ Application gratuite ; pas de contestation d'activité pour l'instant.

---

## 3. Stack technique

- ✅ **Web** : React avec Vite, application monopage (pas de besoin de référencement : les challenges publics sont découverts depuis l'app).
- ✅ **Mobile (V2)** : React Native avec Expo, ajouté en V2 ; pas de code mobile en V1.
- ✅ **Pas de monorepo en V1** : une seule application Vite, gérée avec pnpm. Monorepo pnpm à la V2.
- 🟡 **Données serveur** : TanStack Query. **Formulaires** : react-hook-form avec schémas de validation partagés.
- 🟡 **Navigation** : React Router (web) ; Expo Router (mobile, V2).
- ✅ **Langues** : i18next, français et anglais.
- ✅ **Authentification** : **Auth0**, flux Authorization Code avec PKCE ; en V1 le SDK `@auth0/auth0-react` ; le SDK mobile (`react-native-auth0`, builds de développement Expo) viendra en V2. La connexion est obligatoire pour toute l'application, sauf la landing page (`/`) et `/callback`. Sign in with Apple devient obligatoire seulement avec l'application iOS (V2) si une autre connexion sociale y est proposée.
- 🟡 **Tests** : Vitest et Testing Library (composants), Playwright (web), Maestro (parcours mobile).
- **Suivi d'erreurs** sur web et mobile (ex. Sentry) ; analytics produit plus tard, avec consentement.
- ✅ **Navigateurs pris en charge** (décision du 2026-11-26) : Safari et iOS 15.4, Chrome et Edge 99, Firefox 93 (versions de mars 2022 au plus tard). C'est ce qu'exigent `Intl.supportedValuesOf` et l'option `timeZoneName: 'longGeneric'` ; en dessous, ces deux appels ont un repli (liste de fuseaux réduite, identifiant IANA à la place du nom du fuseau), comme `Intl.DisplayNames`, plus ancien (fuseaux sans pays). Les API plus récentes que ce plancher (`URL.canParse`, `URL.parse`) ne sont pas utilisées.

---

## 4. Architecture frontend

### 4.1 Vue d'ensemble

- ✅ **Web** : React (Vite), application monopage. Pas de besoin de référencement, puisque les challenges publics sont découverts depuis l'app.
- ✅ **Mobile (V2)** : React Native avec Expo, ajouté en V2 ; pas de code mobile en V1.
- ✅ **Une seule application en V1** (pas de monorepo) : un seul `package.json`, géré avec pnpm. Le **monorepo pnpm** (`apps/web`, `apps/mobile`, `packages/…`) sera créé en V2, à l'arrivée du mobile, en déplaçant `src/api`, `src/domain` et `src/i18n` dans des paquets partagés.

Structure **cible** (chaque dossier et chaque fichier naît avec le premier ticket qui l'utilise, voir `TASKS.md`) :

```
frontend/
├── index.html
├── package.json, tsconfig.json, vite.config.ts, configuration ESLint et Prettier
├── .env.example                     adresses publiques seulement (VITE_*)
├── openapi/
│   └── openapi.yaml                 copie versionnée du contrat du backend
├── public/                          manifeste PWA, icônes
├── e2e/                             tests Playwright
├── .github/workflows/               ci.yml, déploiement web
└── src/
    ├── main.tsx                     point d'entrée, fournisseurs (requêtes, auth, langue)
    ├── App.tsx
    ├── routes/                      définition des routes, gardes (utilisateur connecté)
    ├── pages/                       une page par écran, fines : elles assemblent des features
    │   ├── LandingPage.tsx          landing page publique (/)
    │   ├── HomePage.tsx             challenges publics + mes challenges (/challenges)
    │   ├── ChallengePage.tsx        classement, participants, activités, infos
    │   ├── ChallengeCreatePage.tsx  assistant de création
    │   ├── WodCreatePage.tsx        ajout ou modification d'un WOD (créateurs d'un défi CrossFit)
    │   ├── WodRankingPage.tsx       classement d'un WOD
    │   ├── ActivitiesPage.tsx       mes activités, par semaine
    │   ├── ActivityCreatePage.tsx
    │   ├── ActivityEditPage.tsx
    │   ├── ProfilePage.tsx          profil, compte (badges en V1.1)
    │   ├── OnboardingPage.tsx       prénom, nom, pseudo et division d'un profil incomplet
    │   ├── InvitePage.tsx           ouverture d'un lien d'invitation
    │   ├── CallbackPage.tsx         retour de connexion Auth0
    │   ├── SessionEndPage.tsx       compte supprimé ou bloqué, connexion impossible
    │   ├── Admin*Page.tsx           section d'administration (/admin)
    │   └── NotFoundPage.tsx
    ├── features/                    logique et composants par domaine
    │   ├── landing/                 sections de la landing page
    │   ├── auth/                    retour de connexion
    │   ├── challenges/              liste, carte, formulaire en étapes, édition titre/description
    │   ├── leaderboard/             tableau par catégorie, podium, podium général (médailles), statut « à risque »
    │   ├── activities/              formulaire de saisie, liste des activités
    │   ├── invitations/             partage de lien, inscription par le lien
    │   ├── profile/                 prénom, nom, pseudo, e-mail, langue (avatar en V1.1)
    │   ├── admin/                   tableau de bord, défis, comptes, journal, recalcul
    │   └── badges/                  V1.1
    ├── components/                  interface réutilisable (boutons, champs, mise en page, modales)
    ├── api/                         portable : aucun import de react-dom ni du navigateur
    │   ├── generated/               types générés depuis openapi.yaml (ne pas modifier)
    │   ├── client.ts                instance HTTP, jeton d'accès, renouvellement, erreurs
    │   ├── queryKeys.ts             clés de requête centralisées
    │   └── hooks/                   useChallenges, useLeaderboard, useCreateActivity, useMe, …
    ├── domain/                      portable : types (catégories, statuts), formats de distance,
    │                                durée, rang et fuseaux, schémas de validation (zod)
    ├── i18n/                        portable : fr.json, en.json, codes d'erreur traduits
    ├── lib/                         configuration (config.ts), auth, outils
    └── styles/                      jetons de design (couleurs, espacements), thème clair et sombre
```

**Règles de structure**

- Une **page** ne contient pas de logique : elle assemble des composants de `features/`.
- Une **feature** regroupe tout ce qui concerne un domaine : composants, hooks locaux, types.
- `src/api`, `src/domain` et `src/i18n` restent **portables** (aucun import de `react-dom` ni d'API du navigateur) pour que le mobile les réutilise tels quels en V2. Les composants d'interface sont propres à la plateforme.
- Aucun appel HTTP direct dans les composants : tout passe par les hooks de `src/api`.
- Les types de l'API sont **générés** depuis `openapi.yaml`, jamais écrits à la main.
- **Performance** : chaque page est chargée à la demande (`lazy`, table de `src/routes/pages.ts`), sauf l'accueil (`/challenges`), le retour de connexion, la page introuvable (`NotFoundPage`, importée par `src/routes/routes.tsx` et `src/routes/RequireAdmin.tsx`) et l'écran de fin de session (`SessionEndPage`, importé par `src/App.tsx`) ; la landing page (`/`) a son chunk et ses traductions (`src/i18n/landing`), jamais préchargés pour une personne connectée ; la section d'administration apporte de même ses traductions avec son chunk (`src/i18n/admin`, hors titre et noms de ses parties, utilisés par les routes et le profil) ; ce que la première page charge tient en un seul fichier (`vite.config.ts`). Une fois connecté, le code des autres pages est préchargé en arrière-plan quelques secondes après le démarrage ; si une page n'est pas encore là, son état de chargement s'affiche sous la barre de navigation. ✅ Le budget de taille, en gzip, est vérifié dans la CI après le build (`pnpm bundle:check`, valeurs dans `scripts/bundleBudget.ts`) : 240 kB de scripts au chargement initial, 11,5 kB de styles, 50 kB par chunk chargé à la demande (décidé avec l'utilisateur le 2026-11-21, voir #40 ; styles passés de 10 à 11 kB le 2026-11-23, SC-WEB-104, puis à 11,5 kB le 2026-12-12, décidé avec l'utilisateur pour la carte de WOD « affiche », SC-WEB-365). ✅ Objectif Lighthouse mobile (Performance) : **90 ou plus**, vérifié à la main sur le build de production (décidé avec l'utilisateur le 2026-11-21, voir #40). Les longues listes (classement, sans plafond de participants) laissent le navigateur sauter le rendu des lignes hors écran (`content-visibility`), sans les retirer de la page.
- Les tests sont à côté du code (`*.test.tsx`) ; les tests de bout en bout sont dans `e2e/` (`pnpm e2e`, Playwright, Chromium en taille téléphone 360 px et bureau). Ils tournent contre le serveur de développement, avec l'API simulée par les mocks MSW de `src/mocks/handlers.ts` (`@msw/playwright`) et un faux Auth0 répondu dans le test (`e2e/fakeAuth0.ts`) : le vrai SDK se connecte, sans aucun code de test dans l'application, donc rien qui puisse s'activer en production. L'horloge de la page est fixée (`e2e/fixtures.ts`).

**Écrans et fichiers (web, V1)**

| Écran | Fichier |
|---|---|
| Landing page | `pages/LandingPage.tsx` |
| Accueil et mes challenges | `pages/HomePage.tsx` |
| Détail et classement | `pages/ChallengePage.tsx` |
| Création | `pages/ChallengeCreatePage.tsx` |
| Ajouter ou modifier un WOD | `pages/WodCreatePage.tsx` |
| Classement d'un WOD | `pages/WodRankingPage.tsx` |
| Mes activités | `pages/ActivitiesPage.tsx` |
| Saisie d'activité | `pages/ActivityCreatePage.tsx` |
| Modification d'activité | `pages/ActivityEditPage.tsx` |
| Profil | `pages/ProfilePage.tsx` |
| Premier passage (onboarding) | `pages/OnboardingPage.tsx` |
| Invitation | `pages/InvitePage.tsx` |
| Connexion (retour Auth0) | `pages/CallbackPage.tsx` |
| Fin de session (compte supprimé ou bloqué, connexion impossible) | `pages/SessionEndPage.tsx` |
| Administration | `pages/AdminPage.tsx`, `pages/AdminDashboardPage.tsx`, `pages/AdminChallengesPage.tsx`, `pages/AdminChallengePage.tsx`, `pages/AdminChallengeSettingsPage.tsx`, `pages/AdminUsersPage.tsx`, `pages/AdminUserPage.tsx`, `pages/AdminUserActivityPage.tsx`, `pages/AdminJournalPage.tsx`, `pages/AdminWodCreatePage.tsx`, `pages/AdminWodEditPage.tsx` |

- En V2, l'interface mobile sera écrite séparément (composants natifs) ; la logique, les types et le client d'API sont partagés.

### 4.2 Écrans

| Zone | Écrans |
|---|---|
| Présentation | ✅ Landing page publique à `/` (SC-WEB-083), pour tout le monde, connecté ou non : fonctionnement de l'app et des défis, contenu statique sans appel d'API (README backend §2.11). « Commencer » lance la connexion, ou mène aux défis pour une personne connectée ; « Se connecter » devient « Mon compte » (vers `/challenges`) pour qui s'est déjà connecté sur l'appareil sans se déconnecter, même si la session n'a pas survécu à un rechargement (marque sur l'appareil, sans jeton ni identité) (décisions du 2026-11-23) |
| Entrée | Connexion / inscription, prénom et nom, pseudo facultatif, avatar, langue |
| Accueil | ✅ À `/challenges` (décision du 2026-11-23) : challenges publics ouverts, mes challenges (en cours, à venir, terminés) |
| Création | Assistant en 4 étapes (SC-WEB-073), 5 pour un défi CrossFit (Q-AA, SC-WEB-447) : Infos (titre, description, visibilité, les participants peuvent inviter) → Dates (durée, premier jour, fuseau, calendrier des semaines) → Catégories (sport de référence ; temps cumulé toujours, sauf pour un défi CrossFit : le WOD seul, fixe (Q-U, SC-WEB-412) ; distance cumulée, élimination avec sa hausse minimale X, Grand prix et D+ cumulé au choix) → WODs, défi CrossFit seulement, facultative (SC-WEB-447) : par semaine, ajouter (formulaire du WOD dans l'assistant, « Ajouter au défi », SC-WEB-452), modifier, dupliquer et retirer (SC-WEB-448), suivre un changement de dates (SC-WEB-450) → Vérifier (récapitulatif avec « Modifier » par partie, WODs par semaine compris, SC-WEB-449) et envoi, le défi et ses WODs ensemble (SC-WEB-453), refus du serveur sur un WOD (SC-WEB-451) ; en web, aperçu du défi dans la liste à côté des étapes |
| Programme | ✅ Section d'un défi CrossFit (SC-WEB-158), ouverte par le bouton « Programme » des sections du défi : les jours d'une semaine et leurs WOD, règles au §2 (catégorie WOD) ; « Ajouter un WOD » tant qu'il reste un jour, aujourd'hui ou à venir dans le fuseau du défi, même avec des WODs (SC-WEB-220, Q-M), « Dupliquer » pour les créateurs (SC-WEB-421), « Modifier » sur un WOD modifiable (SC-WEB-240), lien vers le classement d'un WOD d'une semaine commencée ; avant le départ, carte de la page du défi à venir, pour les créateurs seuls (SC-WEB-186) |
| Ajouter un WOD | Page `/challenges/:challengeId/program/new` d'un défi CrossFit, pour ses créateurs seulement (SC-WEB-183) : accès, en-tête, états ; d'abord le type du WOD (AMRAP, For Time, EMOM, Tabata, Max), chacun avec son texte explicatif, et le rappel « Rx passe toujours devant Scaled », sauf sous un Max (SC-WEB-344), puis, sous le type choisi, le temps imparti d'un AMRAP, en minutes et secondes, de 1 min à 4 h (SC-WEB-377), le time cap facultatif d'un For Time, de 1 s à 4 h (SC-WEB-378), ou la variante d'un EMOM (Max reps, Death by, Temps cumulé), chacune avec son texte, aucune choisie au départ (SC-WEB-379), puis sa durée, de 1 à 240 minutes entières (SC-WEB-382), ou la variante d'un Tabata (Total, choisie au départ, ou Pire intervalle), chacune avec son texte, sans durée à régler (SC-WEB-380), ou l'unité d'un Max (kg, lbs ou cm, SC-WEB-418) et son temps imparti facultatif, de 1 min à 4 h (Q-Y, SC-WEB-445) ; jour, aujourd'hui ou à venir, même avec des WODs (Q-M), nom (SC-WEB-196) et description, au moins l'un des deux (Q-Z, SC-WEB-446), note du coach facultative, sans parties (Q-N, SC-WEB-416) ni nature (Q-X, SC-WEB-444) ; prérempli par « Dupliquer », le jour vide (SC-WEB-421) ; publication (SC-WEB-193), puis programme ouvert à la semaine du WOD (SC-WEB-194), refus du serveur par champ (SC-WEB-190) ; avertissement avant de quitter une saisie commencée (SC-WEB-195) |
| Modifier un WOD | Page `/challenges/:challengeId/program/:wodId/edit` « Modifier le WOD » : même formulaire prérempli, son jour gardé même passé, « Enregistrer », WOD introuvable ou non modifiable expliqué (SC-WEB-239) ; WOD déjà saisi : jour figé, type du WOD et ses réglages, unité et temps imparti d'un Max compris, grisés (SC-WEB-344, SC-WEB-377, SC-WEB-418, SC-WEB-445), titre, description et note du coach modifiables (SC-WEB-234, SC-WEB-416) ; suppression avec confirmation (SC-WEB-235) |
| Classement d'un WOD | Page `/challenges/:challengeId/program/:wodId/ranking` (SC-WEB-248), ouverte depuis « Par WOD » du classement WOD et depuis le Programme (WOD d'une semaine commencée) ; son contenu suit la catégorie WOD du §2 |
| Challenge | ✅ Classement par catégorie et général (sauf CrossFit), choisi par les vignettes « Où tu en es » (sans vignettes : sélecteur de catégorie) ; plus d'onglets : Activités, Participants et, pour un défi CrossFit, Programme sont des boutons en haut de la carte Détails (sous le titre en mobile), et les activités du défi, comme celles d'un participant, sont groupées par semaine (décisions du 2026-12-14, SC-WEB-430, SC-WEB-435) ; statut live (« objectif atteint », « à risque »), participants, activités, badges du challenge, infos, invitations |
| Activité | Saisie : sport, date, durée, distance si le sport en produit |
| Profil | Prénom et nom modifiables, e-mail (lecture seule), pseudo modifiable, avatar, langue, badges obtenus, supprimer le compte (traité comme un abandon) |
| Badges (créateur) | Création et gestion des badges d'un challenge : nom, description, assistant de condition |
| Administration | ✅ Section `/admin`, réservée aux comptes `is_admin` (les autres voient « Page introuvable », sans télécharger son code) : tableau de bord, défis (fiche, réglages, participants, recalcul avec aperçu et motif), comptes (fiche, activités et leurs scores de WOD : SC-WEB-242, SC-WEB-243, SC-WEB-293), journal des actions ; WOD d'un défi CrossFit : ajout (`/admin/challenges/:challengeId/wods/new`, SC-WEB-284), modification (`…/wods/:wodId/edit`, SC-WEB-287) et suppression depuis la fiche (SC-WEB-238), avec aperçu et motif comme un recalcul |
| V2 | Connexion aux marques sportives (Strava, Polar, Garmin, Coros) |

### 4.3 Données et état

- ✅ **Données serveur** : TanStack Query (cache, rafraîchissement), configuré dans `src/api/queryClient.ts` ; clés de requête centralisées dans `src/api/queryKeys.ts`.
- ✅ **V1 : classement mis à jour au rafraîchissement** : rechargement à l'ouverture de l'écran et au retour dans l'app ; ni bouton « Actualiser » ni geste maison, le tirer-pour-rafraîchir natif du navigateur recharge la page (décision du 2026-11-20 ; rafraîchissement automatique reporté à SC-WEB-055).
- ✅ **État local** : minimal, sans bibliothèque d'état global : contextes React pour la session, la langue et les messages (décision FD4).
- ✅ **Formulaires** : react-hook-form avec des schémas `zod` dans `src/domain/schemas` (décision FD7), reprenant les règles du contrat de l'API ; messages d'erreur en clés de traduction.
- Plus tard : mise à jour instantanée via flux serveur (SSE) sans changer les écrans.

### 4.4 Navigation et invitations

- Web : React Router. Mobile : Expo Router.
- ✅ `/` est la landing page publique ; l'accueil de l'app (les défis) est à `/challenges`, page de départ de l'app installée et retour par défaut après connexion. Toutes les autres pages exigent une connexion, puis ramènent à la page demandée (décision du 2026-11-23, SC-WEB-083).
- **Liens profonds** (universal links et app links) pour les invitations : un lien d'invitation ouvre l'app au bon challenge, ou la page web si l'app n'est pas installée.
- ✅ Lien d'invitation (SC-WEB-038) : `<origine de l'app>/invite#<jeton>`. Le jeton est dans le **fragment**, que le navigateur n'envoie jamais à l'hébergeur (journaux d'accès) ni dans l'en-tête Referer ; le lien ne porte rien d'autre (décision du 2026-11-20). ✅ Avant tout appel, la page vérifie la forme du jeton : base64url (`A-Z`, `a-z`, `0-9`, `_`, `-`), 1 à 256 caractères ; sinon elle dit que le lien n'est pas valide (décision du 2026-11-20 ; le serveur émet 43 caractères et ne vérifie aucune forme).
- ✅ Ouvrir un lien d'invitation valide (après la connexion, et l'onboarding d'un nouveau compte) **inscrit au défi** et ouvre sa page, sans page intermédiaire « Accepter » ni « Voir le défi » ; une fois le défi ouvert, le lien quitte l'historique. Déjà participant : la page du défi s'ouvre. Refus (inscriptions closes, abandon, lien invalide ou expiré) : message traduit et retour à l'accueil (décision du 2026-11-23, SC-WEB-107).
- ✅ « Inviter des amis » s'affiche pour les créateurs, et pour les participants actifs si `members_can_invite` est vrai, **jusqu'à `registration_deadline`** (fin de la semaine 1) ; au-delà, le bouton est masqué, et le refus du serveur (`registration_closed`) reste traduit si l'horloge de l'appareil est décalée (décision du 2026-11-20).

### 4.5 Authentification côté client

- SDK Auth0, flux Authorization Code avec PKCE ; l'app demande un **access token** pour l'API du backend (audience), pas seulement l'ID token.
- Mobile : jetons dans le Keychain / Keystore (`expo-secure-store`).
- Un intercepteur du client API ajoute le jeton et renouvelle la session au besoin.
- ✅ Web (SC-WEB-016) : `@auth0/auth0-react` derrière l'interface `Auth` (`src/lib/auth`), avec un double de test. Connexion par la page Auth0 (Universal Login, dans la langue de l'app) ; en V1, code à usage unique par e-mail. Jetons **en mémoire** avec refresh token tournant (`cacheLocation: 'memory'`, jamais `localStorage`) ; le refresh token est révoqué à la déconnexion. Retour après connexion par `/callback`, vers un chemin de l'app seulement.
- ✅ Limite acceptée : après un rechargement de la page, le refresh token gardé en mémoire est perdu ; la session revient par la connexion silencieuse d'Auth0 (iframe, `useRefreshTokensFallback`) quand le navigateur l'autorise ; Safari et les navigateurs qui bloquent les cookies tiers repassent alors par la page de connexion Auth0 (un aller-retour, silencieux si la session Auth0 est encore valide). Un domaine personnalisé Auth0 (au déploiement) le supprimera.
- ✅ Toute l'app exige une connexion (SC-WEB-017), sauf `/` (landing page, SC-WEB-083) et `/callback` : une personne non connectée part directement vers la page de connexion Auth0 et revient sur la page demandée (sans arrêt visible si la session Auth0 est encore valide, ce qui couvre aussi le rechargement sous Safari).
- ✅ Session perdue (401 après tentative de renouvellement) : le cache est vidé, puis l'app se reconnecte et revient sur la page en cours. Si l'API refuse aussi la nouvelle session (401 moins d'une minute après une reconnexion automatique), l'app s'arrête sur un écran « Connexion impossible » avec « Réessayer » au lieu de boucler. Compte supprimé (`account_deleted`) : déconnexion locale, écran dédié et bouton « Terminer » qui ferme aussi la session Auth0. La déconnexion volontaire (`useSignOut`) vide le cache avant de quitter l'app.
- Configuration : `VITE_AUTH0_DOMAIN`, `VITE_AUTH0_CLIENT_ID` (identifiant public de l'application « Olympish Web », à reporter depuis le dashboard Auth0) et `VITE_AUTH0_AUDIENCE` ; l'app ne démarre pas tant qu'elles manquent.

### 4.6 Langues, dates et unités

- ✅ Français et anglais, avec la langue de l'appareil par défaut (i18next). ✅ Langue de repli : **anglais** (appareil ni en français ni en anglais). Les deux fichiers de traduction ont toujours les mêmes clés (`pnpm i18n:check`, dans `pnpm check` et la CI).
- ✅ Distances en **km** uniquement ; le résultat d'un Max est dans l'unité du WOD, kg, lbs ou cm, formaté selon la langue (« 112,5 kg » / « 112.5 kg », Q-O, SC-WEB-419).
- Les dates d'un challenge s'affichent dans **son** fuseau (ex. Montréal), avec une indication claire si l'utilisateur est dans un autre fuseau.
- Les erreurs de l'API sont traduites à partir de leurs codes stables.

### 4.7 Images

- Avatar : l'app demande une URL signée à l'API, envoie le fichier directement au bucket, puis confirme à l'API.
- Compression et recadrage côté client avant l'envoi.

### 4.8 Hors-ligne et notifications

- ✅ V1 : connexion requise, y compris pour la saisie d'activité.
- 🟡 Plus tard : file d'attente locale pour la saisie hors ligne (avec clé d'idempotence côté API).
- V3 : notifications push (rappel d'objectif, dépassement, fin de challenge).

### 4.9 Qualité, build et distribution

- 🟡 Tests : Vitest et Testing Library (composants), Playwright (web), Maestro (parcours mobile).
- Suivi d'erreurs sur web et mobile (ex. Sentry) ; analytics produit plus tard, avec consentement.
- ✅ CI GitHub Actions (`.github/workflows/ci.yml`) sur chaque pull request et sur `main` : `typecheck`, `lint`, `test`, `build`. Claude relit chaque pull request (`.github/workflows/claude-review.yml`) et commente seulement, sans droit de pousser ni de fusionner ; il lui faut le secret de dépôt `CLAUDE_CODE_OAUTH_TOKEN`.
- ✅ Protection de `main` (réglée à la main dans GitHub, Settings > Rules) : pull request obligatoire (sans approbation exigée : un seul mainteneur), vérifications « typecheck, lint, test, build » et « end-to-end (Playwright) » vertes avant fusion, pas de push forcé ni de suppression, sans contournement.
- ✅ Web : **Firebase Hosting**, dans le projet GCP `sport-challenge-prod`, production seule comme le backend (pas de staging). Déployé par la CI (`.github/workflows/deploy.yml`) automatiquement après chaque fusion sur `main` (CI verte), sans approbation, dans l'Environment GitHub `production` limité à `main` : aucune validation humaine, y compris pour un lancement à la main (risque accepté, `docs/deploiement.md`) ; en-têtes (cache, sécurité, politique de contenu) générés par `scripts/hostingConfig.ts`. Mise en place : `docs/deploiement.md` ; exploitation (déploiement, retour arrière, caches, liste de contrôle avant ouverture) : `docs/runbook.md`.
- Mobile : builds avec EAS Build, diffusion de test par TestFlight (iOS) et pistes de test internes (Android), puis publication sur les deux stores.
- Les stores exigent une étiquette de confidentialité, et une option de signalement ou de blocage si du contenu public est visible.

### 4.10 Web d'abord, mobile en V2

- ✅ **V1 = web uniquement**, en une seule application Vite. Le monorepo pnpm (`apps/web`, `apps/mobile`, `packages/…`) sera créé en V2 ; d'ici là, le code partageable reste isolé dans `src/api`, `src/domain` et `src/i18n`.
- 🟡 **Web conçu pour le téléphone d'abord** (écrans de 360 px, zones tactiles d'au moins 44 px), puisque la saisie d'une sortie se fait souvent juste après l'effort, depuis un téléphone. Application web **installable** (PWA : manifeste et icônes) comme passerelle jusqu'à la V2.
- ✅ **Les dossiers partageables restent indépendants de la plateforme** (`src/api`, `src/domain`, `src/i18n` : aucun import du navigateur, de `react-dom` ni de `react-native`) pour que le mobile les réutilise tels quels en V2 : client d'API, schémas, domaine, traductions.
- Les liens d'invitation ouvrent une **page web** (ils fonctionnent partout) ; les liens profonds vers l'application viendront avec le mobile.
- Les formalités des stores (comptes développeur, étiquettes de confidentialité, signalement, builds) sont reportées à la V2.
- ✅ Styles : **Tailwind CSS v4**, avec les jetons de `docs/design/design.md` en variables CSS (`src/styles/tokens.css`) ; polices Inter et Space Grotesk servies par l'application (Fontsource). Décision FD1, validée au ticket SC-WEB-003.
- 🟡 Composants du type shadcn/ui, ajoutés un par un à l'usage : à valider avec le premier composant qui en a besoin.

---

## 5. Contrat avec le backend

- Source de vérité : `openapi.yaml` du dépôt backend. Le client TypeScript de `src/api` est **généré** depuis ce fichier ; on ne l'écrit jamais à la main.
- API versionnée sous `/api/v1`.
- Les erreurs arrivent avec un **code stable** ; l'interface les traduit en français ou en anglais à partir de `src/i18n`.
- Les listes utilisent une **pagination par curseur**.
- Les créations d'activité envoient une **clé d'idempotence** (utile pour le hors-ligne et les envois répétés).
- Les adresses de l'API et la configuration d'authentification (domaine, audience) viennent de variables d'environnement, une par environnement (développement, production) ; une seule configuration est déployée, la production (`docs/deploiement.md`).
- Toute évolution de l'API passe d'abord par le backend ; le frontend régénère son client.
- ✅ Synchronisation : `pnpm api:sync` copie le contrat dans `openapi/openapi.yaml` (versionné), depuis la variable `API_CONTRACT` (chemin ou adresse https), sinon le backend cloné à côté (`../backend` ou `../sport-challenge-api`), sinon la branche `main` du backend. Avant d'écraser la copie, il compare les deux contrats avec oasdiff (dans Docker) et s'arrête sur un changement incompatible ; `--accept-breaking` l'accepte après relecture.
- ✅ Génération (FD6) : `pnpm api:generate` produit les types dans `src/api/generated/schema.ts` avec `openapi-typescript` ; la CI échoue si ces types ne correspondent plus au contrat. Le client `openapi-fetch` et les hooks TanStack Query arrivent avec le premier écran qui appelle l'API.

---

## 6. Conformité côté client

> Je ne suis pas juriste : ces points sont à faire valider avant le lancement public.

- ✅ **Pas de pages légales ni de consentement en V1** (décision du 2026-11-20, SC-WEB-042 abandonné) : l'app est réservée à un cercle d'amis. Ni politique de confidentialité, ni conditions d'utilisation, ni bannière de consentement. Le suivi d'erreurs (Sentry) fonctionne sans consentement, sans nom, e-mail, jeton ni adresse IP conservée (SC-WEB-045). À revoir si l'app s'ouvre au-delà de ce cercle, et avant toute publication sur les stores en V2 : Apple et Google exigent alors une URL de politique de confidentialité pour une app qui crée des comptes.
- **Analytics produit** : aucune en V1 ; si elles arrivent, consentement explicite avant tout envoi (et pages légales à rouvrir).
- **Suppression de compte depuis l'app** : à ma connaissance, Apple l'exige pour toute app qui permet de créer un compte. Le backend anonymise et traite cela comme un départ des challenges.
- **Étiquettes de confidentialité** des stores et justification de chaque permission demandée (photos pour l'avatar, notifications, plus tard Apple Health ou Health Connect).
- Les stores demandent un moyen de **signaler ou bloquer** un utilisateur ou un contenu quand du contenu public est visible (pseudos et avatars des challenges publics) : à prévoir même sans système de litige pour les activités.
- Afficher la marque et les mentions exigées par chaque fournisseur sportif quand les synchronisations arriveront (V2 et suivantes).

---

## 7. Feuille de route

1. **V1 (web uniquement)** : connexion, accueil (challenges publics et les miens), création de challenge en étapes, détail avec classement par catégorie, saisie d'activité, invitations par lien, profil, français et anglais, web adapté au téléphone et installable. Les badges et l'upload d'avatar sont **reportés en V1.1** (avatars à initiales en V1).
2. **V2** : application mobile (Expo) qui réutilise les paquets partagés ; écrans de connexion aux marques sportives (Strava, puis Polar) sur le web et le mobile ; liens profonds.
3. **V3** : notifications push, classement en temps réel, saisie hors ligne, Garmin et Coros.

---

## 8. Questions ouvertes

- ❓ V2 : l'application mobile arrive-t-elle avec les synchronisations Strava et Polar, ou avant ?
- ✅ Hébergement du web : Firebase Hosting, production seule (décision du 2026-11-21, `docs/deploiement.md`).
- ✅ Structure du dépôt : une seule application Vite en V1 ; monorepo pnpm (avec ou sans Turborepo, à décider alors) à l'arrivée du mobile en V2.
- ✅ État local : contextes React, sans bibliothèque d'état global (décision FD4, §4.3).
- ❓ Confirmer les points marqués 🟡.
