# HO! HO! HOP! — event de Noël 2026

Petit jeu d'action à un bouton : le traîneau avance tout seul, de plus en plus vite ; **espace,
flèche du haut, clic ou tap** pour sauter au-dessus des cheminées, sapins et bonshommes de neige.
On perd au premier obstacle touché. Score = distance en mètres. Parties de ~30 à 90 s.

Jeu intégré au portail : page `/traineau`, routes `POST /api/traineau/start` et
`POST /api/traineau/finish`, tuile « HO! HO! HOP! » (image carrée `apps/web/public/apps/hohohop.webp`, catégorie EVENT de l'accueil)
affichée du 25/12/2026 00:00 au 03/01/2027 00:00, heure de Paris (`visibleFrom`/`visibleUntil`
dans le registre des apps). Après l'event, le jeu reste jouable par son adresse, sans récompense.

## Règles (`src/rules.ts`, partagées par le navigateur et le serveur)

- Vitesse `v(t) = 10 + 0,25·t` m/s, plafonnée à 30 m/s (atteinte à 80 s) : la distance ne dépend
  que du temps de jeu (`distanceAt`) ; 500 m en ~34,8 s, 1 600 m en 80 s.
- Tailles : `SIZE = 1,4` (`ui/engine.ts`) agrandit ensemble traîneau, obstacles, saut et tolérance
  (les durées ne changent pas). Saut : 9·SIZE m/s vers le haut, gravité 26·SIZE m/s² (~0,69 s en
  l'air, ~2,2 m de haut) ; un appui reçu 0,12 s avant l'atterrissage part dès le contact.
  Obstacles de 0,84 à 1,61 m de haut.
- Obstacles (`ui/engine.ts`) tirés d'une **graine fournie par le serveur** (mulberry32), espacés
  d'au moins `0,8·v + longueur du traîneau + 0,5` m (vitesse prise 30 m plus loin) : toujours franchissables (testé sur
  25 graines aléatoires avec un joueur parfait pendant 150 s, et sur 40 graines : chaque écart > durée
  d'un saut × vitesse + longueur du traîneau ; le saut passe le plus grand obstacle à toutes les
  vitesses). Vitesse plafonnée à 30 m/s ; 22 m visibles devant le traîneau (~0,73 s pour réagir à 30 m/s, 2,2 s au départ).
- Dessin (`ui/draw.ts`) : canvas 2D, images de l'illustrateur (voir « Images ») ou, à défaut,
  formes simples (nuit, étoiles, lune, collines, guirlande clignotante, neige). Canvas 8:3, `touch-action: manipulation` (pas de zoom au double
  tap).

## Images

Créations originales de l'illustrateur (13 PNG convertis en WebP), dans
`apps/web/public/event/noel-2026/` : `traineau-1`/`traineau-2` (course au sol, alternées selon la
distance), `traineau-saut` (en l'air), `obstacle-sapin`, `obstacle-cheminee`, `obstacle-bonhomme`,
`obstacle-cadeaux`, `fond-ciel` (fixe), `fond-montagnes`, `fond-village` et `sol-neige` (parallaxe,
raccord horizontal), `titre` (écran de départ) et `tuile-accueil` (grande scène 1200 × 675).
Nom affiché du jeu : « HO! HO! HOP! » : `titre` et `tuile-accueil` sont les versions « HO! HO! HOP! »
(`*-hohohop.png` de la livraison) ; la tuile carrée de l'accueil est
`apps/web/public/apps/hohohop.webp` (480 × 480 comme les autres apps). Outil :
`event-noel-images.py --hohohop`. Chargées par
`ui/sprites.ts` ; une image manquante est remplacée par les formes simples de `ui/draw.ts`. Le test
`apps/web/test/traineau-images.test.ts` exige les 13 fichiers.

Préparation (outil local `~/OpenBot/Shared/potopia/outils/event-noel-images.py`, hors dépôt) :
sprites recadrés au plus près du dessin ; le traîneau (pilote Garnet, la mascotte) vient de
`event-noel-garnet.py` : les 3 images 2× dans un cadre commun, réduites de moitié (745 × 318, WebP 90) ;
raccord des fonds mesuré (écart des colonnes de bord) ; `fond-montagnes` (raccord visible) est
doublé en miroir (4096 × 512, raccord exact), WebP qualité 85 avec alpha.

Collision calée sur l'image : la largeur d'un obstacle suit le rapport largeur/hauteur de son image
recadrée (`OBSTACLE_KINDS`), la boîte de collision est l'image affichée réduite de 0,28 m. Traîneau
affiché 3,08 × 1,31 m, boîte de 2,8 m de long.

Netteté : canvas à la résolution réelle (largeur affichée × devicePixelRatio, plafonné à 3,
recalculé à chaque image), lissage `high`. Traîneau et obstacles sont dessinés depuis une copie
réduite par moitiés successives à leur taille à l'écran (palier de 16 px), jamais agrandis au-delà
de l'image source : pas de crénelage ni de pixels visibles.

## Musique

Musique de Noël en boucle dès l'ouverture de la page (ou au premier clic, tap ou touche si le
navigateur bloque la lecture automatique), bouton « Couper la musique » dans le titre du jeu, choix
gardé dans le navigateur (`localStorage`, clé `traineau:musique`). `ui/Music.tsx`.

Le fichier est un enregistrement non libre : **jamais dans le dépôt**. Il vit dans le stockage objet
privé à la clé fixe `event/noel-2026/musique.mp3` (`apps/web/lib/traineau-music.ts`), lu par une URL
présignée stable (`presignGetStable`). Envoi : un admin ouvre `/traineau`, carte « Musique du jeu
(admin) », choisit le MP3 (10 Mo au plus) ; `POST /api/admin/traineau/music` (`requireAdmin`)
renvoie une URL PUT présignée, le navigateur y envoie le fichier. Un nouvel envoi remplace l'ancien
(cache navigateur : jusqu'à ~10 min). Sans fichier ou sans stockage configuré : jeu muet, sans
erreur.

## Anti-triche

1. `startRun` : le serveur crée la partie (`traineau.runs`), note l'heure de départ et tire la graine.
2. `finishRun` (distance entière en m) refuse : partie inconnue ou d'un autre membre (404), déjà finie
   (409, `updateMany … finishedAt: null` : une seule fin même en parallèle), plus vieille que 15 min
   (409), distance supérieure à `maxPlausibleDistance(temps écoulé)` = `distanceAt(t) × 1,02 + 5 m`
   (400 ; la partie reste ouverte).

## Récompenses (event du 25/12/2026 au 02/01/2027 inclus, heure de Paris, `src/event.ts`)

- 1 booster à la **1re partie finie**, 1 de plus au **1er score ≥ 500 m** (`REWARD_DISTANCE`,
  ~35 s de jeu) : boosters TCG d'origine `EVENT`, période `noel-2026`, rangs 0 et 1, donnés par
  `grantEventBooster` de `@app/tcg` dans la transaction de fin de partie, puis ouverts depuis
  l'inventaire comme les autres. **2 au plus par membre**, garanti en base : unicité
  `(user_id, kind, period, seq)` + contrainte `CHECK` (rang 0 ou 1 pour EVENT).
- Rejouable sans limite pour le score.

## Scores et activité

- Page du jeu : record du membre, boosters reçus (x/2), 10 meilleurs records des membres.
- Activité récente : « a fini HO! HO! HOP! : N m » (`traineau/record`, payload `{ distance }`)
  seulement pour un **nouveau record personnel ≥ 100 m**, pas à chaque partie. Pas de haut-fait.

## Base

Schéma `traineau`, table `runs` : id, user_id, seed, started_at, finished_at?, distance?. Index
`(user_id, distance)` et `(distance)`. Migration additive `20261225120000_traineau_event_noel`
(crée le schéma, ajoute la valeur `EVENT` à `tcg.TcgBoosterCreditKind` et la contrainte CHECK ;
aucune donnée existante modifiée).
