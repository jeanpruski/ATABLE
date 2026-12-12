# Déployer À Table sur PlanetHoster

Cible : **https://atable.prjski.com**. Offre confirmée : **The World / N0C**. Le sous-domaine a été créé par l’utilisateur. La racine N0C déclarée est `/atable` ; le chemin absolu sera relevé sur le serveur avant transfert. À Table est en ligne avec Node.js 24.24.0 et MariaDB 10.11.20. Son répertoire réel est `/home/ghmhtrcg/atable`, les variables privées restent dans `/home/ghmhtrcg/atable-private`. Le premier compte a été créé par l’utilisateur et la clé de première configuration a été retirée. GitHub Actions est publié et activé ; les étapes ci-dessous servent aussi de procédure de reprise.

Documentation officielle consultée le **12 décembre 2026** :

- [Gestion des applications Node.js](https://kb.n0c.com/knowledge-base/gestion-des-applications-node-js/)
- [Gestion des domaines et sous-domaines](https://kb.n0c.com/knowledge-base/gestion-des-domaines/)
- [Installation Strapi sur N0C, exemple officiel Node.js + base SQL](https://kb.n0c.com/knowledge-base/comment-installer-strapi-5/)
- [Bases de données MySQL](https://kb.n0c.com/knowledge-base/comment-gerer-les-bases-de-donnees-mysql/)
- [Accès SSH](https://kb.n0c.com/en/knowledge-base/how-to-create-an-ssh-key-and-connect-to-an-account/)
- [Certificats SSL/TLS](https://kb.n0c.com/article-categories/domaines/)

Les chemins exacts, la version de Node et l’adresse du serveur SQL dépendent de votre Projet Web. Utiliser les valeurs du compte ; ne pas copier un `/home/USER` d’exemple.

## Étape 1 — vérifier les possibilités, sans modifier l’existant

Se connecter à N0C depuis l’espace client PlanetHoster. Dans **Langages → Node.js**, relever les versions proposées. L’application demande **Node 22.13 ou supérieur**. L’utilisateur confirme que 22 et 24 sont disponibles : choisir **Node.js 24**, branche LTS maintenue ([calendrier officiel](https://nodejs.org/en/about/previous-releases)). Relever aussi l’accès SSH/terminal et, dans **Bases de données**, le moteur/version SQL et la possibilité de créer une base dédiée. Si ces options sont absentes, vérifier avec le support avant de figer la production.

Les versions 22 et 24 sont confirmées ; la démonstration tourne actuellement en 24.24.0. Aucun mot de passe, contenu de clé privée ou secret de base ne doit être envoyé dans le chat. La base et l’utilisateur effectifs sont `ghmhtrcg_atable`, sur MariaDB 10.11.20.

## Étape 2 — vérifier le sous-domaine déjà créé

L’utilisateur a créé `atable.prjski.com`. Dans **Domaines → Gestion des domaines**, relever sa **racine du document** et vérifier qu’elle est dédiée à À Table, distincte de celle du site principal et des autres applications. Il est inutile de créer une seconde fois le sous-domaine. Ne pas partager ni modifier la racine d’un autre site.

Vérifier où les DNS de `prjski.com` sont réellement gérés. Si N0C ne gère pas la zone autoritative, ajouter uniquement l’enregistrement de `atable` auprès du gestionnaire DNS actuel, avec la cible indiquée par PlanetHoster. Ne pas changer les serveurs DNS du domaine principal, les MX, les entrées d’autres sites ou réinitialiser la zone. Vérifier la résolution de ce seul sous-domaine.

Activer/vérifier le certificat de `atable.prjski.com` depuis ses actions **SSL/TLS**. Attendre la validité du certificat avant la création du premier compte, car les cookies de production exigent HTTPS. Vérifier ensuite la redirection HTTP → HTTPS limitée à cette application via les options N0C disponibles.

## Accès SSH dédié à À Table

Les documents BUDG identifient le même hébergement : `ghmhtrcg@node176-eu.n0c.com`, port `5022`. La clé d’hôte déjà vérifiée est conservée dans `../budg/backups/planethoster-private/ssh-known-hosts`. Ces fichiers sont consultés en lecture seule ; ne jamais utiliser la commande de déploiement restreinte BUDG pour À Table.

La phrase de la clé personnelle BUDG étant introuvable, l’utilisateur a choisi d’ajouter une clé distincte pour À Table. La paire locale `~/.ssh/atable_planethoster` et son fichier `.pub` sont désormais présents sur le Mac. Le chargement de la clé et son ajout N0C sont terminés ; connexion SSH non interactive validée. La clé CI À Table a été ajoutée avec commande forcée, et l’entrée publique CI BUDG manquante a été rétablie. Les autres entrées SSH ont été conservées octet pour octet ; aucun fichier applicatif ou donnée BUDG n’a été modifié. La commande de création ci-dessous est conservée pour référence ; ne pas la relancer ni écraser cette paire existante.

Sur le Mac, dans Terminal :

```sh
ssh-keygen -t ed25519 -a 100 -C "atable-planethoster" -f ~/.ssh/atable_planethoster
```

Choisir une nouvelle phrase secrète, la confirmer et la conserver dans son gestionnaire de mots de passe. Charger cette clé pendant une heure et mémoriser sa phrase dans le Trousseau macOS ([documentation SSH macOS](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent)) :

```sh
/usr/bin/ssh-add --apple-use-keychain -t 1h ~/.ssh/atable_planethoster
pbcopy < ~/.ssh/atable_planethoster.pub
```

Dans N0C, **Fichiers → Clés SSH → Ajouter**, nommer la nouvelle entrée `atable-mac`, coller la clé publique copiée et cliquer **Ajouter** ([procédure officielle](https://kb.n0c.com/knowledge-base/comment-gerer-vos-acces-ssh/)). Conserver toutes les entrées existantes, notamment celles de BUDG. Seule la clé publique est envoyée au serveur ; la clé privée reste dans `~/.ssh`, hors du dépôt. Ne jamais demander la phrase dans le chat ni désactiver la vérification d’hôte.

Cette clé permet l’accès au même compte d’hébergement : son nom dédié ne constitue pas un cloisonnement des fichiers. Les opérations du déploiement restent limitées aux dossiers et à la base À Table. Après ajout, tester l’authentification avec cette identité explicitement sélectionnée, puis relever les chemins d’À Table sans exécuter de script BUDG.

## Étape 3 — créer une base dédiée

Dans **Bases de données → Bases de données SQL** (ou MariaDB selon le libellé de votre N0C), créer une base réservée à À Table, un utilisateur SQL dédié et l’associer à **cette seule base**. Le compte de déploiement doit pouvoir créer les tables, index et contraintes, puis lire/écrire les données. Ne pas utiliser les identifiants d’une autre application.

Noter localement le nom complet de la base et de l’utilisateur, parfois préfixés, ainsi que l’hôte et le port affichés. La documentation MySQL N0C indique `127.0.0.1` ; conserver la valeur effective si le panneau du compte en affiche une autre. Conserver le mot de passe dans le gestionnaire de mots de passe et les variables serveur.

## Étape 4 — préparer la livraison sur le Mac

```sh
npm ci
npm run check
npm run test:e2e
npm run release
```

La commande de livraison produit `releases/atable-<date>.tar.gz` avec une liste explicite de fichiers. Elle exclut `.env`, `.git`, les données SQLite et `node_modules`. Garder son SHA-256 et l’archive précédente pour le rollback. Le répertoire `releases` est ignoré par Git.

## Étape 5 — configurer l’application Node.js N0C

Dans **Langages → Node.js → Créer**, utiliser :

| Champ                    | Valeur                                                 |
| ------------------------ | ------------------------------------------------------ |
| Version                  | Node.js 24 (disponible sur ce compte)                  |
| Répertoire d’application | dossier dédié à À Table, hors racines des autres sites |
| Domaine / URL            | `atable.prjski.com`, à la racine `/`                   |
| Fichier de démarrage     | `server.cjs`                                           |
| Mode                     | Production                                             |

Un éventuel `app.js` de démonstration généré par N0C doit rester sans rôle : le fichier de démarrage est bien `server.cjs`. Téléverser l’archive par SFTP ou le gestionnaire de fichiers, puis l’extraire dans le dossier dédié de sorte que `package.json` et `server.cjs` soient directement à sa racine. Ne jamais rendre `.env` accessible via un dossier statique : Express ne sert que `frontend/dist`.

Commande d’activation confirmée par l’utilisateur pour cette application : `source /home/ghmhtrcg/nodevenv/atable/24/bin/activate`. Elle indique le répertoire d’application `/home/ghmhtrcg/atable`, à vérifier sur le serveur avant installation. Copier **la commande d’activation de l’environnement Node affichée par N0C** avant toute commande SSH. Elle dépend du compte et de la version choisie. Depuis le répertoire de l’application, installer les dépendances :

```sh
npm ci --omit=dev
```

Si npm rencontre l’erreur `edgesOut`, utiliser npm 11 comme indiqué dans le README. Les workspaces sont inclus dans l’archive et le serveur/seed sont précompilés ; aucun build frontend n’est nécessaire sur l’hébergement.

## Étape 6 — variables d’environnement

Le modèle sans secret [production.env.example](production.env.example) est prêt pour ce domaine. Remplacer toutes les valeurs `A_REMPLACER` localement ou dans N0C. Configurer dans l’interface de l’application N0C si elle propose les variables, sinon dans un `.env` privé à la racine de l’application avec permissions restrictives. Ne jamais placer ces valeurs dans GitHub ou le frontend.

```dotenv
NODE_ENV=production
APP_ORIGIN=https://atable.prjski.com
DB_DRIVER=mysql
DB_HOST=<hote_affiche_par_N0C>
DB_PORT=3306
DB_NAME=<nom_complet_de_la_base>
DB_USER=<utilisateur_dedie>
DB_PASSWORD=<mot_de_passe_fort>
SETUP_TOKEN=<cle_aleatoire_unique>
TRUST_PROXY=0
```

Générer la clé de configuration localement : `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`. Ne pas la partager dans le chat. `TRUST_PROXY=1` ne doit être activé qu’après vérification du proxy N0C comme unique proxy de confiance ; sinon conserver 0. Le port est fourni/intercepté par l’hébergement ; ne pas publier un port 3001 séparé ni ouvrir une règle globale.

Depuis le dossier de l’application, dans l’environnement Node activé et avec ces variables disponibles :

```sh
npm run db:migrate:prod
npm run db:seed:prod
```

Vérifier dans phpMyAdmin/SQL que les tables appartiennent à la nouvelle base, que le catalogue compte 80 recettes et qu’aucun utilisateur n’existe encore. Le schéma et les requêtes MySQL doivent être validés ici : les tests locaux couvrent SQLite, ils ne certifient pas le serveur SQL du compte.

Redémarrer **uniquement À Table** depuis N0C. Passenger prend en charge le processus : ne pas lancer de `nohup`, PM2 ou daemon parallèle.

## Étape 7 — valider la mise en ligne

1. `https://atable.prjski.com/api/health` doit répondre avec `status: "ok"` ; une livraison CI inclut aussi `release`, la révision Git attendue.
2. Créer le premier compte avec la clé `SETUP_TOKEN`. Créer le deuxième depuis les réglages du foyer ; tester une connexion depuis un autre appareil.
3. Retirer `SETUP_TOKEN` des variables après création, puis redémarrer l’application. La route de création initiale est de toute façon fermée quand un compte existe.
4. Générer un menu, consulter `/menus` directement et recharger cette URL pour vérifier le fallback React. Vérifier `/api/inexistant` : JSON 404, jamais le HTML de React.
5. Vérifier un stock, un achat de test explicitement identifié et la préparation d’un repas ; contrôler les mouvements et l’absence de double déduction. Ne pas valider de fausses dépenses sur la base de production : utiliser une base de recette dédiée pour les essais complets.
6. Vérifier sur iPhone : navigation, cases de courses, prix et seconde session. Vérifier que le cookie est Secure, HttpOnly et SameSite=Strict, sans erreur de console ni contenu mixte.
7. Vérifier le rate limit derrière le proxy avec les réglages confirmés de N0C. Vérifier le redémarrage, les journaux et la sauvegarde/restauration avant d’utiliser l’application au quotidien.

## Mises à jour

L’utilisateur a choisi le même principe que BUDG : déploiement automatique via GitHub Actions, avec une clé réservée à À Table. La préparation, les deux secrets du dépôt et l’activation après installation initiale sont décrits dans [CI_DEPLOYMENT.md](CI_DEPLOYMENT.md). Le workflow est désormais activé avec `ATABLE_DEPLOY_ENABLED=true` ; retirer cette variable désactive les prochaines publications. La procédure manuelle ci-dessous reste disponible pour la maintenance.

Faire les tests localement, créer une nouvelle archive, conserver l’ancienne. Arrêter seulement l’application À Table, sauvegarder sa base, remplacer les fichiers applicatifs depuis l’archive sans écraser ses secrets, activer l’environnement Node, installer les dépendances, appliquer les nouvelles migrations explicitement prévues par la version, puis redémarrer et vérifier `/api/health`, la connexion et les routes React. Le seed est rejouable et ne réinitialise pas les données du foyer.

Éviter une modification concurrente de la même base pendant une mise à jour. Pour des versions ultérieures avec migrations destructives, préparer une procédure dédiée avant exécution.

## Sauvegarde et restauration

Un export initial a été réalisé dans `/home/ghmhtrcg/atable-private/backups/before-ci-20261212T125028Z.sql`, permissions privées, après création du compte réel. La restauration dans une base isolée et la politique de rétention restent à valider ; ne pas confondre cet export initial avec une routine de sauvegarde déjà configurée.

Utiliser l’outil d’export SQL N0C/phpMyAdmin ou `mysqldump` dans l’environnement adapté. Stocker les exports **hors de toute racine web**, idéalement aussi hors du compte d’hébergement. Le mot de passe est demandé, pas passé dans la ligne de commande :

```sh
mysqldump --single-transaction --default-character-set=utf8mb4 -h <hote> -u <utilisateur> -p <base> > /chemin/prive/atable-AAAA-MM-JJ.sql
```

Protéger l’export (données privées et hachages de mots de passe). Pour MariaDB, le binaire peut s’appeler `mariadb-dump`. Prévoir un export avant chaque mise à jour et une fréquence adaptée à l’usage, via la sauvegarde N0C ou une tâche dédiée si disponible. Vérifier la politique de rétention réelle de l’offre ; ne pas la supposer.

Tester la restauration dans **une nouvelle base de recette dédiée** :

```sh
mysql -h <hote> -u <utilisateur_recette> -p <base_recette> < /chemin/prive/atable-AAAA-MM-JJ.sql
```

Vérifier les comptes, le catalogue, les stocks, les achats et les relations ; ne jamais tester une restauration sur une base d’une autre application. Pour une restauration réelle : arrêter À Table, restaurer sa base après validation du bon export et de la cible, puis redémarrer.

## Retour arrière

Arrêter À Table, remettre la précédente archive dans son dossier dédié en conservant `.env`, réinstaller les dépendances et redémarrer. Si le schéma est resté compatible, conserver la base actuelle. Si une migration incompatible a été appliquée, restaurer la sauvegarde prise avant la mise à jour ; cela perd les écritures postérieures à cette sauvegarde et doit être décidé explicitement. Ne jamais lancer un rollback SQL automatique destructif.
