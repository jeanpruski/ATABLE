# Architecture

## Organisation

- `frontend/` : React 19, Vite, TypeScript strict, Tailwind, Lucide, React Router, TanStack Query. CSS original ; aucun framework de dashboard. Rendu français et responsive.
- `backend/` : Express 5, Zod, mysql2, sessions SQL, erreurs centralisées. L’API et les fichiers Vite sont servis par le même processus en production.
- `packages/shared/` : types, contrats Zod, libellés, montants et unités.
- `packages/optimizer/` : fonctions pures de calcul du panier et recherche heuristique, sans dépendance au navigateur ou à la base.
- `database/migrations/` : schémas SQLite et MySQL/MariaDB équivalents, tables normalisées et contraintes.
- `scripts/` : initialisation DB, génération du schéma, build de livraison et serveur E2E isolé.

En développement, Vite sert le frontend sur 5173 et relaie `/api` vers 3001. En production, Express sert `frontend/dist` et renvoie `index.html` pour les routes React. `/api/*` retourne toujours du JSON, y compris les 404. Pas de règle `.htaccess` globale ni de modification du domaine principal nécessaire.

## Génération d’un lot daté

`packages/shared/src/planning.ts` construit les créneaux exacts d’un lot, propose une date de départ et calcule les raccourcis calendaires. L’aperçu du formulaire et le moteur utilisent cette même fonction. `generateSchema` normalise `mealCount`, `startMeal` et la durée réelle ; les anciennes requêtes par `days` restent acceptées. Les options normalisées sont enregistrées dans `meal_plans.options_json` sans migration de table. Les anciens menus se lisent avec un repli sur leur nombre de repas persistés.

## Calendrier des menus

`frontend/src/components/MenuCalendar.tsx` affiche le menu actif par semaines civiles du lundi au dimanche. Les colonnes représentent les jours ; les créneaux déjeuner et dîner sont affichés, y compris les emplacements libres utilisables pour un déplacement. Sur mobile, les jours du menu sont présentés verticalement. Le calendrier ne crée aucune copie de repas et réutilise la carte et les actions de la vue liste.

Les semaines sont calculées en UTC à midi pour éviter les décalages de fuseau et d’heure d’été ; le repère du jour utilise Europe/Paris. La navigation est bornée à la première et à la dernière semaine du menu, y compris au changement de mois ou d’année. La vue liste est conservée via `vue=liste` dans l’URL. Les modifications et les stocks utilisent les mêmes endpoints et transactions qu’auparavant.

## Réorganisation par glisser-déposer

Le calendrier charge `@dnd-kit/react` et ses capteurs DOM à la demande : la connexion, l’accueil et les courses ne chargent pas ce module. Une poignée démarre le geste après une distance minimale à la souris ou un appui long de 250 ms au tactile. Les autres zones de la carte permettent toujours de consulter la recette ou d’actionner ses boutons, sans démarrer de déplacement. Les annonces d’accessibilité sont en français ; le bouton Déplacer ouvre aussi un formulaire date/créneau utilisable au clavier et pour changer de semaine. Les jours hors menu peuvent être affichés sur mobile.

`POST /api/plan/move` reçoit le repas et sa position/recette d’origine, la destination et l’identifiant attendu du repas déjà présent. Le serveur vérifie ces instantanés sous le verrou du foyer ; une modification concurrente incompatible provoque un 409 et un rafraîchissement du calendrier. Une reprise réseau sur une destination déjà appliquée est sans effet.

Le serveur échange les positions si le créneau est occupé, sinon il déplace le repas. Les IDs, recettes, portions et verrous suivent les repas. Les repas préparés ne peuvent être ni source ni cible. Un verrou exige une confirmation explicite, sans retirer le verrou. L’interface ne déplace les cartes qu’après confirmation de la réponse serveur ; annuler un geste ou une confirmation n’enregistre rien.

Les changements de position et les bornes du menu sont enregistrés dans la même transaction, sans nouvelle table ni mouvement de stock. Pour respecter la clé unique `(plan_id,date,kind)`, une ligne est temporairement placée sur une date sentinelle interne pendant l’échange ; cette valeur n’est jamais validée ni visible en dehors de la transaction. L’endpoint historique `/api/plan/swap` reste compatible avec ses anciens appels.

## Données et synchronisation

TanStack Query récupère un état agrégé du foyer : catalogue, prix effectifs, stocks, menu, liste, membres et achats. Chaque mutation invalide cet état. La seconde personne voit les changements au plus tard au prochain rafraîchissement de 10 secondes ou au retour sur l’onglet. Les opérations du foyer sont sérialisées : verrou de ligne MySQL (`FOR UPDATE`), mutex et transaction `BEGIN IMMEDIATE` SQLite. Le snapshot de lecture est lui aussi transactionnel.

Les cases de courses sont partagées en SQL. Le panier est recalculé depuis le menu non préparé et les stocks utilisables à chaque lecture. Une date dépassée retire la quantité des calculs ; l’utilisateur doit corriger ou retirer l’ancien lot avant un achat du même ingrédient. Le MVP ne fusionne pas automatiquement des lots périmés et neufs.

## Parcours principaux

1. Premier lancement : CLI migrations + seed ; formulaire privé de premier compte. En production il exige `SETUP_TOKEN` et se ferme après la création du foyer.
2. Génération : validation → recettes accessibles et stocks → moteur indépendant → enregistrement transactionnel du menu. Aucun stock n’est consommé.
3. Achat : sélection cochée → calcul du panier courant → achat et lignes → mouvements positifs → mise à jour des stocks. La clé `requestId` protège les reprises réseau et doubles clics.
4. Préparation confirmée : contrôle de tous les stocks → mouvements négatifs → repas préparé et verrouillé. Transaction atomique ; deuxième confirmation sans effet.

## Sécurité

Mots de passe de 12 caractères minimum, scrypt avec sel aléatoire ; cookies de session opaques de 32 octets, httpOnly, sameSite strict, secure en production. Seul le SHA-256 du jeton est stocké. Expiration à 30 jours. Limitation des tentatives de connexion et bootstrap. Pas d’inscription publique après initialisation.

Chaque accès privé est limité au foyer de la session. Recettes globales en lecture seule ; duplication avant personnalisation. SQL paramétré. Validation Zod avec limites de longueur, de quantités et de collections. En-têtes Helmet, taille JSON limitée. Mutations protégées par origine autorisée et en-tête spécifique ; absence de CORS permissif. Aucun secret frontend.

Le proxy est désactivé par défaut (`TRUST_PROXY=0`). Il faut vérifier le chemin réseau N0C avant d’activer un unique proxy de confiance, afin de conserver des adresses IP fiables pour les limitations de connexion.

## Construction

Vite compile l’interface. esbuild regroupe le serveur et la CLI DB en CommonJS pour l’entrée N0C. Les dépendances serveur externes sont installées avec npm ; aucun binaire Prisma, processus Redis ou conteneur Docker. La photographie est distribuée localement. Pas de requête IA ou service cloud requis.
