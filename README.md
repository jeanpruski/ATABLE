# À Table

Application privée pour un couple : composer des menus variés, acheter les bons conditionnements et suivre les stocks partagés. React + Express + moteur d’optimisation indépendant. Cible : **https://atable.prjski.com**, sur **PlanetHoster The World / N0C**.

## Essayer sur ce Mac

Node.js **22.13 minimum** (22.19 utilisé pour les tests ; archive vérifiée avec 24.24), npm 11 recommandé.

```sh
npm ci
npm run dev
```

Ouvrir **http://localhost:5173**. Le premier lancement crée une base SQLite persistante dans `.data/atable.sqlite`, applique le schéma et charge le catalogue. Créer son premier compte dans l’interface ; ajouter le deuxième dans **Notre foyer**, accessible avec l’icône des réglages. Aucun compte ou mot de passe par défaut.

Si npm 10 échoue sur `edgesOut`, utiliser npm 11 :

```sh
npm exec --yes --package=npm@11.6.4 -- npm ci
```

Le fichier `.env` est facultatif en développement : copier `.env.example` pour personnaliser la configuration. Les données restent sur ce Mac. Elles ne sont ni poussées sur GitHub ni synchronisées avec PlanetHoster.

## Ce qui fonctionne

- Deux comptes privés dans un foyer, sessions persistantes, consultation partagée avec actualisation toutes les 10 secondes et au retour sur la fenêtre.
- 80 recettes initiales : ingrédients précis, étapes, portions, ustensiles, saisonnalité, conservation ; favoris, recherche, création, duplication, modification et suppression des recettes personnelles.
- Génération de 1 à 28 repas exactement, à partir d’une date proposée et modifiable. Raccourcis aujourd’hui/demain/lundi prochain, choix des déjeuners/dîners et du premier créneau, aperçu des dates et du dernier repas. Personnes, budget cible, temps maximum, minimums végétariens/plaisir, exclusions et ingrédients prioritaires. Sept modes de scoring.
- Optimisation du panier : conversions, déduction des stocks, paquets entiers, restes achetés, diversité, favoris. Faisceau de recherche puis amélioration locale, sans garantie d’optimum.
- Calendrier hebdomadaire par défaut : lundi à dimanche, déjeuners et dîners, navigation entre les semaines du menu et repère du jour. Vue liste disponible ; présentation par jour sur mobile.
- Repas verrouillés, remplacement manuel, échange de créneaux, repas libre/restes et restaurant/livraison.
- Glisser-déposer des repas dans le calendrier à la souris ou par appui long tactile : échange sur un créneau occupé, déplacement sur un créneau libre. Choix de date accessible au clavier, confirmation des verrous, repas préparés fixes. Les stocks et les quantités de courses restent identiques.
- Courses par rayon, cases partagées, produits supplémentaires, prix modifiables, copie texte, impression avec enregistrement PDF dans le navigateur, validation des achats cochés.
- Stocks avec emplacement, quantité, date facultative, produit ouvert. Ajout après achat ; déduction uniquement après confirmation de préparation. Transactions et protection contre les doubles validations.
- Interface responsive française, navigation inférieure sur mobile. Aucun abonnement ni API IA nécessaire.

Les prix initiaux sont **des estimations**, datées du 12 décembre 2026, jamais des relevés d’enseignes. Les montants monétaires sont stockés en centimes. Le montant « consommé » valorise les ingrédients au prix courant et ne représente pas une dépense mesurée. Seuls les achats validés alimentent les dépenses enregistrées. Aucune économie n’est inventée.

## Production et vérifications

```sh
npm run check
npm run test:e2e
npm run release
```

Les tests API utilisent une base SQLite en mémoire ; les tests navigateur une base temporaire indépendante. Playwright nécessite son navigateur Chromium (`npx playwright install chromium`). Ne pas lancer ces tests contre une base réelle. Le build produit l’interface Vite, `backend/dist/server.cjs` et la CLI de migration/seed `backend/dist/database.cjs`. `server.cjs` est le point d’entrée N0C.

L’application est en ligne sur **https://atable.prjski.com**, avec Node 24.24.0 et une base MariaDB 10.11.20 dédiée. Le premier compte a été créé par l’utilisateur ; sa connexion est confirmée et la clé de première configuration a été retirée. HTTP redirige vers HTTPS. Les variables privées et les sauvegardes restent hors de Git et de la racine publique.

Le [déploiement GitHub Actions](docs/CI_DEPLOYMENT.md) est publié et activé : un push sur `master` lance les contrôles, puis publie la livraison avec une clé réservée à À Table. Les tests SQLite, MySQL 8.4 jetable, les 18 tests du déploiement et les parcours Chromium ordinateur/mobile passent. Le récepteur vérifie la version servie et peut remettre le code précédent ; il ne restaure jamais automatiquement la base. Les accès BUDG restent distincts et son entrée SSH CI a été rétablie/testée sans modifier son code, ses données ou son workflow.

Le guide [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) documente la configuration, les sauvegardes et le retour arrière. Un export SQL initial privé est réalisé ; la restauration isolée et Safari/iPhone réel restent à valider.

## Limites du MVP

La PWA et la synchronisation hors connexion, les notes individuelles, l’historique des menus, les statistiques détaillées, les lots/restes cuisinés et le comparateur multi-enseignes sont prévus dans les phases suivantes. Les repas libres ne consomment pas de stock. Le stock est regroupé en une seule entrée par ingrédient : pas de lots multiples. La saisonnalité est consultable mais n’est pas encore un facteur de scoring. Les exclusions alimentaires sont exprimées par ingrédient, sans inférence automatique des allergènes. Le mode « Équilibré » décrit la pondération du moteur, sans analyse nutritionnelle. Le reset de mot de passe n’est pas encore disponible.

## Repères

- [ROADMAP.md](ROADMAP.md) — état, validation et reprise.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — composants et parcours.
- [docs/DATABASE.md](docs/DATABASE.md) — modèle, migrations, intégrité.
- [docs/OPTIMIZER.md](docs/OPTIMIZER.md) — calculs, scoring et limites.
- [docs/DECISIONS.md](docs/DECISIONS.md) — choix techniques.
- [docs/CI_DEPLOYMENT.md](docs/CI_DEPLOYMENT.md) — installation et activation de GitHub Actions.
- [AGENTS.md](AGENTS.md) — instructions pour les prochaines sessions.

Photo d’illustration : [Anna Pelzer / Unsplash](https://unsplash.com/photos/bowl-of-vegetable-salads-IGfIGP5ONV0), fichier livré localement pour ne pas dépendre d’un service d’images au chargement. Les autres illustrations de recettes sont des pictogrammes décoratifs.
