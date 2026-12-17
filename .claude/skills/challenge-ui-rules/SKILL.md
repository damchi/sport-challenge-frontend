---
name: challenge-ui-rules
description: Règles d'affichage et de saisie des challenges du frontend Olympish (catégories à la carte, sport de référence, classements, statuts, participation, activités, fuseaux, résultats figés, programme et WOD d'un défi CrossFit). À utiliser pour tout écran qui crée un challenge, affiche un classement, permet de rejoindre ou de quitter, saisit une activité ou ses scores de WOD, ou montre, ajoute ou modifie un WOD.
---

# Règles d'interface des challenges

> **V1 = web uniquement.** Ignore tout ce qui concerne le mobile, Expo, EAS, Maestro et les liens profonds : c'est reporté à la V2.

Les règles produit ne sont **pas** recopiées ici. Lis celles de l'écran avant de le construire :

- `README.md` §2 : résumé des règles côté interface et décisions propres à l'interface (mention « manuelle », visibilité des activités entre participants…) ;
- `README.md` §4 : écrans (§4.2), rafraîchissement (§4.3 : ni bouton « Actualiser » ni geste maison en V1), invitations et liens invalides ou expirés (§4.4), dates et unités (§4.6) ;
- `docs/design/design.md` : libellés (« Abandonner », pas « Quitter »), statuts (« A abandonné »), confirmations des actions définitives ;
- README du backend §2, qui fait foi : §2.1 challenges, §2.2 participation (un exclu apparaît comme un abandon), §2.3 catégories, §2.5 activités, §2.6 classement, §2.7 badges, §2.12 administration.

Ce skill dit **comment** les afficher.

## Le serveur décide, l'interface reflète

- Une action, une échéance ou un statut ne s'affiche que d'après les champs de l'API : `can_join`, `locked`, `week_ends_at`, `locks_at` (verrouillage d'une semaine : points provisoires, dernier moment pour saisir ou corriger des scores de WOD), statut de l'élimination (`reached`, `at_risk`, `in_progress`, `eliminated`), minimum de la semaine, `has_overall` (le défi a un podium général), `editable` et `has_counting_result` d'un WOD. Jamais de formule recopiée côté client.
- Quand une action n'est plus possible (rejoindre après la semaine 1, ajouter une activité après le verrouillage de sa semaine, inviter après la fermeture des inscriptions), son bouton disparaît et un texte dit pourquoi : jamais d'impasse. Les actions de créateur (ajouter un créateur, exclure, supprimer) ne s'affichent qu'aux créateurs.
- Champ manquant : skill `api-client-sync`, section « Si le contrat ne suffit pas ».

## Catégories et classement

- Un classement à la fois. « Général » (podium par médailles, présent quand le défi en a un, `has_overall`, jamais en CrossFit) s'ouvre par défaut (décisions du 2026-12-07 et du 2026-12-08), sinon la première catégorie ; le classement choisi vit dans l'adresse (`?category=`), posé par les cartes de « Où tu en es » ou, sans elles, par un sélecteur.
- Affiche les catégories que le serveur renvoie, **dans son ordre**, sans supposer leur nombre, chacune avec son podium. Les noms viennent des clés de traduction, jamais des identifiants techniques. Le contenu du classement du WOD suit le README §2 (catégorie WOD), en cours de réécriture : ne le décris pas ici.
- Division du WOD inconnue : quand le classement entier ne charge pas, l'onglet Classement (sans division dans l'adresse) et la page du classement d'un WOD affichent une erreur avec « Réessayer » à la place du choix de la division, jamais une division devinée ; dans l'onglet, une division donnée par l'adresse s'affiche quand même, comme la liste « Par WOD » demandée par l'adresse, sans division (décision du 2026-12-08, SC-WEB-338).
- Podium des 3 premiers rangs ; ex aequo au même rang ; la ligne de l'utilisateur est mise en évidence et reste visible ; heure de dernière mise à jour affichée. Ces choix d'affichage ne sont écrits qu'ici.
- Un participant parti (abandon ou exclusion) est affiché « A abandonné », sans mention « exclu », hors podium (README du backend §2.2, `docs/design/design.md`).
- Challenge terminé : résultats en lecture seule.

## Statuts et échéances

- Jamais la couleur seule : un texte ou une icône accompagne chaque statut.
- L'échéance de la semaine s'affiche dans le fuseau du challenge, près de l'avancement.
- Une personne éliminée voit la semaine de son élimination ; elle reste classée dans les autres catégories.

## Défi CrossFit : programme et WOD

- **Programme** (section des membres une fois le défi commencé, bouton « Programme » ; avant le départ, carte de la page du défi à venir, créateurs seuls) : les jours d'une semaine, chacun avec ses WODs ou « Pas de WOD », le jour en cours marqué dans le fuseau du défi. Semaines visibles et règles : README §2, catégorie WOD.
- **Ajouter ou modifier un WOD** (créateurs) : un type (AMRAP, For Time, EMOM, Tabata, Max) et ses réglages, puis une **liste d'exercices**, au moins un, dans l'ordre (plus de description, décisions du 2026-12-17, Q-AB à Q-AI) : chacun avec sa quantité et, selon l'exercice, sa charge ou sa hauteur, hommes et femmes, et une version assouplie (Scaled) facultative ; un For Time a des séries et un départ régulier facultatif (un temps par série à la saisie) ; un For Time ou un AMRAP peut avoir plusieurs parties, pour **un seul résultat** ; un Max, un seul exercice. Nom et note du coach facultatifs. Il se modifie tant que le WOD est `editable` (jusqu'au verrouillage de sa semaine, README §2, catégorie WOD) ; dès un résultat qui compte (`has_counting_result`), jour, type, réglages, exercices, séries, parties et départ sont grisés pour le créateur, avec une phrase qui dit pourquoi, le nom et la note restant modifiables ; il ne se supprime plus, sauf par un admin depuis la fiche du défi. Quitter une saisie commencée demande confirmation.
- **Valider ce WOD** (Programme) : ouvre la saisie de l'activité préremplie pour ce WOD (README §2, Activités).
- **Scores de WOD** : saisis avec l'activité CrossFit, dans la section « Scores de WOD » ; un refus du serveur s'affiche sous le champ concerné, ou dans la section quand il porte sur le WOD. Détail : README §2, Activités.

## Formulaires

- **Création** : assistant par étapes, validé par les schémas de `src/domain/schemas` ; récapitulatif avant l'envoi avec les dates dans le fuseau choisi et ce qui ne sera plus modifiable ensuite.
- **Édition** : seuls les champs que le README déclare modifiables ; le reste en lecture seule.
- **Saisie d'activité** : champs selon le sport, d'après le catalogue de l'API (distance seulement si le sport en produit) ; la vitesse n'est jamais saisie, elle s'affiche telle que l'API la calcule ; dates et boutons modifier / supprimer limités par `locked` et les bornes fournies par l'API ; clé d'idempotence, bouton désactivé pendant l'envoi ; après l'envoi, indique dans combien de challenges l'activité compte.
- **Actions irréversibles** (abandonner, exclure, supprimer le challenge) : confirmation qui dit les conséquences décrites par le README, en termes clairs.

## Badges (V1.1, reportés après la V1 : ne rien développer en V1)

- **Créateur** : formulaire de création avec un **assistant de condition** (jamais de saisie libre) : mesure (distance, durée, nombre d'activités) → portée (une seule sortie, une semaine, tout le challenge, plusieurs semaines de suite) → filtre de sport (tous, course seule, un sport) → seuil. Aperçu en une phrase lisible (« 10 km sur une seule course »). Un badge déjà gagné par quelqu'un n'est plus modifiable ni supprimable (cacher ces actions, d'après les champs de l'API).
- **Participant** : liste des badges du challenge avec leur condition, ceux déjà gagnés et la progression si l'API la fournit. Nouveau badge repéré au rechargement (V1) : message de félicitations, sans attendre un temps réel.
- Limite de 50 badges par challenge : message clair quand elle est atteinte.
- Les badges sont gagnés dès que la condition est atteinte : ne jamais afficher « à la fin de la semaine ».

Ces décisions d'interface des badges ne sont écrites qu'ici : garde-les tant qu'elles ne sont pas dans le README.

## Formats et conformité

- Dates, distances, durées et rangs : skill `i18n-and-formats`.
- Contenu d'autres utilisateurs (pseudos) affiché comme du texte ; suppression de compte accessible depuis le profil.
- Contenu public d'autres utilisateurs : prévoir de le signaler et de le bloquer (README §6, exigence des stores).
