# TROIS — le Wordle français à 3 mots

_Jamais deux sans trois._

Chaque jour, **3 mots de 5 lettres** (toutes différentes), les mêmes pour tout le monde.
🟩 bonne lettre au bon endroit · 🟧 bonne lettre au mauvais endroit · ⬛ absente. 6 essais par mot,
les 3 mots se jouent dans l'ordre.

**Lettres répétées** : une lettre répétée dans l'essai est orange à chaque occurrence dès que la
réponse la contient (verte si elle est à sa place) ; les solutions n'ont jamais de lettre double,
donc deux fois la même lettre dans un essai ne peut jamais donner deux 🟩. Exemple : NONNE contre
NOIRS donne N vert, O vert, N orange, N orange, E noir.

Jeu intégré au portail : page `/trois`, routes `/api/trois/*`, tuile dans le registre des apps.

## Dans le portail

- **Joueurs** : les membres connectés avec Discord (nom et avatar du portail). Pas de compte propre
  au jeu : la partie suit le compte Discord sur tous les appareils.
- **Classement** : jour, semaine (depuis lundi) ou mois, avec tous les joueurs (couleurs uniquement)
  et un podium. Pour la semaine et le mois, un mot trouvé rapporte 6 points en 1 essai, puis un de
  moins par essai, jusqu'à 1 point en 6 essais.
- **Règles** : encart « Règles » (`ui/Rules.tsx`, valeurs tirées de `src/game.ts`) dans la colonne
  de gauche sur très grand écran, au-dessus du podium ; ailleurs, repliable au-dessus du jeu. Il dit
  que chaque lettre n'apparaît qu'une fois dans un mot à trouver (garanti par `test/rules.test.ts`
  sur `data/solutions.json`).
- **Mascotte** : sur très grand écran (au-delà de 1280 px), le podium du jour est aussi à gauche du
  jeu, avec la mascotte du portail en dessous (prop `belowPodium` de `TroisApp`, remplie par la
  page). Elle saute de joie quand un mot est trouvé et s'affaisse quand il est perdu (`onOutcome`
  de `Game`).
- **Historique du classement** : les flèches ‹ › sous Jour / Semaine / Mois remontent aux jours,
  semaines et mois passés, jusqu'au premier jour où quelqu'un a joué
  (`GET /api/trois/leaderboard?period=…&date=AAAA-MM-JJ` : le jour, ou la période qui contient ce
  jour ; une date future retombe sur aujourd'hui). Toujours les couleurs seulement, jamais les
  lettres ni les réponses. La période en cours se rafraîchit toute seule, l'historique est figé.
  Navigation fluide : le nom de la période (« Hier · #303 », « Semaine du 26 oct. ») s'affiche
  tout de suite, les périodes déjà vues restent en mémoire, la précédente est préchargée, et
  pendant un chargement l'ancien classement reste à l'écran (atténué). « ⏭ Revenir à
  aujourd'hui » (ou à cette semaine, à ce mois-ci) ramène d'un clic à la période en cours.

## Passage à minuit

Les mots changent à minuit, heure de Paris. Pour qu'une partie en cours ne soit pas perdue :

- **Alerte** : dès 23h45, un bandeau au-dessus de la grille affiche le temps qui reste (« Plus que
  12:34 pour jouer », ou, pour une journée commencée, « Nouveaux mots dans 12:34 · tu auras
  jusqu'à 00h30 pour finir celle-ci »).
- **Délai de grâce** (`GRACE_MINUTES` = 30, `src/game.ts`) : une journée commencée avant minuit (au
  moins un essai) et pas finie reste jouable jusqu'à 00h30. Après minuit, le bandeau compte jusqu'à
  00h30 et propose « Passer aux nouveaux mots » ; à 00h30, le jeu charge les nouveaux mots. Une
  journée finie pendant le délai compte pour la veille (classement, série, activité), et son écran
  de fin reste affiché avec un bouton « Jouer les nouveaux mots ».
- **Côté serveur** : chaque essai envoie la journée jouée (`date` dans `POST /api/trois/guess`). Le
  serveur accepte la sienne, ou celle d'hier seulement pendant le délai, si elle était commencée,
  pas finie, et si la nouvelle n'est pas commencée (commencer la nouvelle, c'est laisser tomber
  l'ancienne). Sinon 409 et le client recharge : un essai pensé pour hier n'est jamais compté pour
  aujourd'hui. `GET /api/trois/game` renvoie la journée d'hier tant qu'elle est dans son délai,
  sauf avec `?today=1` (« Passer aux nouveaux mots »). Chaque journée porte `endsAt`, le minuit qui
  la termine (heure d'été comprise).
- **Activité** : une journée terminée apparaît dans le fil du portail (« a fini TROIS #42 : 2/3 »),
  avec le score seulement, jamais les lettres.
- **Données** : schéma Postgres `trois` (`games`, `guesses`, `daily_words`), `user_id` référence
  `core.users` sans relation.

## Anti-triche

- Les mots du jour sont tirés au hasard (aléatoire cryptographique) **côté serveur** et stockés en
  base (`daily_words`) : impossible de les prédire, même avec le code source.
- Chaque essai est un `POST /api/trois/guess` : le serveur vérifie que le mot existe, le compare à la
  réponse et renvoie le feedback lettre par lettre. Le client ne calcule rien et n'a **aucune liste
  de mots** dans son bundle.
- La réponse d'un mot n'est renvoyée qu'une fois ce mot terminé. Le classement ne montre que les
  couleurs des autres, jamais les lettres.
- La date du jour est toujours celle du serveur (heure de Paris) : le client dit quelle journée il
  joue, mais seul le serveur décide si elle est encore jouable (délai de grâce compris). La
  contrainte unique `(game_id, attempt)` empêche d'enregistrer deux fois le même essai.
- **Mode test** : un mot déjà terminé peut être rejoué « pour de faux » (`POST /api/trois/practice`).
  Le serveur évalue l'essai mais n'écrit rien, et refuse un mot pas encore terminé.

## Sons, animations et mode secret

- Victoire : les cases sautent et des confettis tombent (désactivé si l'appareil demande moins
  d'animations). Pour un 3 sur 3, grosse pluie de confettis.
- Vrais sons : chaque case qui se retourne joue le bip de lettre de Motus (bien placée, mal
  placée, absente) ; un mot refusé joue le bip grave d'une lettre absente. Touches, boutons, mot
  trouvé, 3 sur 3 et mot perdu : sons courts et sobres de Pokémon TCG Pocket. Le son du mot perdu
  ne joue que si « To Be Continued » est coupé dans les paramètres : sinon il couvrirait
  Roundabout (`toBeContinued()` renvoie vrai quand l'effet se lance). Fichiers dans `apps/web/public/audio/trois/` (sources
  hors dépôt, `Trois assets/sons/sources.csv`), téléchargés et décodés dès l'arrivée sur la page,
  joués avec Web Audio (`ui/sound.ts`). Le mode secret joue de vrais sons « mèmes » (rugissement
  de Godzilla, corne MLG, prouts, boing, canard, sifflet à coulisse, trombone triste) ; seule sa
  petite boucle chiptune reste synthétisée. Bouton 🔊/🔇 mémorisé sur
  l'appareil. Le bouton volume du portail (header) s'applique par-dessus : il règle ou coupe les
  sons du jeu même quand le 🔊 du jeu est actif, et un jeu en 🔇 reste muet quel que soit le volume
  du portail.
- 🤫 Un mode secret se déclenche en tapant un mot caché. Purement visuel et sonore : rien n'est
  envoyé au serveur.
- **Dernière chance** (6e essai d'un mot, mode test compris) : des « ゴゴゴゴ » façon JoJo surgissent
  de chaque côté de la grille et ondulent (`ui/Menacing.tsx`, image `public/jojo/menacing.png` de
  l'app), la ligne en cours pulse en violet.
- **Mot raté** (mode test compris) : arrêt sur image « To Be Continued » (`toBeContinued()` de `@app/ui`,
  voir ARCHITECTURE).
- Aucun effet ne recouvre la fenêtre du jeu, marquée `data-fx-anchor` (`ui/App.tsx`) : Mao Mao
  (thème Apothicaire) se place à côté (`besideGame` de `apps/web/components`), la flèche « To Be
  Continued » reste en bas à gauche, sa pointe contre la colonne « Activité récente », sans
  déborder sur la fenêtre. Les clics les traversent.
- Les images de ces effets sont chargées dès l'ouverture du jeu (`preloadImages` de `@app/ui`).

## Mots

- `data/solutions.json` : 759 mots courants (noms, adjectifs, infinitifs) de 5 lettres sans lettre
  répétée, tirés de [Lexique 3.83](http://www.lexique.org) et triés à la main.
- **Aucune répétition pendant 253 jours** (759 ÷ 3) : chaque tirage est enregistré et on ne pioche
  que parmi les mots jamais sortis. Une fois la liste épuisée, on pioche dans la moitié sortie il y a
  le plus longtemps. Pour repousser l'échéance, ajouter des mots à `data/solutions.json`.
- `data/valid.json` : environ 5 000 mots acceptés comme essais (toutes formes fléchies). Les accents
  sont ignorés (`é` → `e`).

## Booster bonus

Finir la journée (événement d'activité `trois`/`day_completed`) donne au membre le booster bonus du
jour du jeu de cartes (`BONUS_BOOSTER_SOURCES`, `games/tcg/src/member-boosters.ts`, lu par
`hasEventSince` de `@app/core`). La migration `20261218100400_trois_remise_a_zero_du_jour` a
supprimé, une fois, les parties du jour du déploiement de la sortie des boosters (et leurs essais,
par cascade) pour que chacun puisse rejouer ce jour-là, et retiré les 3 mots déjà joués ce jour-là
(slot + `RETIRED_SLOT`, gardés en base) : le jeu en tire 3 nouveaux parmi les mots jamais sortis.
Autres jours et fil d'activité intacts.
Finir la partie du jour rapporte +100 PotoCoins (une fois par jour, `creditDailyGame` de `@app/economy`, montré sur l'écran de fin).

## Hauts-faits

`statsFor(userId, { since })` (`src/stats.ts`, parties du jour seulement) donne aux hauts-faits les mots
trouvés, les journées parfaites, la plus longue série, un mot trouvé au 1er ou au dernier essai, les
parties perdues (et par jour), un mot trouvé après un essai sans aucune lettre juste. La route `POST
/api/trois/guess` évalue les hauts-faits du joueur après chaque essai. Voir [packages/achievements](../../packages/achievements/README.md). Seules comptent les actions datées de `since` (départ des hauts-faits) ou après.
