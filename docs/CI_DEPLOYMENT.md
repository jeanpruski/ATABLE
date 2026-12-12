# Déploiement GitHub Actions — À Table

Cible confirmée : **https://atable.prjski.com**. Application Node 24 : **`/home/ghmhtrcg/atable`**, environnement confirmé par l’utilisateur :

```sh
source /home/ghmhtrcg/nodevenv/atable/24/bin/activate
```

Le workflow est préparé localement dans [.github/workflows/deploy.yml](../.github/workflows/deploy.yml). **Il n’est pas encore publié ni activé.** La variable GitHub `ATABLE_DEPLOY_ENABLED` doit rester absente tant que l’installation serveur n’est pas terminée. Aucun fichier, secret, accès ou workflow de BUDG n’est modifié.

## 1. Accès d’installation depuis le Mac

La paire `~/.ssh/atable_planethoster` est désormais présente sur le Mac ; ne pas la recréer. La charger avec sa phrase choisie et saisie sur le Mac. Ajouter sa partie publique dans **N0C → Fichiers → Clés SSH → Ajouter**, sous le nom `atable-mac`, en conservant toutes les clés existantes. Les commandes sont dans [DEPLOYMENT.md](DEPLOYMENT.md#accès-ssh-dédié-à-à-table).

Cette identité sert à l’installation initiale et à l’administration. Elle utilise le compte d’hébergement commun : son nom dédié n’isole pas les fichiers des applications. Les opérations restent limitées à À Table.

## 2. Installation initiale sur N0C

Une fois l’accès personnel vérifié :

1. Vérifier les chemins de l’application et de Node/npm 24, la configuration Passenger, ainsi que la séparation de `atable-private` des racines publiques. Ne pas modifier les chemins, processus ou réglages BUDG.
2. Créer une base SQL et un utilisateur dédiés, avec `atable` dans leurs noms et sans `budg`. Associer cet utilisateur à cette seule base.
3. Installer les variables de [production.env.example](production.env.example) dans `/home/ghmhtrcg/atable-private/.env.production`, permissions `600`, dossier privé `700`. Les noms complets préfixés N0C sont conservés. Les secrets SQL et `SETUP_TOKEN` restent sur le serveur et hors de GitHub.
4. Installer `scripts/deploy/deploy.py` dans `/home/ghmhtrcg/atable-private/deploy/deploy.py`. Le programme attend Node `/opt/alt/alt-nodejs24/root/usr/bin/node` et npm `/opt/alt/alt-nodejs24/root/usr/lib/node_modules/npm/bin/npm-cli.js` : vérifier ces fichiers sur le compte avant activation.
5. Générer l’entrée stable avec `python3 -B deploy.py --bootstrap`. Installer ce contenu dans `/home/ghmhtrcg/atable/server.cjs` après avoir conservé l’éventuel fichier de démonstration ; ne jamais écraser une application déjà utilisée sans vérifier son contenu.
6. Régler **uniquement l’application À Table** sur le fichier de démarrage `server.cjs`, Node 24 et le mode Production. L’entrée stable charge les secrets privés et la version désignée par `current`, puis se place dans son répertoire. Elle reste hors des versions remplacées par CI.
7. Installer la clé publique CI avec la commande forcée décrite ci-dessous. Tester qu’un shell et une commande arbitraire sont refusés avant d’activer les mises à jour.

Une première livraison ne possède pas encore de version précédente. Si elle échoue, le workflow signale l’échec et nécessite de corriger l’installation ; il ne prétend pas avoir restauré une version fonctionnelle. Le sous-domaine peut être indisponible pendant cette installation initiale.

## 3. Clé distincte pour GitHub Actions

Une paire CI a été créée localement le 12 décembre 2026 dans `.data/ssh/atable-github-actions`, avec permissions privées ; elle est ignorée par Git. Sa partie privée n’est jamais affichée dans le chat. Son entrée limitée est désormais installée sur le serveur et son refus d’une commande arbitraire est vérifié ; elle reste à enregistrer dans GitHub.

Cette clé n’a pas de phrase afin de permettre l’exécution automatique. Son accès serveur sera limité à `deploy <révision Git> <SHA-256>`, avec les restrictions OpenSSH `restrict` : pas de shell interactif, de terminal, de transfert de ports ni d’agent. La ligne complète est préparée dans `.data/ssh/atable-github-actions.authorized_key`, à ajouter à `~/.ssh/authorized_keys` du serveur **sans remplacer les autres lignes**. Ne pas ajouter la clé CI comme une clé d’administration libre dans l’interface N0C. Une sauvegarde de la configuration SSH précède cet ajout. Lors de cette installation, la clé CI BUDG manquait dans le fichier courant : son entrée publique avec commande forcée a été rétablie depuis la configuration existante, sans changer le programme BUDG. L’authentification des deux clés CI et leur refus de `pwd` ont été vérifiés sans déclencher de déploiement. Chaque octet des entrées SSH initialement présentes a été conservé. Après tout futur ajout de clé via N0C, vérifier la présence et les restrictions des entrées CI : l’interface peut reconstruire ce fichier et perdre des lignes ajoutées manuellement.

La clé d’hôte du même serveur, déjà vérifiée pour BUDG, a été copiée en lecture seule vers `.data/ssh/ssh-known-hosts`. Aucune désactivation de `StrictHostKeyChecking` ni collecte automatique non vérifiée n’est utilisée.

## 4. Secrets du dépôt ATABLE

Dans [les réglages Actions du dépôt ATABLE](https://github.com/jeanpruski/ATABLE/settings/secrets/actions), créer ces deux **Repository secrets** :

| Nom                      | Valeur à copier depuis le Mac     |
| ------------------------ | --------------------------------- |
| `ATABLE_SSH_PRIVATE_KEY` | `.data/ssh/atable-github-actions` |
| `ATABLE_SSH_KNOWN_HOSTS` | `.data/ssh/ssh-known-hosts`       |

Pour copier chaque valeur sans l’afficher :

```sh
cd /Users/jeanpruski/Documents/PERSO/ATABLE
pbcopy < .data/ssh/atable-github-actions
```

Coller dans le secret `ATABLE_SSH_PRIVATE_KEY` et enregistrer. Puis :

```sh
pbcopy < .data/ssh/ssh-known-hosts
```

Coller dans `ATABLE_SSH_KNOWN_HOSTS` et enregistrer. Ne jamais coller une clé privée dans le chat, une issue ou le code. Les secrets BUDG restent dans leur propre dépôt et ne sont pas réutilisés. [Procédure officielle GitHub](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).

## 5. Vérifications et activation

Après publication explicitement demandée du code sur `master`, le workflow lance : formatage, TypeScript, ESLint, tests métier/API SQLite, build, tests Python de réception/rollback, parcours API sur un service MySQL 8.4 jetable et parcours Chromium ordinateur/mobile. Une pull request effectue ces vérifications sans étape de déploiement. La base réelle de l’hébergement n’est jamais utilisée pour les tests.

Le service CI utilise uniquement `atable_ci` sur `127.0.0.1:3306`, un utilisateur limité à cette base et un mot de passe de test sans lien avec la production. Le parcours MySQL refuse une base déjà remplie et n’exécute aucun reset. Le service jetable disparaît à la fin du job. Sa clé publique RSA est copiée directement depuis son conteneur puis épinglée pour l’authentification SHA-2 ; aucune récupération automatique de clé non vérifiée ni désactivation des protections du pilote n’est activée. Cette validation ne remplace pas celle de la version effective de MySQL/MariaDB sur N0C.

Quand les contrôles sont verts et que l’installation serveur et les deux secrets sont prêts, créer dans **Settings → Secrets and variables → Actions → Variables** :

| Nom                     | Valeur |
| ----------------------- | ------ |
| `ATABLE_DEPLOY_ENABLED` | `true` |

[Procédure officielle GitHub pour les variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables). Lancer ensuite **Actions → Verify and deploy À Table → Run workflow → master** pour la première publication. Les prochains push sur `master` publieront automatiquement après réussite des vérifications. Une autre branche ne publie pas. Retirer la variable ou lui donner une autre valeur désactive les prochaines publications, sans arrêter le site.

## Fonctionnement sur le serveur

L’archive contient la livraison explicite de `scripts/release.mjs`, sans secrets, bases locales, `.git` ni `node_modules`. Le serveur vérifie la commande, le SHA-256, la taille et chaque chemin avant extraction. Il refuse les liens, fichiers spéciaux, doublons, archives incomplètes et fichiers extérieurs à la livraison. Les sorties de npm et des migrations restent dans le journal privé `atable-private/deploy/last-deploy.log`, jamais dans Actions.

Chaque version est préparée dans un dossier séparé. `npm ci --omit=dev --ignore-scripts` installe ses dépendances. Les migrations rejouables et le seed initial sont exécutés avec les seuls identifiants privés À Table. Le seed ne crée aucun compte ni achat et ne réinitialise pas le foyer. Le fichier stable `server.cjs` sélectionne la version via un lien `current` remplacé atomiquement.

Le déploiement redémarre À Table via son `tmp/restart.txt` ; si LiteSpeed conserve un processus, seuls des workers appartenant à l’utilisateur, portant le titre exact À Table et travaillant dans ses dossiers sont sélectionnés. Aucune commande globale `killall`/`pkill` ni redémarrage des autres applications n’est utilisée.

`/api/health` doit confirmer une base migrée, `status: ok` et la révision Git attendue. Une ancienne version encore en mémoire ne valide pas le nouveau déploiement. Les publications sont sérialisées dans Actions et par un verrou serveur. La version active et la précédente sont conservées ; les fichiers inconnus ne sont pas nettoyés automatiquement.

En cas d’échec après activation, le code précédent est réactivé et contrôlé quand il existe. La base n’est jamais restaurée automatiquement : les migrations courantes doivent préserver les données et rester compatibles avec le code précédent. Toute migration destructive demande une procédure de sauvegarde et de mise à jour distincte. Les sauvegardes/restaurations SQL sont décrites dans [DEPLOYMENT.md](DEPLOYMENT.md#sauvegarde-et-restauration).

Une modification du programme Python ou de l’entrée stable nécessite une installation d’administration séparée. Le workflow ne peut pas remplacer ces fichiers de contrôle lui-même.

## État de cette préparation

- Workflow, réception sécurisée et clé CI préparés localement.
- Vérifications locales réussies : 40 tests métier/API SQLite, 18 tests de déploiement, deux parcours navigateur, formatage, types, lint, build, YAML et validation de l’archive réelle sans clé ni secret. Le workflow complet et son service MySQL restent à exécuter sur GitHub.
- Chemin de l’environnement Node confirmé par l’utilisateur.
- Connexion SSH d’administration validée avec la nouvelle clé À Table.
- Bootstrap, programme Python et variables privés installés ; démonstration encore active.
- Base et utilisateur dédiés confirmés : `ghmhtrcg_atable`. Le mot de passe n’a pas été envoyé dans le chat.
- Livraison applicative, validation SQL/HTTPS, secrets GitHub, publication du code et activation de CI encore à effectuer.
- Aucun déploiement applicatif ni push Git effectué. Code, données et workflow BUDG inchangés ; son entrée SSH CI manquante a été rétablie et testée sans lancer de publication.
