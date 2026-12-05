# Effets plaçables des cartes TCG (revue du 05/12)

Demande : pouvoir bouger les effets qui partent d'un endroit (gerbe d'étincelles, vapeur, poussière dans
un rayon…), en mettre plusieurs, et tout poser au même endroit de la fiche admin.

## Où ça se règle

Fiche admin d'une carte, onglet **Points lumineux** (là où l'on pose déjà les points) : section
« Effets à placer », un bloc par effet plaçable coché sur la version montrée (normale ou Alt Art).

- Poser : bouton « Placer sur l'aperçu », puis clic sur l'aperçu de la carte = une source de plus.
- Déplacer : glisser le rond numéroté. Orienter : glisser la petite pastille au bout du trait.
- Dupliquer une source (copie décalée), la retirer, « Sources par défaut » pour revenir au rendu validé.
- 6 sources au plus par effet.
- Depuis la ligne de l'effet (Réglages des effets cochés), « Placer, déplacer, dupliquer » ouvre l'onglet.

Chaque version a ses réglages (`effect_tuning` / `effect_tuning_full`, voir ARCHITECTURE.md) ; une carte
sans réglage garde exactement son rendu (les réglages absents valent 100 %).

## Réglages d'une source

| Réglage                         | Champ (`EffectSource`)                                 | Bornes                                                        |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| Position                        | `x`, `y` (% de la fenêtre de l'illustration)           | 0-100                                                         |
| Direction                       | `angle` (degrés, 0 = vers la droite, 90 = vers le bas) | -180 à 180                                                    |
| Taille                          | `size`                                                 | 30-300 %                                                      |
| Longueur                        | `length`                                               | 30-300 %                                                      |
| Largeur (étincelles : Éventail) | `width`                                                | 30-300 %                                                      |
| Intensité                       | `intensity`                                            | 10-100 %, ou 10-200 % pour les effets qui savent briller plus |

## Revue de tous les effets

### Plaçables, faits dans cette PR

| Effet                   | Clé                          | Réglages                                                                                                       |
| ----------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Gerbe d'étincelles      | `etincelles`                 | position, direction, taille, longueur du jet, éventail, intensité (200 % : point chaud plus vif) — **nouveau** |
| Poussière dans un rayon | `poussiere`                  | position, direction, taille, longueur, largeur du rayon, intensité (200 % : rayon plus clair) ; 1 à 6 rayons   |
| Vapeur de cuisine       | `vapeur`                     | position, taille, hauteur (longueur), largeur, intensité                                                       |
| Nuage de pet            | `nuagepet`                   | position, direction, taille, intensité                                                                         |
| Fumée blanche / verte   | `fumeeblanche`, `fumeeverte` | position, taille, intensité                                                                                    |
| Cascade                 | `cascade`                    | position, taille, hauteur de chute (longueur), largeur, intensité                                              |
| Chenillard              | `chenillard`                 | position, direction, taille, longueur de la rangée, intensité                                                  |

### Plaçables, proposés pour une suite (rendu à reprendre source par source)

| Effet                  | Clé                 | Réglages proposés                                                                          |
| ---------------------- | ------------------- | ------------------------------------------------------------------------------------------ |
| Faisceaux de lumière   | `faisceaux`         | coin d'où ils tombent (position), direction, longueur, largeur, intensité, 1 à 3           |
| Gyrophare              | `gyrophare`         | position de la rampe, taille de la lueur, intensité, couleurs gauche/droite                |
| Phare                  | `phare`             | position du phare, longueur du faisceau, largeur, vitesse de rotation (Vitesse), intensité |
| Lampe torche           | `lampe`             | position, taille du rond, intensité                                                        |
| Lueur de feu           | `lueurfeu`          | position du feu (la lueur vient de là), taille, intensité                                  |
| Braises                | `braises`           | foyer (position), largeur du foyer, hauteur de montée, quantité                            |
| Feux d'artifice        | `feuxartifice`      | point d'éclatement de chaque gerbe, taille, intensité                                      |
| Bulles                 | `bulles`            | point de départ, largeur, quantité                                                         |
| Mouches                | `mouches`           | centre de la ronde, taille de la zone, quantité                                            |
| Lumière de fête (boum) | `boum`              | position des projecteurs, taille, intensité                                                |
| Halo                   | `halo`              | centre, taille, intensité                                                                  |
| Néon en panne / néon   | `neonpanne`, `neon` | position et longueur du tube, direction                                                    |

Les points lumineux existants (lueurs, éclats, traits) restent dans le même onglet, réglés comme avant.

### Non plaçables (couvrent toute l'image ou la redessinent)

Reflet holographique, éclair, éclat, orbite, prisme, flux, aurore, lenticulaire, glitch, or massif,
aquarelle, cosmos, vitrail, énergie, parallaxe, métal brossé, pluie de données, particules flottantes,
mirage, givre, brume, caustiques, rayons de lumière (dieu), pétales, feuilles, ombres possédées, vent,
vieux film (couleur / sépia), surveillance, pluie sur vitre, film noir, orage, VHS (et usée), étoiles
qui scintillent, brume au sol, sous l'eau, embruns, averse, étoiles filantes, confettis, neige, nuages
de nuit : l'effet n'a pas de point de départ ; leur force, vitesse (et quantité) suffisent.

## À savoir

Deux effets qui redessinent l'illustration (étincelles, poussière, vapeur…) se recouvrent : seul le
dernier coché se voit sur l'illustration. C'était déjà le cas avant cette PR.
