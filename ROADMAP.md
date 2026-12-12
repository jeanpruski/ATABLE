# Feuille de route — À Table

Mise à jour : 12 décembre 2026. Dépôt initialement vide hors README ; remote GitHub conservé. Hébergement : The World avec N0C, confirmé par l’utilisateur.

## Phase 1 — MVP

- [x] Monorepo npm : frontend, backend, shared, optimizer ; TypeScript strict, lint et formatage.
- [x] Modèle relationnel, migration initiale SQLite/MySQL et seed rejouable.
- [x] Deux comptes, foyer partagé, authentification privée et sessions persistantes.
- [x] Catalogue de 80 recettes, favoris et CRUD des recettes personnelles.
- [x] Ingrédients, conditionnements et prix estimés ou saisis par le foyer.
- [x] Menus configurables et optimisation du panier avec contraintes, scoring et explications.
- [x] Lots de 1 à 28 repas exactement à partir d’une date proposée/modifiable, aperçu du dernier repas et choix du premier créneau.
- [x] Verrous, remplacement, échange de créneaux, repas libre/restes et restaurant.
- [x] Glisser-déposer souris/tactile dans le calendrier, échange ou déplacement libre, formulaire de date accessible, confirmation des verrous et protection des repas préparés.
- [x] Calendrier hebdomadaire des menus demandé par l’utilisateur : vue par défaut, déjeuners/dîners, semaines navigables, jour courant et vue liste alternative.
- [x] Courses partagées par rayon, produits ajoutés, copie texte et impression PDF.
- [x] Validation des achats, stocks et confirmation de préparation transactionnelles/idempotentes.
- [x] Interface responsive, navigation mobile.
- [x] Validation locale : types, lint, build, tests métier/API, parcours navigateur et archive de livraison.

## Phase 2 — déploiement

- [x] Vérifier la documentation officielle N0C et écrire un guide adapté à The World.
- [x] Point d’entrée CommonJS et CLI DB compilée, archive de livraison sans secrets.
- [x] Documenter variables, sous-domaine, HTTPS, mises à jour, sauvegarde et retour arrière.
- [x] Versions Node 22 et 24 disponibles, confirmées par l’utilisateur ; Node 24 retenu.
- [x] Préparer localement GitHub Actions, une clé CI distincte et un récepteur limité à À Table.
- [x] Installer le récepteur et les secrets, publier le workflow et activer les déploiements après vérification serveur.
- [x] Confirmer MariaDB 10.11.20, l’accès SSH dédié, Node 24.24.0 ; conserver TRUST_PROXY=0 sans élargir la confiance aux en-têtes.
- [x] Sous-domaine `atable.prjski.com` créé par l’utilisateur (cible corrigée).
- [x] Vérifier son dossier dédié et HTTPS, configurer uniquement son application Node et sa base dédiée.
- [x] Exécuter migrations/seed sur MariaDB réel et les 19 tests API sur MySQL 8.4 jetable dans GitHub Actions.
- [x] Déployer, vérifier HTTPS/Passenger, version servie, interface Chromium ordinateur/mobile et première connexion réelle.
- [ ] Valider Safari/iPhone réel, restauration SQL dans une base isolée et politique de sauvegarde/rétention.

## Phase 3 — personnalisation

- [ ] Notes individuelles, retours détaillés et exclusions « à ne plus proposer ».
- [ ] Historique des menus et récence dans le score.
- [ ] Lots multiples, restes cuisinés, conservation et ordre chronologique de consommation.
- [ ] Préférences persistantes par personne, allergènes et contraintes viande/poisson plus fines.
- [ ] Statistiques calculées sur les achats, historique et gaspillage déclaré ; distinguer estimations et mesures.
- [ ] PWA iPhone, dernière liste hors connexion et résolution des conflits à la synchronisation.
- [ ] Réinitialisation de mot de passe privée et journal d’administration.

## Phase 4 — comparaison et automatisation

- [ ] Import CSV et tickets/OCR.
- [ ] Produits/enseignes multiples éditables, historique des prix, promotions et sources autorisées.
- [ ] Comparaison Frichti : courses/plats, livraison, remises, minimum de commande.
- [ ] Paniers équivalents, prix inconnus et formats multiples combinés.

## Validation de la session

- TypeScript strict, ESLint et builds frontend/backend : réussis.
- 39 tests métier/API : réussis, dont conditionnements, unités, contraintes, lots exacts et dates proposées, authentification, isolation du foyer et doubles validations concurrentes.
- 2 parcours Playwright : réussis, Chromium ordinateur et émulation iPhone (Chromium, pas Safari natif). Création du foyer → génération/verrou → courses → achat → rechargement → préparation → recette personnelle.
- Captures ordinateur/mobile inspectées ; photographie chargée et absence de débordement horizontal vérifiées.
- Archive extraite dans un répertoire temporaire, `npm ci --omit=dev` hors ligne, migration/seed et serveur compilés vérifiés avec Node 24.24.0. Aucun compte préconfiguré, données privées ou secret dans l’archive.
- Audit npm après correction de Zod/esbuild : aucune vulnérabilité connue signalée.
- Base locale persistante initialisée avec le seul catalogue ; aucun compte personnel ou faux achat créé dans cette base. Les données E2E sont isolées puis supprimées.
- Aperçu intégré indisponible : vérification visuelle effectuée à partir des captures des tests. Aucun hébergement distant modifié, aucun push Git effectué.
- À valider sur l’hébergement : schéma/pilote MySQL réel, proxy, Passenger, HTTPS, sauvegarde/restauration et Safari/iPhone réel.

## Évolution du calendrier — 12 décembre 2026

- Calendrier du lundi au dimanche, avec les créneaux réellement planifiés. Les jours extérieurs au menu sont identifiés, et masqués dans l’agenda mobile pour éviter des sections vides.
- Navigation limitée aux semaines couvertes par le menu ; retour au début ou à la semaine courante lorsqu’elle appartient au menu.
- Les cartes réutilisent les mêmes actions dans les deux vues : recette, verrou, remplacement, échange et confirmation de préparation. Le calendrier lit les repas persistés, sans nouvelle table ni duplication des données.
- Vue liste conservée dans le paramètre URL `vue=liste`, y compris après régénération.
- Validation réussie : TypeScript, ESLint, build et les deux parcours Playwright ordinateur/mobile. Les parcours couvrent six repas (déjeuners et dîners), le passage du 27 décembre 2026 à la semaine du 28 décembre au 3 janvier 2027, les bornes de navigation, la consultation de recette, les verrous après régénération, le retour à la liste et l’absence de débordement horizontal. Captures inspectées.

## Lots de X repas à partir d’une date — 12 décembre 2026

- Formulaire par nombre de repas, avec date proposée : prochain repas non préparé et non passé du menu actuel, sinon aujourd’hui. Raccourcis aujourd’hui, demain, lundi prochain.
- Aperçu du nombre de personnes, de la durée, du dernier créneau et de toutes les dates avant validation. Déjeuners/dîners et choix du premier créneau ; dernier jour partiel si nécessaire.
- Créneaux calculés par la même fonction dans l’aperçu et le moteur. Contrat API compatible avec les anciennes requêtes par jours ; options exactes persistées sans migration SQL.
- Remplacement du menu actif et portée des verrous indiqués dans le formulaire. Aucun ajout implicite à l’historique.
- Validation réussie : 34 tests métier/API, types, lint et build. Les deux parcours navigateur passent sur ordinateur et au format iPhone : proposition de date, raccourcis aujourd’hui/demain, cinq repas exactement, modification du premier créneau, aperçu des dates, calendrier, régénération, courses et préparation. Captures inspectées. Les tests de calendrier couvrent aussi les changements d’année et d’heure et la compatibilité des anciens appels par jours.

## Glisser-déposer des menus — 12 décembre 2026

- Poignée de glisser-déposer, distance minimale souris, appui long tactile, surbrillance du créneau et aperçu du repas pendant le geste. Capteur clavier et formulaire Déplacer permettant aussi une autre date/semaine.
- Destination occupée : échange ; destination libre : déplacement. Les deux créneaux sont visibles et les jours libres peuvent être affichés sur mobile.
- Confirmation si source ou cible verrouillée, verrou conservé avec le repas. Les repas préparés sont fixes. Annulation avant confirmation sans enregistrement.
- API transactionnelle avec contrôle du foyer, instantané source/cible, protection des reprises réseau, révision des bornes du menu et aucun changement de stock ou de panier.
- Module du calendrier chargé à la demande pour préserver le chargement de l’accueil et des courses. Audit après installation : aucune vulnérabilité connue signalée.
- Validation réussie : 39 tests métier/API, types, lint et build. Les deux parcours navigateur passent : vrais gestes souris et tactile par appui long, dépôt sur créneau occupé et libre, maintien de l’aperçu dans l’écran, déplacement par date au clavier, persistance après rechargement, confirmation/annulation des verrous et contrôle des stocks/courses. Captures inspectées.

## Préparation de la mise en ligne — 12 décembre 2026

- Cible confirmée par l’utilisateur après vérification : `atable.prjski.com` ; racine du document N0C déclarée `/atable`.
- HTTPS et page de démonstration Node 24.24.0 confirmés. Le code À Table et la base dédiée ne sont pas encore transférés/configurés.
- Paramètres d’accès SSH retrouvés en lecture seule dans `../budg` : `node176-eu.n0c.com:5022`, utilisateur `ghmhtrcg`, clé personnelle `~/.ssh/budg_planethoster`, fichier de clé d’hôte vérifiée conservé dans les sauvegardes privées BUDG.
- Le serveur accepte la clé publique, mais la clé privée est protégée par phrase secrète et n’est pas chargée dans l’agent du Mac. Sa phrase étant introuvable, l’utilisateur choisit une clé distincte `~/.ssh/atable_planethoster`, encore à créer/charger localement puis à ajouter dans N0C. Procédure documentée ; ne jamais demander la phrase dans le chat ni remplacer les clés existantes.
- BUDG n’a reçu aucune modification. Ne pas réutiliser sa clé CI à commande restreinte, sa base, ses secrets ou son script de déploiement pour À Table.
- À faire après accès SSH : relever le chemin absolu d’À Table et sa configuration Node, préparer une base SQL dédiée, transférer l’archive et les variables privées, appliquer les migrations/seed, puis valider l’application en HTTPS. Ne pas annoncer le déploiement comme effectué avant ces vérifications.

## GitHub Actions — préparation du 12 décembre 2026

- L’utilisateur choisit le même principe que BUDG pour les mises à jour. Workflow préparé localement sur `master`, vérifications sans secrets sur les PR, publication conditionnée à `ATABLE_DEPLOY_ENABLED=true`.
- Environnement confirmé : `source /home/ghmhtrcg/nodevenv/atable/24/bin/activate`, application `/home/ghmhtrcg/atable`.
- Clé CI indépendante créée dans `.data/ssh/atable-github-actions` (ignorée par Git), avec ligne de commande forcée préparée. Clé d’hôte vérifiée copiée vers le dossier privé À Table. Aucun contenu privé affiché.
- Récepteur Python : archive validée avant extraction, dossiers de versions, migrations/seed sans reset, contrôle de révision via `/api/health`, retour au code précédent en cas d’échec et redémarrage limité aux workers À Table.
- 18 tests Python de réception, isolation et retour arrière réussis. 40 tests métier/API SQLite, types, lint, build, formatage et les deux parcours navigateur passent. Le récepteur accepte l’archive réelle ; absence des clés et secrets dans celle-ci vérifiée. Le YAML et les révisions épinglées des actions sont vérifiés. Parcours API MySQL ajouté sur service CI jetable, encore à exécuter sur GitHub.
- Depuis sa réponse, la paire d’administration Mac est présente sur disque ; la connexion SSH non interactive reste refusée. Chargement local et ajout de la clé publique N0C à terminer/vérifier. Installation distante, base dédiée, secrets GitHub, publication et activation encore à effectuer. Aucun accès, fichier, workflow ou secret BUDG modifié.

## Reprise suivante

1. Vérifier le dernier résultat GitHub Actions et `/api/health` avant toute mise à jour ; les push sur `master` sont autorisés pour cette mise en ligne et ses corrections.
2. Préserver les dossiers et accès BUDG, les variables privées et les données de production. Vérifier les clés CI après toute modification N0C des clés SSH.
3. Valider une restauration dans une base isolée, la rétention des sauvegardes et Safari/iPhone réel.
4. Reprendre ensuite les tâches phase 3, avec tests métier sur les nouveaux comportements.

## Installation initiale — suite du 12 décembre 2026

- Nouvelle clé SSH À Table ajoutée par l’utilisateur, connexion non interactive validée.
- Dossier réel `/home/ghmhtrcg/atable`, Node 24.24.0 et chemins Node/npm confirmés ; Python 3.6.8 compatible. Démonstration Node encore active sur `app.js`.
- Bootstrap `server.cjs`, programme de réception et variables privés installés ; configuration de démonstration sauvegardée dans `atable-private/initial-demo`.
- Base et utilisateur confirmés par l’utilisateur : `ghmhtrcg_atable`. Mot de passe préparé dans un fichier local ignoré, aucun secret envoyé dans le chat.
- L’entrée de la clé CI BUDG était absente du fichier SSH courant. Son accès public limité à son programme existant a été rétabli, puis la clé CI À Table a été ajoutée. Toutes les lignes SSH présentes ont été conservées ; les deux clés authentifient et refusent une commande arbitraire, sans aucun déploiement BUDG. Code, données et workflow BUDG inchangés.
- Après un futur ajout de clé dans N0C, vérifier les entrées à commande forcée : l’interface peut reconstruire le fichier des clés.

## Mise en ligne réalisée — 12 décembre 2026

- Application active sur https://atable.prjski.com, entrée stable `server.cjs`, Node 24.24.0, MariaDB 10.11.20 dédiée. Migration `001` et 80 recettes chargées ; aucun compte de test ou achat fictif créé en production.
- Premier compte créé par l’utilisateur ; connexion confirmée. Clé initiale retirée du serveur et export SQL privé réalisé avant activation de CI.
- HTTPS, redirection HTTP 301, routes React, ressources JavaScript, accès API privé et refus d’exposition de `.env`/`server.cjs` vérifiés. Captures Chromium ordinateur/mobile inspectées, sans erreur JavaScript ni débordement horizontal.
- Code et workflow poussés avec autorisation explicite. Deux secrets GitHub enregistrés chiffrés et `ATABLE_DEPLOY_ENABLED=true`. Le prochain push sur `master` vérifie puis publie ; les autres branches ne publient pas.
- GitHub Actions valide les 40 tests SQLite, 19 tests API MySQL 8.4, 18 tests Python et deux parcours Chromium. La clé RSA publique du service MySQL est copiée de son propre conteneur puis épinglée pour l’authentification SHA-2.
- Code, données et workflow BUDG préservés ; entrée SSH CI rétablie avec restrictions et authentification vérifiée sans déclencher de déploiement BUDG.
- Limites restantes : Safari/iPhone réel, restauration isolée et politique de sauvegarde/rétention. L’export SQL initial seul ne constitue pas encore une routine de sauvegarde.
