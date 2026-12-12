# Optimisation du panier

## Nombre de repas et calendrier

L’interface demande un nombre exact de repas (`mealCount`, entre 1 et 28), une date de départ et les créneaux déjeuner/dîner. Lorsque les deux sont choisis, `startMeal` permet de commencer au déjeuner ou au dîner. La fonction partagée `createMealSchedule` fournit les créneaux utilisés à la fois par l’aperçu et par le moteur : un nombre impair ne crée pas de repas supplémentaire le dernier jour. Exemple : cinq repas à partir du lundi au déjeuner se terminent mercredi au déjeuner.

La date proposée est celle du prochain repas non préparé du menu actuel, sans remonter avant aujourd’hui (Europe/Paris), ou aujourd’hui si aucun repas ne convient. Elle reste librement modifiable ; des raccourcis proposent aujourd’hui, demain et le lundi strictement suivant. L’aperçu n’enregistre rien et n’altère aucun stock.

Le contrat conserve la compatibilité des appels historiques par `days`. Si `mealCount` est fourni, il est prioritaire ; le schéma normalise le nombre réel de jours et le premier créneau. Les minimums végétariens/plaisir sont validés sur le nombre exact demandé. Un maximum de 28 repas s’applique aussi aux appels historiques. Un lot peut donc couvrir jusqu’à 28 jours en mode dîner uniquement.

Le foyer conserve un seul menu actif : un nouveau lot le remplace, ce que le formulaire indique. Les verrous sont repris uniquement lorsqu’ils correspondent à l’un des créneaux de l’aperçu.

## Calculs

Pour chaque repas non préparé, le moteur ajuste les ingrédients au nombre de personnes et agrège par ingrédient normalisé. Les recettes restent exprimées dans leurs unités explicites ; kilogrammes → grammes et litres → millilitres sont les seules conversions dimensionnelles. Aucune conversion g/ml ni pièce/poids sans donnée spécifique.

Pour un ingrédient :

- besoin = somme des quantités × personnes / portions de la recette ;
- manque = max(0, besoin − stock utilisable) ;
- paquets = plafond(manque / quantité du conditionnement) ;
- achat = paquets × prix du paquet en centimes ;
- reste final = stock + quantité achetée − besoin ;
- reste nouvellement acheté = max(0, quantité achetée − manque) ;
- valeur consommée = arrondi(besoin / quantité du paquet × prix du paquet).

Exemple : deux recettes utilisent 150 g puis 50 g de feta ; un paquet de 200 g suffit. Une recette seule de 150 g à 2 € le paquet coûte 2 € à acheter, 1,50 € de valeur consommée et laisse 50 g. Le stock n’est jamais modifié par ce calcul.

S’il existe plusieurs produits pour un ingrédient, le moteur choisit le conditionnement unique dont les paquets couvrent le manque au moindre montant. Il ne combine pas encore plusieurs formats d’un même produit. Un prix inconnu est signalé, exclu du total connu, et empêche le générateur de présenter le menu comme entièrement chiffré.

## Contraintes et recherche

Contraintes obligatoires : exclusions d’ingrédients, temps de préparation/cuisson, nombre de repas, minimum végétarien, minimum plaisir, verrous compatibles. Le budget est une cible : le moteur retourne son meilleur résultat et un avertissement si le panier dépasse l’objectif. Un échec de recherche ne prouve pas l’impossibilité mathématique.

Recherche par faisceau de largeur 18, puis une passe d’amélioration locale par remplacement d’un repas. Pas de répétition exacte d’une recette parmi les nouveaux repas. Un verrou explicite peut conserver une répétition voulue. La graine départage l’ordre des candidats de façon reproductible. Les repas préparés sont verrouillés pendant la régénération et exclus des achats restants.

Les scores se situent dans une plage comparable autour de [0,1] :

| Composante      | Équilibré | Mesure actuelle                                                                             |
| --------------- | --------- | ------------------------------------------------------------------------------------------- |
| Économie        | 35 %      | inverse du rapport panier/budget                                                            |
| Plaisir         | 25 %      | base neutre, favori, tag plaisir et affinité four dans le mode correspondant                |
| Diversité       | 15 %      | recettes uniques, diversité des ingrédients principaux, pénalité de dominante excessive     |
| Anti-gaspillage | 15 %      | reste acheté périssable estimé et couverture des ingrédients prioritaires / ouverts / datés |
| Simplicité      | 10 %      | préparation active et cuisson                                                               |

La pondération est configurable dans le contrat API. L’interface expose les sept modes ; l’édition des poids reste disponible uniquement via l’API. Les notes individuelles et l’historique n’interviennent pas encore. Le risque de gaspillage utilise une durée de conservation indicative par ingrédient, sans promettre une péremption réelle pour un lot acheté. Les stocks datés/ouverts orientent la recherche ; le moteur ne modélise pas encore la chronologie de conservation entre plusieurs jours.

## Réorganiser sans régénérer

Un glisser-déposer ou le formulaire Déplacer réorganise les recettes déjà choisies, sans relancer l’heuristique ni modifier les portions. Une destination occupée échange les repas ; une destination libre laisse l’ancien emplacement vide. Les quantités agrégées, les paquets et le montant du panier restent identiques, même si les noms des recettes concernées sont réordonnés chronologiquement dans le détail des courses. Les stocks ne bougent pas.

La période affichée suit les positions effectives et peut s’étendre après déplacement. Une régénération ultérieure reste une nouvelle génération de X créneaux à partir de la date choisie : elle ne promet pas de conserver les trous de l’ancien calendrier. Les verrous sont repris sur les créneaux correspondants, comme indiqué dans le formulaire. Le moteur ne modélise pas encore la chronologie de péremption des lots après un changement de date.

## Explications et limites

Le moteur cite les ingrédients périssables partagés, les stocks utilisés et les favoris présents. Après une modification manuelle, ces raisons sont identifiées comme celles de la génération initiale ; le montant du panier est recalculé immédiatement. Les prix saisis par le foyer prennent le pas sur les estimations de départ.

La saisonnalité, l’équilibre nutritionnel, le nombre précis de viandes/poissons, les avis individuels, le réemploi de restes cuisinés, les promotions et les frais de livraison ne sont pas encore des dimensions du moteur. Les quantités sont réparties uniformément entre portions. Aucun résultat n’est présenté comme un optimum global ou une économie réellement mesurée.

## Tests

Tests métier : normalisation, rejet de conversions impossibles, calcul des paquets, portions, stocks, montants consommés/achetés, prix inconnus, choix du format, catalogue, contraintes, verrous, diversité, budget dépassé et dates invalides. Tests API : le calcul n’altère pas les stocks ; achat et préparation sont atomiques et idempotents. Le parcours E2E vérifie leur enchaînement réel.
