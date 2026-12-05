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

### Plaçables « par copie », faits ensuite (05/12)

Chaque source pose une copie des calques de l'effet, déplacée de la source par défaut (le rendu
d'origine) à la source, tournée de l'écart d'angle, étirée en longueur (le long de la direction) et
en largeur, à sa taille, son intensité en opacité (`PlacedCopies`, classe `.tcg-vfx-src`).
L'illustration assombrie (filtre fixe) et la lumière d'ensemble restent une seule fois. Les copies
d'une même carte sont en phase (même animation au même instant).

| Effet                  | Clé            | Source par défaut     | Réglages                                                    |
| ---------------------- | -------------- | --------------------- | ----------------------------------------------------------- |
| Faisceaux de lumière   | `faisceaux`    | coin haut droit, 118° | position, direction, taille, longueur, largeur, intensité   |
| Gyrophare              | `gyrophare`    | milieu, 0°            | position, direction, taille, longueur, largeur, intensité   |
| Phare                  | `phare`        | le feu, haut droit    | position, taille, intensité (vitesse : curseur Vitesse)     |
| Lampe torche           | `lampe`        | 50 % / 35 %           | position, taille du rond, intensité ; ronds fixes (\*)      |
| Lueur de feu           | `lueurfeu`     | bas, vers le haut     | position, direction, taille, longueur, largeur, intensité   |
| Braises                | `braises`      | bas, vers le haut     | position, direction, taille, longueur, largeur, intensité   |
| Feux d'artifice        | `feuxartifice` | 50 % / 30 %           | position, taille, intensité (lumière sur la scène : 1 fois) |
| Bulles                 | `bulles`       | bas, vers le haut     | position, direction, taille, longueur, largeur, intensité   |
| Mouches                | `mouches`      | 50 % / 42 %           | position, taille, intensité                                 |
| Lumière de fête (boum) | `boum`         | plafond, au milieu    | position, taille, largeur, intensité                        |
| Halo                   | `halo`         | centre                | position, direction, taille, longueur, largeur, intensité   |
| Néon                   | `neon`         | centre                | position, direction, taille, longueur, largeur, intensité   |

(\*) Lampe placée : un rond fixe par source dans une même pénombre (masque) ; sans réglage, le rond
suit le pointeur comme avant.

Pas fait : néon en panne (`neonpanne`), quantité (braises, bulles, mouches), couleurs du gyrophare,
décalage de phase entre copies.

Les points lumineux existants (lueurs, éclats, traits) restent dans le même onglet, réglés comme avant.

### Non plaçables (couvrent toute l'image ou la redessinent)

Reflet holographique, éclair, éclat, orbite, prisme, flux, aurore, lenticulaire, glitch, or massif,
aquarelle, cosmos, vitrail, énergie, parallaxe, métal brossé, pluie de données, particules flottantes,
mirage, givre, brume, caustiques, rayons de lumière (dieu), pétales, feuilles, ombres possédées, vent,
vieux film (couleur / sépia), surveillance, pluie sur vitre, film noir, orage, VHS (et usée), étoiles
qui scintillent, brume au sol, sous l'eau, embruns, averse, étoiles filantes, confettis, neige, nuages
de nuit : l'effet n'a pas de point de départ ; leur force, vitesse (et quantité) suffisent.

## À savoir

Deux effets placés cochés ensemble (étincelles et poussière…) se voient tous les deux : celui du
dessus ne redessine pas l'illustration quand un effet placé en dessous l'a déjà fait
(`artDrawnBelow`). Depuis le 05/12, c'est vrai de tous les effets qui redessinent l'illustration
(`effect-layering.ts`) : ceux qui la transforment (`ART_TRANSFORMEE` : VHS, vieux film, or, cosmos,
mirage, orage, neige…) passent dessous, ceux qui posent une scène (`SCENE_ART` : nuages de nuit,
faisceaux, brume au sol, étoiles filantes, confettis, sous l'eau, néon en panne et tous les effets
placés) dessus, sans leur copie de l'illustration, quel que soit l'ordre des coches
(`test/effets-superposition.test.tsx`). Limite : deux effets qui transforment l'illustration
(VHS + vieux film, or + cosmos…) ne se mélangent pas, celui coché en dernier cache l'autre.
