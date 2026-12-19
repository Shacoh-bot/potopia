# @app/achievements : hauts-faits

Hauts-faits des membres, en trois PR toutes fermées aux joueurs (voir `docs/ROADMAP.md`,
étape 18). Ce module est le socle serveur de la PR 1 : catalogue, évaluation, déblocages. Une fois
les hauts-faits démarrés (interrupteur), tout est enregistré pour tous les membres ; rien n'est
montré hors admins, aucune monnaie n'est créditée.

## Interrupteur (`src/start.ts`)

Éteint par défaut : pas de ligne `tracking_start` dans `achievements.meta` (remise à zéro du 14/12,
migration `20261214120000_achievements_remise_a_zero`, qui vide aussi `unlocks`, `counters`,
`seen` et l'historique des cartes). Éteint, rien n'est écrit ni montré : `evaluate` /
`evaluateSafely` renvoient [] sans rien lire, `bumpCounter` 0, `recordSeen` false, `recomputeAll`
0 membre, `listUnseenUnlocks` [] et `markUnlocksSeen` 0 (aucun toast).

- `getTrackingStart()` : la date de départ, null si éteints. `isTrackingOn({ now? })` : posée et
  atteinte.
- `startAchievementTracking(opts?: { tx })` : allume, dans une transaction et dans cet ordre :
  `resetCardHistory` (`@app/tcg`, vide l'historique des cartes obtenues : une carte obtenue avant
  ne compte jamais) puis `tracking_start = now()` (`ON CONFLICT DO NOTHING`). Déjà allumés : rien
  n'est vidé, la date ne change pas (`started: false`). Appelé par le bouton « Démarrer les
  hauts-faits » de `/admin/hauts-faits` (server action `startAchievements`, admin, confirmation).
- Éteindre : pas de bouton ; supprimer la ligne `tracking_start` de `achievements.meta` à la main.

## Catalogue (`src/catalog.ts`)

169 hauts-faits (les 21 idées refusées sont exclues), validés par zod au chargement
(`src/catalog-schema.ts` : forme, identifiants uniques, seuils croissants). Le fichier est
**généré, ne pas l'éditer** : script `construire_catalogue_ts.py`, gardé hors dépôt avec le
catalogue des idées, puis `pnpm format`.

- Paliers : `{ id: "<haut-fait>-<seuil>", name, threshold, label, proposedCoins }`. Le seuil est
  extrait du texte (« 1 000 » → 1000 ; durées en minutes, distances en mètres). « Tous les sons
  actifs », « tous les thèmes » : seuil dynamique (`dynamic: true`, `threshold: 0`), décidé par la
  règle. `unlocks.tier` = rang du palier (0 pour un haut-fait simple).
- `tracking: "server"` : évalué ici (une règle dans `src/rules.ts`, le script lit ses clés) ;
  `"client"` : attend un événement du navigateur (PR 2) ; `"paused"` : gardé, non compté (ensemble
  `EN_PAUSE` du script), donnée absente.
- `reviewAtSetEnd` : seuils liés au contenu actuel du set, à recaler à la fin du set.
- `proposedCoins` : barème proposé (sert au rang de l'icône, `rankOf`), jamais crédité.
- Nom de marque : jetons `{marque}`, `{monnaie}`, `{monnaies}` remplacés par `BRAND`.

## Tables (schéma `achievements`)

- `unlocks` : un palier débloqué par ligne. Unique `(user_id, achievement_id, tier)` : rejouer
  l'évaluation ne change rien. `seen_at` : montré au membre. `reward_tx_id` : toujours null.
- `counters` : compteurs que nul module ne garde, écrits par `bumpCounter`, jamais décrémentés.
  Clés fermées : `COUNTER_KEYS` (`morpion:abandons`, `avatar-phrase`) et la famille
  `victory-sound:<id du son>` (écoutes d'un son de victoire, id `[a-z0-9-]{1,40}`).
- `seen` : choses vues une fois (`recordSeen`) : `wallet-empty` / `visit` (« Ma monnaie » ouverte
  à 0), puis la PR 2. `readSeen(userId, { since })` ne lit que les lignes datées de `since` ou
  après (source `seen` des règles).
- `meta` : `tracking_start`, date de départ posée à l'allumage (`now()`, jamais écrasée), absente
  tant que les hauts-faits sont éteints. Lue par `getTrackingStart()`.

## Rien de rétroactif

Compteurs à zéro à l'allumage : aucun historique n'est repris (l'historique des cartes est vidé).
Seules les actions faites à partir de `tracking_start` comptent ; chaque `statsFor` reçoit cette
date en `since` et ignore les lignes antérieures. Sans `tracking_start`, rien n'est évalué.
`bumpCounter` et `recordSeen` n'enregistrent rien avant `tracking_start` (ni sans elle) : un
compteur, non daté, ne contient donc que l'après-lancement. Les règles reçoivent `{ now, since }`.

Les cartes « obtenues un jour » vivent dans le module tcg (`tcg.card_history`, voir
`docs/ARCHITECTURE.md`) : un haut-fait de cartes reste acquis après un désenchantement.

## Évaluation

- Chaque module exporte `statsFor(userId, opts: { since, tx? })` et lit ses propres tables (tcg,
  douze, pose, trois, morpion, agents, goty, economy, inventory, ideas, core), lignes datées de
  `since` ou après seulement. `src/sources.ts` les appelle
  (une fois par source et par évaluation) ; `registerStatsProvider(source, fn | null)` en remplace
  un (tests). Une source en échec saute ses seuls hauts-faits.
- `evaluate(userId, trigger, opts?: { tx, now })` : `trigger` = module de l'action (`tcg`,
  `douze`, `pose`, `trois`, `morpion`, `agents`, `goty`, `economy`, `inventory`, `avatar`,
  `ideas`) ou `all`. N'évalue que les hauts-faits dont une source change avec ce déclencheur
  insère les paliers manquants et renvoie les nouveaux `UnlockView`.
  `evaluateSafely` : pareil, sans jamais lever (erreur journalisée).
- `recomputeAll()` : rejoue tout pour chaque membre (`listUsers`), idempotent, avec la même date
  de départ (une action antérieure ne débloque rien) ; éteints, ne fait rien.
- Paquets de test de l'admin : hors hauts-faits de boosters (comme hors garanties), mais leurs
  cartes comptent comme obtenues.

103 hauts-faits évalués côté serveur, 64 `client`, 2 `paused`. Activés le 13/12 « à partir du
lancement » (jusque-là en pause : état actuel ou donnée non datée) :

| Haut-fait          | Règle                                                                   | Déclencheur               |
| ------------------ | ----------------------------------------------------------------------- | ------------------------- |
| `coins-solde`      | `economy.earned` (somme des crédits depuis `since`) ≥ palier            | tous (`anyTrigger`)       |
| `coins-palindrome` | solde ≥ 100 palindrome atteint après une opération datée de `since`     | tous (`anyTrigger`)       |
| `avatar-phrase`    | compteur `avatar-phrase` ≥ 1 (phrase non vide écrite ou changée)        | `avatar`                  |
| `cal-anniv`        | `now` ≥ `since` + 1 an                                                  | tous (`anyTrigger`)       |
| `idee-carte`       | `tcg.cardsFromIdeas` > 0 (carte de ses idées créée depuis `since`, set) | `tcg` (admin : cartes)    |
| `sons-disque-raye` | plus grand compteur `victory-sound:<id>` ≥ 10                           | `tcg` (ouverture)         |
| `abs-coffre-vide`  | `seen` `wallet-empty:visit` depuis `since`                              | `economy` (`/wallet` à 0) |

Toujours en pause (donnée absente) : `goty-proposition` et `goty-seul` (GOTY n'a ni « gagnant de
catégorie » ni vote par jeu : chaque participant révèle son propre jeu, les propositions et votes
portent sur des noms de rubriques).

## API

- `achievementsVisible({ isAdmin })` : vrai pour un admin, ou pour tous si `ACHIEVEMENTS_OPEN=1`.
  `achievementsOpen()` : `ACHIEVEMENTS_OPEN=1` seul (ouverts à tous).
- `achievementAdminStats()` : page admin (ouverture, `tracking_start`, nombre de hauts-faits par
  état de suivi, déblocages et membres par haut-fait avec condition et noms des paliers pour la
  recherche ; comptes seulement).
- `getTrackingStart`, `isTrackingOn`, `startAchievementTracking` : interrupteur (voir plus haut).
- `listUnseenUnlocks(userId)`, `markUnlocksSeen(userId, unlockIds)` (seulement les siens),
  `recentUnlocks(userId, n = 5)`, `getProgress(userId)` → `AchievementProgressView[]` (paliers
  débloqués, valeur du compteur, part des membres).
- `ACHIEVEMENT_COINS_ENABLED = true` (`src/rewards.ts`, ouvert le 19/12) : chaque palier débloqué
  crédite son barème (`proposedCoins`, PotoCoins finaux depuis le rééquilibrage du 19/12) par le ledger, dans la même transaction que le déblocage
  (`evaluate`), raison `achievement`, clé `ach:v2:<membre>:<haut-fait>:<palier>` (`rewardKey` ; `ach:<membre>:…` = ancien barème) ;
  `unlocks.reward_tx_id` pointe la transaction. Rejouer ne verse rien de plus. Les déblocages
  d'avant l'ouverture sont rattrapés par la migration `20261219120000_achievements_pieces`
  (barème ×10 d'alors).
- Rééquilibrage du 19/12 (`sql/reequilibrage-2026-12-19.sql`, PAS une migration : lancé à la main une
  fois, après feu vert, juste après le déploiement ; lecture préalable `…-lecture.sql`, mêmes calculs) :
  paliers encore atteints au nouveau barème gardés, les autres supprimés ; une transaction par membre
  (raison `achievement_rebalance`, clé `ach-rebalance:<membre>:2026-12-19`) reprend reçu − cible,
  plafonnée au solde. Second passage refusé (clé `reequilibrage_2026_12_19` dans `achievements.meta`).
- Anti-boucle : les hauts-faits de monnaie (`coins-premier`, `coins-solde`, `coins-gagnes`) ne comptent
  jamais les pièces des hauts-faits, du rééquilibrage ni des dons d'admin (`@app/economy` `statsFor`).
- Toast en temps réel (`apps/web/components/AchievementToasterHost.tsx`) : après chaque écriture
  du site envoyée par `fetch` (routes /api, server actions), le host relit
  `GET /api/achievements/unseen` ; aussi à chaque navigation et au retour sur l'onglet.

Côté app : `apps/web/lib/achievements.ts` (`trackAchievements`, appelé après chaque action serveur
concernée, hors de sa transaction) et les server actions `apps/web/app/actions/achievements.ts`
(`getUnseenAchievements`, `markAchievementsSeen` ; pour l'admin `recomputeAchievementsForAll` et
`startAchievements`), qui vérifient le drapeau et les droits côté serveur.

## Affichage (`ui/`, React pur)

Montré seulement si `achievementsVisible` est vrai (décidé côté serveur par l'app ; admins tant
que les hauts-faits sont fermés).

- `AchievementIcon` : icône « vignette à l'encre » (scènes générées, `icon-scenes.generated.ts`).
- `AchievementToaster` : toast C « Le coffre », styles `ui/achievements.css` (classes `hf-*`, à
  importer par l'app). Calque `position: fixed`, au-dessus de tout, `pointer-events: none`
  partout ; `prefers-reduced-motion` : fondu simple. Toast de 460 px (borné à l'écran), icône 88 px
  dans un halo, nom en 22 px (qui sort du flou pour un caché), « Palier k / n · nom · RANG »,
  gerbe de pièces ; le montant ne s'affiche que si `coins > 0` (jamais tant que les récompenses
  sont fermées). `onShown(toasts)` signale les toasts entrés (pour les marquer vus).
- `ui/toast-queue.ts` (fonctions pures, heure passée en argument) : 4 toasts au plus, le plus
  récent au-dessus, « +N en attente » au-delà, le suivant entre dès qu'une place se libère ; 6 s
  chacun, entrées espacées de 0,35 s, son au plus une fois toutes les 1,2 s ; un déblocage déjà
  reçu dans la session n'est pas rejoué.
- `pushAchievementToasts(unlocks, { markSeen? })` (`ui/toast-bus.ts`) : pousse des déblocages au
  toaster monté (renvoyés par une action, ou démo avec `markSeen: false`) ; sans toaster, rien.
- `ui/sound.ts` : `/sounds/achievements/vh-steam-succes.mp3` (fichier de `apps/web/public`), au
  volume du site (`effectiveVolume` de `@app/ui`) ×0,5 (`ACHIEVEMENT_SOUND_GAIN`, ≈ -6 dB sous
  les sons de victoire) ; rien si le volume est à 0.
- `AchievementsView` (page « Mes hauts-faits », rendue côté serveur) et `ui/progress.ts` (mise en
  forme pure) : total, « Compté à partir du … » ou, éteints, « Hauts-faits pas encore démarrés :
  rien n'est compté pour l'instant. », 5 derniers déblocages, hauts-faits par catégorie avec barre
  de paliers (`AchievementRow`), « ??? » et indice pour un caché non débloqué, « À revoir à la fin
  du set », « Bientôt » (`client`), « En pause » (`paused`), part des membres, PotoCoins gagnés (0
  tant que fermés).
- `RecentUnlocks` (client) : chaque dernier déblocage est un bouton qui ouvre son détail
  (`RecentUnlockDetail` : nom, condition, palier k / n, nom et seuil du palier, date) dans le
  `Modal` de `@app/ui` (`<dialog>` : focus, Échap, clic dehors, bouton Fermer). Un caché débloqué
  y montre son vrai nom. Données : `recentUnlockModels(recent, progress)`.
- Recherche et filtre : `ui/filter.ts` (fonctions pures : `normalizeSearch` sans casse ni accents,
  `matchesQuery` où chaque mot doit être dans le nom, la condition, la catégorie ou un nom de
  palier, `filterAchievements`, `achievementCategories`, `resultCountLabel`),
  `AchievementFilterBar` (champ, menu « Catégorie » avec « Toutes », « n résultats »,
  `role="search"` / `role="status"`) et `AchievementBrowser` (client, état local, aucune requête,
  message si aucun résultat). Les lignes passées au client sont déjà mises en forme
  (`achievementRow`) : un caché non débloqué n'y a que « ??? », son indice et sa catégorie, son
  vrai nom ne quitte pas le serveur. La page admin réutilise la barre (`AchievementTable`).

Côté app : `apps/web/components/AchievementToasterHost.tsx` (monté par le layout `(platform)`,
lecture des déblocages non vus à chaque navigation), pages `/hauts-faits` et `/admin/hauts-faits`
(`achievementAdminStats` : interrupteur, état, nombre par état de suivi, déblocages par haut-fait
avec recherche ; recalcul pour tous une fois allumés ; toasts de démonstration).

## Tests

`pnpm --filter @app/achievements test` (base `TEST_DATABASE_URL`, vidée) : catalogue (169, 21
exclus, règle ⇔ `server`, seuils), une règle par type (simple, paliers, seuil dynamique, plusieurs
sources, compteur, dates), rien de rétroactif (une action antérieure à `tracking_start` ne
débloque rien, même au recalcul ; la même action après débloque), interrupteur
(`test/interrupteur.test.ts` : éteint, rien n'est écrit ni montré ; `startAchievementTracking`
vide l'historique des cartes, idempotent), cartes obtenues puis
désenchantées, idempotence (rejeu, évaluations simultanées, recalcul), source en échec, drapeau
fermé (rien de visible, 0 crédité, aucune transaction du ledger). `card_history` est testé dans
`games/tcg`. Affichage (`ui/*.test.ts(x)`) : file du toast (4 au plus, « +N en
attente », ordre, espacement, place libérée, son limité à un toutes les 1,2 s), calque
`pointer-events: none`, texte du toast (pas de montant à 0), volume du son, page (« ??? », états,
groupes, totaux, bandeau éteint, recherche, détail d'un dernier déblocage), filtre
(`ui/filter.test.ts` : accents, catégorie, cachés). Droits côté app : `apps/web/test/access.test.ts`.
