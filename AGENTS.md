# À Table — contexte de travail

Application privée pour deux adultes à Pantin. Dépôt Git déjà configuré ; hébergement The World avec N0C, encore vierge pour ce projet. Node 22 et 24 disponibles selon l’utilisateur : choisir Node 24 en production. Cible confirmée par l’utilisateur : https://atable.prjski.com. Racine N0C déclarée : `/atable`. HTTPS et page de démonstration Node 24.24.0 vérifiés ; livraison applicative non encore activée. Contrôles de déploiement, bootstrap et variables privés installés dans `atable-private` et `atable/server.cjs`. Accès SSH existant documenté dans `../budg/docs/ci-deployment.md` ; ancienne clé personnelle protégée par une phrase introuvable. L’utilisateur a choisi une clé distincte `~/.ssh/atable_planethoster`, chargée sur le Mac et connexion SSH validée ; ne jamais remplacer les clés existantes. Commande d’activation confirmée : `source /home/ghmhtrcg/nodevenv/atable/24/bin/activate`, donc application attendue `/home/ghmhtrcg/atable`. GitHub Actions demandé par l’utilisateur, préparé localement avec clé CI distincte dans `.data/ssh` et guide `docs/CI_DEPLOYMENT.md` ; non publié/non activé. Contrôles serveur installés ; base et utilisateur dédiés confirmés `ghmhtrcg_atable`. Garder `ATABLE_DEPLOY_ENABLED` absent jusqu’à validation de l’application et de GitHub Actions. L’entrée SSH CI BUDG était absente après l’ajout via N0C : elle a été rétablie avec sa clé publique existante et sa commande forcée, sans toucher au code/données/workflow BUDG. Les deux clés CI s’authentifient et refusent les commandes arbitraires. Attention : les ajouts de clés via N0C peuvent réécrire `authorized_keys` ; toujours vérifier ensuite les entrées CI et leurs restrictions, sans supprimer les autres clés. Lire BUDG seulement pour les paramètres de connexion, sans modifier son code, ses dossiers, ses données ou son déploiement. Ne jamais modifier les autres sites/domaines ni remplacer la zone DNS principale.

## Principes

- Implémenter les fonctionnalités réelles, avec stockage persistant. Aucune statistique, prix relevé ou économie inventés.
- Prix initiaux = estimations françaises modifiables, datées et affichées comme telles.
- Optimiser le panier complet : unités normalisées, stocks déduits, paquets entiers, restes et diversité. Heuristique, aucune promesse d'optimum.
- Générer un nombre exact de repas à date choisie : `createMealSchedule` dans shared alimente à la fois l’aperçu et le moteur. `mealCount` est prioritaire, `days` reste compatible avec les anciens appels. Date suggérée modifiable, minimums validés sur le nombre réel.
- Réorganiser un repas ne modifie ni stocks ni quantités de courses. Déplacement/échange atomique via `/api/plan/move`, IDs et verrous conservés ; confirmation explicite des verrous, repas préparés fixes, rejet des positions/cibles périmées.
- Ne déduire le stock qu'après confirmation de préparation. Achat et consommation atomiques et idempotents.
- Montants en centimes entiers, quantités en unités de base (g, ml, pièce). Pas de conversion masse/volume implicite.
- Frontend React/Vite/TypeScript/Tailwind/Lucide/Query/Router ; API Express/Zod ; moteur dans packages/optimizer.
- MySQL/MariaDB via mysql2 pour la production ; SQLite natif Node pour le développement local sans serveur supplémentaire. Node >=22.13.
- Sessions opaques hachées côté base, cookies httpOnly, sameSite strict, secure en production ; validation des entrées, contrôle du foyer sur chaque ressource, SQL paramétré. Pas d'inscription publique.
- Pas de secrets, DB locale, données personnelles ou builds dans Git. Ne pas pousser sans demande explicite.
- Interface en français : crème, vert profond, tomate, jaune doux ; mobile prioritaire. Navigation basse sur mobile.
- Vérifier les procédures PlanetHoster avec la documentation officielle actuelle et l'offre effective avant déploiement. Aucun déploiement réalisé sans accès configuré.
- Tenir README, ROADMAP et docs/*.md à jour à chaque session. Documenter les limites et prochaines étapes honnêtement.

## Validation

`npm run check` : types, lint, tests métier/API, build. `npm run test:e2e` : parcours navigateur avec base isolée. Ne jamais exécuter les tests contre une base de production.
