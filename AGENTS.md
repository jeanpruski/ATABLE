# À Table — contexte de travail

Application privée pour deux adultes à Pantin, désormais en ligne sur **https://atable.prjski.com**, PlanetHoster The World / N0C. Node 24.24.0 ; application `/home/ghmhtrcg/atable`, variables et contrôles privés dans `/home/ghmhtrcg/atable-private`, hors racine publique. Activation Node : `source /home/ghmhtrcg/nodevenv/atable/24/bin/activate`. Base et utilisateur dédiés `ghmhtrcg_atable`, MariaDB 10.11.20. Le premier compte a été créé par l’utilisateur et sa connexion confirmée ; `SETUP_TOKEN` a été retiré du serveur. Aucun compte de test ni fausse dépense créé en production.

GitHub Actions est publié sur `master`, avec les deux secrets `ATABLE_SSH_PRIVATE_KEY` et `ATABLE_SSH_KNOWN_HOSTS` et la variable `ATABLE_DEPLOY_ENABLED=true`. Tests, build, MySQL jetable et parcours Chromium précèdent chaque publication. L’utilisateur a explicitement autorisé le push pour cette mise en ligne et ses corrections ; cette autorisation ne concerne aucun autre dépôt. Voir `docs/CI_DEPLOYMENT.md` et `scripts/deploy/deploy.py`. Les mises à jour changent `current`, jamais le bootstrap stable ni le programme de réception privés. La clé personnelle `~/.ssh/atable_planethoster` sert à l’administration ; la clé CI distincte et les copies locales de secrets restent dans `.data` ignoré par Git.

BUDG partage le compte d’hébergement : lire ses documents seulement pour les paramètres nécessaires, sans modifier son code, ses dossiers, ses données ou son workflow. Son entrée SSH CI manquait après l’ajout via N0C ; elle a été rétablie avec sa clé publique existante et sa commande forcée, en conservant toutes les autres entrées. Les deux clés CI s’authentifient et refusent les commandes arbitraires. Après tout futur ajout de clé via N0C, vérifier les entrées CI et leurs restrictions, car l’interface peut reconstruire `authorized_keys`. Ne jamais modifier les autres sites/domaines ni remplacer la zone DNS principale.

HTTP redirige vers HTTPS pour À Table uniquement. Export SQL initial privé dans `atable-private/backups` ; restauration dans une base isolée et Safari/iPhone réel encore à valider. Ne jamais lancer des tests contre la base réelle ni lire les données personnelles pour vérifier un déploiement.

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
