# Base de données

## Deux environnements

- Local : SQLite natif Node >=22.13, fichier ignoré `.data/atable.sqlite`, FK activées, mode WAL.
- Production : MySQL/MariaDB, pilote mysql2, pool de quatre connexions, UTF-8 `utf8mb4`. Pas de migration automatique au démarrage HTTP.

Les mêmes requêtes métier utilisent des paramètres `?`. IDs UUID/identifiants de catalogue explicites, dates ISO en chaînes. Quantités stockées en unité de base, précision applicative de trois décimales. Euros en centimes entiers, jamais en flottants monétaires. Les deux variantes du schéma sont générées depuis `scripts/schema-gen.mjs` et versionnées. Le fichier MySQL doit encore être exécuté et validé sur le serveur N0C avant production.

## Tables

| Ensemble            | Tables et rôle                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foyer               | `households`, `users`, `household_members` : deux personnes maximum dans l’API ; e-mail unique, un foyer par compte                                |
| Authentification    | `sessions` : jeton haché, utilisateur, expiration                                                                                                  |
| Ingrédients         | `ingredients`, `ingredient_units` : unité de base, rayon, durée indicative ; facteurs g/kg et ml/l                                                 |
| Produits et prix    | `stores`, `products`, `product_prices` : conditionnement, enseigne/source, relevés ; `household_product_prices` : prix manuel du foyer prioritaire |
| Recettes            | `recipes`, `recipe_ingredients`, `recipe_steps`, `recipe_favorites` ; propriété nullable pour le catalogue commun                                  |
| Préférences futures | `recipe_ratings`, `user_preferences` : tables préparées, interface et scoring individuel en phase 3                                                |
| Menus               | `meal_plans`, `meal_plan_items` : un menu actif par foyer, un repas par date/type, verrou, état préparé                                            |
| Courses             | `shopping_lists`, `shopping_list_items`, `shopping_extras` : cases partagées, produits supplémentaires                                             |
| Stocks              | `inventory`, `inventory_movements` : quantité actuelle et journal des ajustements/achats/préparations                                              |
| Achats              | `purchases`, `purchase_items` : montants confirmés, quantités, clé d’idempotence unique                                                            |
| Versionnement       | `schema_migrations`, `seed_versions`                                                                                                               |

`meal_plans.options_json` conserve le nombre exact de repas, le premier créneau et la durée calculée pour les nouveaux lots. Les anciens menus restent lisibles sans migration.

`recipes.data_json` conserve les métadonnées éditoriales et une représentation complète du contrat ; la même écriture transactionnelle met à jour les ingrédients et étapes normalisés. Le catalogue applicatif lit cette représentation. Les champs relationnels servent aux contraintes et à l’évolution des requêtes. Le seed ne remplace jamais les recettes ou prix personnalisés.

## Contraintes et index

Clés primaires sur toutes les entités ; contraintes uniques pour les e-mails, l’appartenance, les prix datés, les cellules du menu et les quantités de stock par foyer/ingrédient. Les clés composées des prix, recettes, listes et stocks servent d’index de lecture. InnoDB indexe les clés étrangères. FK empêchent les références orphelines ; les ingrédients et étapes d’une recette personnelle sont supprimés en cascade. Une recette encore planifiée ne peut pas être supprimée.

## Migrations et seed

```sh
npm run db:migrate
npm run db:seed
# Ou les deux, en local :
npm run db:setup
```

Sur le serveur, avec l’archive compilée : `npm run db:migrate:prod`, puis `npm run db:seed:prod`. La première migration n’effectue que des créations rejouables, car le DDL MySQL peut provoquer des commits implicites. Les migrations suivantes doivent être ajoutées comme de nouveaux fichiers avec leur mécanisme de versionnement ; ne pas modifier silencieusement une migration déjà installée. Le runner actuel ne contient que `001`.

Le seed `catalog-v1` est transactionnel et idempotent : 80 recettes, ingrédients, unités et produits avec estimations. Il ne crée ni compte ni stock ni achat. Les tests utilisent une base isolée et ne nécessitent aucune donnée personnelle.

## Déplacements du calendrier

Une réorganisation modifie les dates/créneaux des lignes `meal_plan_items`, en conservant leurs IDs et toutes les données du repas. Une destination occupée entraîne un échange atomique ; une destination libre n’ajoute ni ne supprime de repas. Les options de la période sont actualisées à partir des positions effectives ; après réorganisation elles peuvent contenir des jours sans repas. L’ancienne quantité de repas reste exacte.

La clé unique de créneau est préservée via une position temporaire interne au cours de l’échange. Toute erreur annule la transaction complète. Les dates sentinelles ne sont pas un état métier valide et ne peuvent pas être soumises via l’API. Les bornes de la période sont mises à jour dans la même transaction. Aucun enregistrement de stock, d’achat ou de quantité d’ingrédient ne change.

## Transactions métier

Avant une mutation, verrouiller le foyer. Un achat crée l’en-tête, ses lignes, les mouvements et le stock dans une seule transaction. Même garantie pour la préparation : toute insuffisance annule l’ensemble, sans déduction partielle. La quantité en stock ne devient jamais négative. Les corrections manuelles génèrent aussi un mouvement. Aucun DELETE de foyer ou migration destructive n’est proposé par l’interface.

Voir [DEPLOYMENT.md](DEPLOYMENT.md) pour sauvegarder et restaurer. La base locale doit être sauvegardée avec un outil SQLite cohérent (`VACUUM INTO` / API backup), ou après arrêt complet du serveur ; ne pas copier seulement le fichier principal pendant une écriture WAL.
