# Plan de développement

## Morpion en ligne

- [x] Adapter le projet « DM Morpion » en module `games/morpion`, sans IA.
- [x] Reprendre les cinq thèmes, pions, décors et sons (Mario, Star Wars, Les Simpson, Game of Thrones, Ghibli).
- [x] Salon `/morpion`, invitations entre membres avec acceptation, notifications et parties persistantes.
- [x] Validation serveur des tours et résultats, protection contre les coups concurrents, score du duo et revanche.
- [x] Migration additive du domaine `morpion`, tests PostgreSQL des règles et des droits.
- [x] Revanche dans un autre univers aléatoire, perdant au premier tour, scores conservés, sons activés par défaut.
- [ ] Recette visuelle et sonore avec deux membres dans leurs navigateurs.

Voir [le module](../games/morpion/README.md).

Les choix d'architecture et leurs raisons sont dans [ARCHITECTURE.md](ARCHITECTURE.md). Ce fichier
liste les étapes de réalisation dans l'ordre. Pour chacune : ce qu'on fait, ce qui est livré, et
comment on vérifie qu'elle est terminée.

Pour chaque étape, les critères de fin incluent toujours que `pnpm lint`, `pnpm typecheck`,
`pnpm test` et `pnpm build` passent depuis la racine.

---

## Étape 1 : init du monorepo ✅

**Tâches**

- git, pnpm workspaces (`apps/*`, `games/*`, `packages/*`), Turborepo.
- `packages/config` : tsconfig (`base`, `library`, `nextjs`), ESLint (`base`, et `library` qui
  interdit les imports Next), `brand.ts`.
- Prettier, `.editorconfig`, `.gitattributes` (LF), `.gitignore`.
- `.env.example` documenté, `docker-compose.yml` (Postgres 17 avec une base `app_test`).

**Fini quand**

- `pnpm install`, `lint`, `typecheck`, `build` et `format:check` passent.

---

## Étape 2 : `packages/db` ✅

**Tâches**

- Script `assemble.ts` : il copie les `schema.prisma` de `packages/*` et `games/*` dans
  `prisma/schema/` (dossier généré), à côté d'un `base.prisma` (generator et datasource
  multiSchema).
- `prisma.config.ts` : la migration utilise `DIRECT_URL`.
- Client partagé : `createDb(url)` avec `@prisma/adapter-pg` et un singleton `db`.
  - Exports : les types `Db` et `DbTx`, et `withTx(fn)`.
- Scripts : `db:generate`, `db:migrate` (dev), `db:deploy` (prod), `db:reset:test`.
- Migration initiale, avec les schémas Postgres `core`, `economy` et `ideas` déclarés vides pour
  l'instant.
- Helper de test : `resetTestDb()`, qui applique les migrations sur `TEST_DATABASE_URL` puis vide
  les tables.

**Livrables**

- `@app/db`, importable par les autres packages.
- Un `pnpm db:migrate` fonctionnel sur Docker local.

**Fini quand**

- Les migrations s'appliquent sur `app_test`.
- Un test Vitest « smoke » se connecte et exécute `SELECT 1`.

---

## Étape 3 : `packages/core` ✅

**3a. Schéma et données**

- `schema.prisma` (schéma `core`) : `User`, `Session` (+ `guildCheckedAt`), `Account`,
  `Verification`, `ActivityEvent`, `Notification`.
- Migration.

**3b. Auth**

- Config Better Auth : adapter Prisma, provider Discord (scopes `identify email guilds`), tokens
  OAuth chiffrés.
- `mapProfileToUser` : remplit `discordId`, le pseudo et l'avatar.
- Hook avant création de session :
  - vérifie l'appartenance au serveur `DISCORD_GUILD_ID` ;
  - refuse sinon (redirection vers `/refused`) ;
  - synchronise le `role` depuis `ADMIN_DISCORD_IDS`.
- `checkGuildMembership(accessToken)` : appel à `GET /users/@me/guilds`, avec gestion du refresh
  token.
- Revérification toutes les 6 h : si l'utilisateur n'est plus membre, sa session est révoquée.

**3c. Accès**

- `getSession(headers)`, `requireMember(headers)` (401 / 403) et `requireAdmin(headers)` (403).
- `isAdmin(discordId)`, qui lit l'env à chaque appel.
- Erreurs typées : `UnauthorizedError` et `ForbiddenError`.

**3d. Services**

- Users : `getUser`, `getUsersByIds`, `listUsers`.
- Registre des apps : type `AppEntry`, `apps` et `getVisibleApps(user)`.
- Activité : `publishEvent({ userId, app, type, payload }, { tx })` et `listRecentEvents(limit)`.
- Notifications :
  - `notify({ userId, title, link }, { tx })` et `notifyAdmins(...)` ;
  - `listNotifications`, `countUnread`, `markAsRead`, `markAllAsRead`.

**3e. UI** (`packages/core/ui`, React sans Next)

- `Header`, `NotificationBell`, `AppGrid`, `ActivityFeed`, `AccountPanel`.

**Tests**

- Un non-membre est refusé à la connexion.
- La session d'un ex-membre est révoquée à la revérification.
- `requireAdmin` refuse un non-admin.
- `getVisibleApps` filtre bien par rôle.
- `notify` puis `markAsRead` fonctionnent.
- `publishEvent` respecte la transaction passée en option.

**Fini quand**

- Tous les tests de core passent.
- L'API Discord est entièrement mockée dans les tests.

---

## Étape 4 : `packages/economy` ✅

**Tâches**

- `schema.prisma` (schéma `economy`) : `Wallet` et `Transaction`.
- Migration SQL complémentaire :
  - `CHECK (balance >= 0)` et `CHECK (amount <> 0)` ;
  - trigger qui bloque UPDATE et DELETE sur `transactions`.
- `credit()` et `debit()` : création du wallet si besoin, `FOR UPDATE`,
  `ON CONFLICT (idempotency_key) DO NOTHING`, mise à jour du solde et de `balanceAfter`. Ces
  fonctions acceptent `{ tx }`.
- Erreur typée `InsufficientFundsError`.
- `getBalance(userId)` et `getHistory(userId, { limit, cursor })`.
- `adminAdjust({ actorId, userId, amount, reason })` : motif obligatoire, puis `credit` ou `debit`
  et `notify` au membre.
- UI : `BalanceCard`, `TransactionList`, `AdminAdjustForm`.

**Tests**

- Même `idempotencyKey` = un seul crédit, et le même résultat renvoyé.
- 20 débits concurrents sur un solde limité : aucun solde négatif, et le nombre de succès est
  cohérent.
- Après une série d'opérations aléatoires, la balance est égale à la somme du ledger.
- Un UPDATE ou un DELETE sur `transactions` lève une erreur.
- Un débit supérieur au solde est refusé et ne laisse aucune trace.

**Fini quand**

- Tous les tests passent sur le Postgres local, tests de concurrence compris.

---

## Étape 5 : `packages/storage` et `packages/ui` ✅

**storage**

- `createR2Client()`, à partir des variables `R2_*` (endpoint
  `https://<account>.r2.cloudflarestorage.com`).
- `presignPut({ key, contentType, contentLength, expiresIn })`.
- `presignGet({ key, expiresIn })` et `headObject(key)`.
- `presignGetStable(key)` : URL GET identique pendant 5 min (valable 15 min), que le navigateur
  peut garder en cache.
- Previews Vercel (`VERCEL_ENV=preview`) en lecture seule : elles partagent le stockage de la
  production, donc `presignPut`, `putObject` et `deleteObject` y lèvent une erreur (lecture permise).
- Aucune logique métier : les modules décident qui a le droit de faire quoi.

**ui**

- `theme.css` : variables CSS (`--bg`, `--surface`, `--border`, `--text`, `--muted`, `--accent`…),
  sombres par défaut et branchées sur Tailwind v4 via `@theme`.
- Primitives : `Button`, `Card`, `Input`, `Textarea`, `Select`, `Label`, `Badge`, `Avatar`,
  `Modal`/`Sheet` (menu mobile), `EmptyState`.

**Tests**

- storage : les URLs présignées contiennent le bon bucket, la bonne clé, le bon type et une
  expiration courte.

---

## Étape 6 : `apps/web` ✅

**Tâches**

- Next 16 + Tailwind v4, avec `transpilePackages` pour les packages `@app/*`, et la config ESLint
  de Next.
- `app/api/auth/[...all]` : handler Better Auth.
- `proxy.ts` : redirige vers `/login` s'il n'y a pas de cookie de session (contrôle optimiste
  seulement).
- Pages :
  - `/login` (bouton Discord), `/refused` ;
  - layout `(platform)`, qui exécute `requireMember()` et affiche le header (marque depuis
    `brand.ts`, cloche, avatar) ;
  - `/` : le dashboard.
    - Colonne gauche : compte, bloc Boosters et solde (lien vers `/wallet`), menu (Accueil, Mon
      avatar, Potodex, Hauts-faits si visibles, Mon inventaire, Administration pour les admins),
      boosters du jour (accueil), puis le fil d'activité compact (depuis le 2026-12-18).
    - Centre : grille de tuiles, puis la place des avatars.
    - Tuiles illustrées pour toutes les apps (la mascotte en GOTY, agent, Wordle, pose JoJo,
      idées, cartes, admin) : au survol, cadre tournant (couleurs de Wordle, ou du thème pour
      JoJo, One Piece et Apothicaire), zoom, lueur, et pour TROIS des lettres « O U I » qui
      jaillissent. Même arrondi dans tous les thèmes ; sur grand écran, tuiles jusqu'à 175 %
      plus grandes, toutes sur une ligne.
    - Header : marque, Sonic (marche, course, sprint ; Super Sonic avec les 7 Émeraudes du
      Chaos), Luffy (fruit du démon étincelant à l'arrêt ; au clic, il en sort avec sa musique et
      rebondit sur le liseré du header ; combo avec la boule, qu'il poursuit sur le liseré),
      boule musicale, thème, cloche, volume,
      menu du profil (Paramètres, déconnexion).
    - « Mon inventaire » (`/inventaire`) : les Émeraudes du Chaos cachées dans les pages (un
      clic sur une pierre trouvée : sursaut, éclats et note de cristal, jamais deux fois pareils),
      puis les hauts faits.
    - Défaite dans un jeu : arrêt sur image « To Be Continued » (JoJo), dès la défaite ; se coupe
      dans « Paramètres » (`/parametres`, menu de l'avatar), réglages gardés sur l'appareil.
    - TROIS, 3 essais ratés de suite sur un mot : Mao Mao (Les Carnets de l'apothicaire) juge,
      sur un rouleau suspendu à droite du jeu (son regard, un sceau « 三連続 »), qui ne bloque
      rien (les clics traversent) et repart seul ; à l'avant-dernier essai, son dégoût ; le mot
      enfin trouvé, son sourire narquois. Se coupe dans « Paramètres ».
    - Thème JoJo (Stardust Crusaders) : décor manga, portraits, « ゴゴゴ » ; le choisir déclenche
      ZA WARUDO (de nouveau à chaque clic sur le thème), qui fige vraiment tout le site
      (animations, La Place, musiques) jusqu'à ce qu'on clique pour relancer le temps.
      Refonte : fiche de Stand du membre (nom en jeu de mots sur son pseudo, capacités tirées de
      ses vraies données), Star Platinum à invoquer qui suit la souris et enchaîne les « ORA » au
      clic maintenu (sprites du jeu de Capcom, voix et thème de Jotaro), choc avec The World près
      de DIO, rouleau compresseur secret pendant ZA WARUDO, Jotaro et DIO qui parlent au clic.
      Dégâts de la rafale : la case frappée tremble pour de bon et se fissure petit à petit, une
      fissure principale (des rayons dans tous les sens reliés par des cercles brisés, jusqu'à
      couvrir toute la case) grandit par à-coups qui craquent (tout s'estompe quand on arrête),
      puis elle vole en éclats de verre le long de cette fissure
      si on s'acharne jusqu'au bout ; Sonic perd ses anneaux, Luffy encaisse en caoutchouc, la
      mascotte se fait massacrer une dizaine de secondes (sang, blessures, cris) puis s'écrase sur
      le bord de l'écran (plus visible depuis le retrait de la mascotte flottante) ; la rafale
      finie, Crazy Diamond rembobine tout sous ses coups.
    - Thème One Piece : la Grand Line de nuit (carte du monde en fond, Gear 5, Zoro et Luffy,
      « ドン!! », Haki des rois qui crépite de temps en temps), cadres de carte marine ancienne
      avec le Jolly Roger, titres façon logo ; le cadre du compte devient l'avis de recherche du
      membre (sa prime = son solde, chapeau de paille au coin) ; le choisir déclenche « ドン!! »
      avec Gear 5 et les Tambours de la Libération.
    - Thèmes JoJo et One Piece allégés (comme l'Apothicaire) : plus de flou sous les cadres,
      sprites animés sans repeindre, carte du monde précalculée, images en WebP, musiques One Piece
      plus légères, rien de ces thèmes téléchargé ni animé pour ceux qui ne les ont pas choisis.
    - Thème Apothicaire (Les Carnets de l'apothicaire) : le Palais intérieur de nuit (Voie lactée,
      vraie lune de l'anime, lanternes, pétales, poisons du carnet de Mao Mao), cadres de laque
      vermillon filetés d'or ; le cadre du compte devient le registre du Palais (rang de
      servante à concubine de haut rang selon TROIS et Agents Doubles, sceau à son initiale) ;
      le choisir déroule le rouleau du titre sur l'opening ; Mao Mao, Jinshi et la lune
      répondent au clic avec des extraits de l'anime (voix d'Aoi Yuuki) ; « poison » tapé au
      clavier : sa grande extase.
    - Navigation sans rechargement entre les pages (tuiles, logo, notifications, jeux : `AppLink`
      et `useNavigate` de `@app/ui`) : la musique du header continue d'une page à l'autre.
    - Sur mobile, la colonne gauche passe dans un menu.
  - `/wallet` (« Ma monnaie ») : solde et historique paginé (20 par page) ;
  - `/admin` : accueil de l'administration ;
  - `/admin/economy` : liste des membres, crédit ou débit avec motif obligatoire, historique.
- Server actions : notifications (marquer comme lu) et ajustement admin de la monnaie. Chacune
  appelle `requireMember` ou `requireAdmin`.

**Tests**

- Chaque route handler et chaque server action refuse une requête sans session (401) et une session
  non membre (403).
- Les routes `/admin/*` refusent un membre non admin (403).

**Fini quand**

- On peut se connecter en local avec Discord, voir le dashboard, et créditer un membre depuis
  l'admin.

---

## Étape 7 : `packages/ideas` ✅

**Tâches**

- `schema.prisma` (schéma `ideas`) : `Idea` et `IdeaUpload`, avec la migration.
- Validation zod : longueurs maximales, rareté (enum), types d'image et taille de 3 Mo.
- `createUploadUrl(userId, { contentType, size })` :
  - au plus 30 demandes par heure glissante et par membre (advisory lock par membre), 429 au-delà ;
  - génère la clé `ideas/<uuid>.<ext>` ;
  - crée la ligne `IdeaUpload` et renvoie l'URL présignée PUT ;
  - purge au passage les uploads jamais utilisés de plus de 24 h (`purgeStaleUploads`).
- `submitIdea(userId, input)` (aucune limite d'envoi d'idées) :
  - si une image est jointe, avant la transaction : la clé doit appartenir à l'utilisateur et ne
    pas avoir servi, et l'objet (`HeadObject`) doit avoir la taille et le type annoncés ;
  - dans la transaction : l'upload est verrouillé, revérifié et marqué comme utilisé ;
  - création de l'idée, puis `publishEvent("ideas", "idea_submitted", {})` et
    `notifyAdmins("Nouvelle idée reçue")`.
  - Valeur de retour : `{ ok: true }` uniquement.
- Admin (lecteur en premier argument, `ForbiddenError` pour un non-admin) :
  `listIdeas(reader, { authorId?, rarity?, cursor })`, `getIdea(reader, id)`,
  `getIdeaImageUrl(reader, id)`, `listIdeaAuthorIds(reader)` et `exportIdeas(reader)` (export JSON,
  URLs d'image de 15 min) ; `countIdeas()` pour l'accueil de l'administration.
- Exception à la boîte noire : `getShowcaseIdea()` et `getShowcaseImageUrl()` pour l'idée exemple
  du vote des cartes (`SHOWCASE_IDEA_ID`).
- UI :
  - `IdeaForm` : upload direct vers R2, puis confirmation et formulaire vidé ;
  - `IdeasAdminList` avec filtres, liste chargée au défilement (`IdeasFeed`, bouton « Remonter »),
    et `IdeaDetail` ;
  - coller une image (Ctrl+V) dans le formulaire.
- Web :
  - pages `/ideas`, `/admin/ideas` et `/admin/ideas/[id]` (et `/admin/cartes`, étape 13) ;
  - routes `/api/ideas/upload-url`, `/api/admin/ideas/[id]/image` (redirection 302 vers une URL
    présignée GET) et `/api/admin/ideas/export` (fichier JSON, admin) ;
  - tuile « Boîte à idées » dans le registre.

**Tests**

- Un non-admin reçoit 403 sur `listIdeas`, `getIdea` et la route image.
- Validation : champs trop longs, rareté invalide, type d'image refusé, image trop grosse.
- Aucune limite d'envoi d'idées ; au-delà de 30 demandes d'envoi d'image dans l'heure, refus 429.
- Les uploads abandonnés de plus de 24 h sont purgés (objet et ligne).
- Une image dont le type ne correspond pas à celui annoncé est refusée.
- La clé R2 est toujours générée côté serveur : une clé fournie par le client, déjà utilisée ou
  appartenant à un autre utilisateur est refusée.
- L'événement d'activité ne contient ni titre ni contenu.

**Fini quand**

- Un membre envoie une idée avec une image, et seul l'admin la voit, image comprise.

---

## Étape 7b : intégration du jeu TROIS ✅

Le Wordle à 3 mots par jour, développé à part (repo `trois`, branche `main`), devient le premier
jeu du portail. Détails du jeu : [games/trois/README.md](../games/trois/README.md).

**Tâches**

- `games/trois` : schéma Postgres `trois` (`games`, `guesses`, `daily_words`, modèles préfixés
  `Trois`), tirage des mots, évaluation, partie, mode test, stats et classement.
- Identité du portail (Discord) à la place des comptes du jeu : plus de pseudo#tag, de cookie
  d'appareil, de code de connexion ni de système d'amis. Historique repris à zéro.
- Routes `/api/trois/{game,guess,practice,leaderboard}` (requireMember), page `/trois`, tuile du
  registre, événement `trois/day_completed` (score seulement) dans le fil d'activité.
- Pas de récompense en monnaie pour l'instant.

**Tests**

- Feedback des lettres, lettres en double comprises.
- Tirage : 3 mots distincts, identiques pour tous, tirages simultanés cohérents, pas de répétition.
- Partie : ordre des mots, réponse cachée tant que le mot n'est pas terminé, défaite au 6e essai,
  essais simultanés jamais comptés deux fois, refus après la journée.
- Mode test sans écriture, classement sans lettres, points de la semaine.
- Minuit : un essai pour la veille jamais compté pour le nouveau jour, délai de grâce (commencée
  avant minuit, jusqu'à 00h30, perdu si la nouvelle journée est commencée), journée finie après
  minuit comptée pour la veille, minuit de Paris en heure d'hiver et d'été.
- Historique du classement : jour passé (couleurs seulement), date future ramenée à aujourd'hui,
  semaine et mois passés entiers.
- Chaque route `/api/trois/*` et la page refusent sans session (401) et une session révoquée (403).

**Fini quand**

- Un membre joue les 3 mots du jour sur le portail et apparaît au classement et dans l'activité.

---

## Étape 8 : finitions ✅

**Tâches**

- Script `pnpm check:boundaries` : il lit les `.prisma` pour associer chaque modèle à son domaine,
  puis signale tout accès à un modèle d'un autre domaine (n'importe quel client et n'importe quelle
  méthode, destructuration, types `Prisma.<Modèle>…`), le SQL brut visant le schéma d'un autre
  module (avec ou sans guillemets) et tout import de `@app/db` dans `apps/*`.
- Seed fictif : quelques users inventés, des transactions et des événements. Décision : script
  local non versionné (`*.local.ts`, ignoré par git), qui passe par les fonctions des modules
  (`createFakeMember` de `@app/core/testing`, mots du jour via `@app/trois/testing`).
- CI GitHub Actions : install, format, lint, typecheck, check:boundaries, test (services Postgres
  et stockage S3) et build du site (sans migration).
- README :
  - lancer le projet ;
  - variables d'environnement ;
  - config Discord (Developer Portal, redirect URI) ;
  - config R2 (bucket privé, token API, CORS pour le PUT depuis le navigateur) ;
  - déploiement Vercel ;
  - ajouter une app au registre ;
  - utiliser `economy`, `publishEvent` et `notify` depuis une app.
- Vérification finale : aucun secret ni contenu réel dans le repo.

**Fini quand**

- La CI est verte.
- Quelqu'un qui découvre le projet peut le lancer en suivant uniquement le README.

---

## Étape 9 : avatars et place ✅

Détails : section « Avatars et place » de [ARCHITECTURE.md](ARCHITECTURE.md).

**Tâches**

- `scripts/import-lpc.ts` (`pnpm assets:import`) : clone partiel du repo LPC épinglé sur un
  commit, sélection des éléments (15 catégories, 5 animations, homme et femme, capes avec animations de remplacement), rapport
  des éléments écartés, sortie dans `packages/avatar-assets` (PNG, catalogue, palettes, crédits).
- `packages/avatar` : config et validation (`checkConfig`), compositeur (zPos, multi-calques,
  palette swap, robe sans pantalon), empreinte, avatar aléatoire, adaptateur sharp ; UI :
  `AvatarSprite`, `AvatarEditor`, `PhraseForm`, `Place`.
- core : `Avatar` et `UserAvatarItem`, `validateAvatarConfig`, `saveAvatar` (R2 + événement
  `avatar/updated`), `setAvatarPhrase` (phrase dite sur la place), `ensureAvatar`,
  `ensureMissingAvatars`, `listPlaceMembers`, `listEventsSince`. storage : `putObject` et
  `deleteObject`.
- Web : page `/avatar` (lien « Mon avatar » du menu), routes `/api/avatars/[userId]/[hash]`
  et `/api/place`, place sous la grille des apps, page `/credits`.

**Tests**

- Import : élément écarté sans l'une des 5 animations, sans la morphologie ou au mauvais nombre de
  frames ; calques multiples gardés avec leur zPos.
- Compositeur : ordre des calques, multi-calques, robe et pantalon, couleurs de peau.
- Validation : élément inexistant, incompatible, non possédé ; couleur hors palette.
- Phrase : remise sur une ligne, retirée si vide, refusée trop longue ou sans avatar, gardée
  quand l'avatar change.
- Empreinte : stable pour une même config, nouvelle pour une config modifiée.
- Routes et action refusées sans session (401) et pour une session révoquée (403).

**Fini quand**

- Un membre personnalise son avatar, le voit se promener sur la place,
  et les autres le voient changer au rafraîchissement suivant (30 s).

---

## Étape 10 : Agents Doubles ✅

Deuxième jeu du portail, à deux : les règles de Codenames Duet, coopératives, au tour par tour.
Détails du jeu : [games/agents/README.md](../games/agents/README.md).

**Tâches**

- `games/agents` : schéma Postgres `agents` (`games`, `clues`, `guesses`, modèles préfixés
  `Agents`), règles sans base de données (`src/rules.ts` : tirage des cartes, indice, mot touché,
  fin de tour, mort subite), parties, notifications et classement des duos.
- Liste d'environ 1 700 mots, dont des personnages ultra connus (jeux vidéo, films, séries).
- Routes `/api/agents/games`, `/api/agents/games/[id]` et `/api/agents/leaderboard`
  (requireMember), pages `/agents` et `/agents/[id]`, tuile du registre, événement
  `agents/mission_completed` dans le fil d'activité (avec le nom du partenaire).

**Tests**

- Cartes : 9 agents et 3 assassins par carte, 15 agents en tout, répartition du jeu.
- Mots : pas de doublon, grille sans mots trop proches ; indice refusé s'il ressemble à un mot de la
  grille.
- Partie : chacun ne voit que sa carte, témoin qui passe la main, assassin, victoire, mort subite,
  coups simultanés jamais comptés deux fois, abandon, liste des parties.
- Classement des duos ; chaque route et page refusent sans session (401) et une session révoquée
  (403).

**Fini quand**

- Deux membres jouent une mission jusqu'au bout et apparaissent au classement des duos et dans
  l'activité.

---

## Étape 11 : vote du design des cartes ✅

Préparation du futur jeu de cartes : les membres notent des propositions de design. Détails :
section « Vote du design des cartes » de [ARCHITECTURE.md](ARCHITECTURE.md).

**Tâches**

- `games/tcg` : schéma Postgres `tcg` (`design_votes`), `rateDesign` (tout membre),
  `listDesignVotes`, propositions dans `src/designs.ts` (numéro = place dans la liste),
  `commentTags` (« à supprimer », « variant », négations ignorées).
- UI : aperçus de cartes (`ui/DesignPreview.tsx`, vagues `cards`, `premium`, `snap`, `v2`, `v3`, `v4`, `v5`),
  notation par étoiles et commentaire (`DesignRating`), zoom sur une carte, inclinaison au pointeur.
- Web : page `/cartes` (onglets Design, Effets de rareté et Variantes masqués pour l'instant,
  Archives), tuile « Vote design des cartes », `/api/cartes/exemple` (image de l'idée exemple),
  export admin `/api/admin/cards/votes`.

**Tests**

- Vote ouvert aux membres, une note par membre et par design, note de 0 à 5.
- Numéros stables (le n°70 seul en cours, 65 et 66 aux Archives), mots-clés et négations.
- `/cartes` et `/api/cartes/exemple` refusent sans session (401) et pour une session révoquée (403) ;
  l'export reste à 403 pour un membre.

**Fini quand**

- Un membre note les propositions de l'onglet Design, et les admins retrouvent les notes dans
  l'export.

---

## Étape 12 : audit du 2026-10-25 ✅

Relecture complète du projet (sécurité, jeux, modules serveur, front, documentation), puis
corrections en PR séparées par thème.

**Tâches**

- Sécurité : endpoints Better Auth de modification du profil désactivés ; une panne Discord ne
  révoque plus les sessions (essai suivant dans 15 min, révocation après 24 h sans réponse,
  colonne `sessions.guild_unknown_since`).
- Déploiement : migrations après `next build` (`deploy:production`), build dans la CI, procédure
  `prisma migrate resolve` documentée.
- Web : pages d'erreur, 404 et chargement ; dates en heure de Paris (`BRAND.timeZone`) ; `refresh()`
  après les actions ; cloche fiable ; en-têtes `private, no-store` ; données de session réduites.
- Serveur : plafond et purge des envois d'image, solde plafonné (`MAX_BALANCE`), cache de sprites
  borné, planches orphelines supprimées, événements de la place sans perte ni doublon,
  `check:boundaries` élargi.
- Jeux : TROIS (bascule de jour, contrastes, rangs ex æquo, puis délai de grâce de 30 min après
  minuit pour une journée commencée, alerte dès 23h45 et historique du classement) ; Agents
  Doubles (mort subite, une
  partie en cours par paire, accessibilité) ; cartes (négations, onglets masqués, archives
  allégées).
- Documentation remise à jour, règle « doc à jour dans chaque PR » ajoutée à CLAUDE.md.

**Fini quand**

- Toutes les PR sont fusionnées, CI verte, déployées.

---

## Étape 13 : cartes du jeu (en cours)

Structure retenue : document « Potopia TCG — structure finale » (modèle retenu le 2026-10-30, effets en
catalogue, admin des cartes). Détails : section « Cartes du jeu » de [ARCHITECTURE.md](ARCHITECTURE.md).

**Tâches**

- [x] Schéma `tcg` : `TcgSet`, `TcgCard`, enum `TcgRarity` (migration `tcg_cards`, ajout seul).
- [x] Catalogue d'effets (`src/effects.ts`) et fonctions des cartes (`src/cards.ts`).
- [x] Effet Heimdall (`reveal_move_allies_left` : tes autres cartes passent d'un lieu vers la
      gauche), pour la carte « SPINNING SPINNING ».
- [x] Catalogue d'effets refait d'après de vraies cartes Marvel Snap (85 effets, chacun avec sa
      carte ; les effets inventés sont retirés ou corrigés), moments « depuis la main » et « fin
      de partie », mana jusqu'à 8 (Skaar, Death) ; mise à jour en masse des cartes existantes
      (`updates` sur `/admin/cartes/import`).
- [x] Admin : `/admin/cartes`, `/admin/cartes/[id]`, `/admin/cartes/nouvelle`,
      `/admin/cartes/import`, `/admin/cartes/illustrations` (envoi en masse) ; entrée « Cartes »
      sur `/admin`.
- [x] Réserve et sets (cartes hors set en attente, déplacement en masse, renumérotation),
      plusieurs cartes par idée et création depuis la page d'une idée (garde-fou anti-doublon),
      titre ajusté à sa longueur ; migration `tcg_card_reserve` (modifie des contraintes, sans
      toucher aux données).
- [x] Planche plus rapide et plus grande : illustrations signées directement par la page avec des
      URLs stables 5 min (`presignGetStable`, mises en cache par le navigateur) au lieu d'une
      redirection par carte, chargement à l'approche de l'écran, cartes hors écran non dessinées ;
      cartes agrandies d'un tiers (400 px de large), planche paginée par 24 cartes (`?page=`),
      cartes figées sur la planche (sans 3D ni animation), illustrations réduites avant l'envoi
      (WebP, 1 200 px), recherche (`?q=`), pied de carte « S1 07/116 · E · idée de … ».
- [x] Migration `tcg_cartes_en_reserve` (modifie des données, demandée par l'utilisateur) : toutes
      les cartes passent dans la réserve, on les range ensuite une à une dans le set voulu ;
      planche ouverte sur la réserve par défaut. Recherche dynamique (sans rechargement) juste
      au-dessus des cartes, pagination avec flèches, première et dernière page.
- [x] Migration `tcg_effets_snap` (modifie des données, accord de l'utilisateur) : toutes les
      cartes passent sur les effets Snap (clés renommées ou remplacées, réglages et textes du
      catalogue ; les cartes du set 1, retrouvées par leur idée, prennent la carte Snap retenue
      avec son coût et sa puissance). Les textes d'effet personnalisés se remettent avec le
      fichier `updates`, hors dépôt.
- [x] Cadrage des illustrations dans l'éditeur (glisser, zoomer), migration
      `tcg_card_image_frame` (ajout d'une colonne).
- [x] Cadrage et zoom séparés pour la carte normale et la full art, migration
      `tcg_card_image_frame_full` (ajout d'une colonne ; sans réglage à part, la full art garde
      celui de la normale).
- [x] Choix de l'affichage de chaque carte, normale ou full art (boutons de l'éditeur, enregistré
      avec la carte, appliqué sur la planche), migration `tcg_card_layout` (ajout d'une colonne,
      normale par défaut ; les nouvelles variantes partent en full art).
- [x] Une carte par idée de la boîte à idées, générée hors du dépôt et importée par l'admin ;
      illustrations libres (Wikimedia Commons, crédits notés) pour les idées sans image.
- [x] Dos des cartes (`CardBack`, portail du logo dont la galaxie tourne) ; la carte se retourne
      en la faisant tourner à la souris ou au doigt, un demi-tour par geste (`CardFlip`), sur la planche de l'admin et
      dans la fiche d'une carte (bouton « Voir le dos » en plus).
- [x] Face retravaillée : coût et puissance en images pixel art néon (chiffre en texte
      par-dessus), titre en majuscules Rajdhani avec l'effet de « POTOMON », cadre et encadrés dans
      le style du dos, illustration pleine largeur collée au bandeau du titre, encadrés plus
      transparents en full art.
- [x] Effets visuels des cartes : catalogue `tcg.visual_effects` (clé + nom, rempli par
      migration), plusieurs effets par carte (`tcg.card_visual_effects`, ordre des calques),
      cases « Effets visuels » dans la fiche,
      rendu CSS/JS par clé (`ui/visual-effects.tsx`) ; premiers effets `holo` et `eclair`, puis dix-sept effets repris des anciennes propositions
      (éclat, liserés, prisme, halo, holo classique, néon, torches, aurore, lenticulaire et les
      styles d'illustration Snap ; migration
      `tcg_visual_effects_propositions`), puis neuf effets d'ambiance (parallaxe, lampe torche,
      métal brossé, pluie de données, particules, onde de choc, distorsion de chaleur, givre,
      brume ; migration `tcg_visual_effects_ambiance`)
      (migration `tcg_visual_effects`, ajout seul).
- [x] Éclair seulement au survol de la carte (aucun sans pointeur), holo classique atténué (ne
      plus éclaircir la carte).
- [x] Corbeille des cartes (doublons, essais) : mise à la corbeille, restauration en la rangeant,
      suppression définitive ; migration `tcg_card_trash` (ajout d'une colonne). Planche en
      miniatures ou en liste (menu « Édition » par ligne). Fiche : cadrage et envoi
      d'illustration à droite de la carte, effets visuels en L autour de la carte (une colonne à gauche, plusieurs dessous) ; déplacement dès le choix dans le menu. Liste des idées : badge « Carte créée » ou « Pas de carte » et bouton
      « Créer la carte ».
- [x] Retrait de cinq effets visuels (croquis, onde de choc, pop art, torches, vitrail), migration
      `tcg_visual_effects_retires` (modifie des données : les cartes qui les portaient les perdent).
- [x] Holo classique retiré (doublon), migration `tcg_visual_effects_holoclassique` (modifie des
      données) ; le reflet holographique garde la luminosité de la carte (fusion `color`).
- [x] Effets « Fumée verte » et « Fumée blanche », migration `tcg_visual_effects_fumee` (ajout
      seul).
- [x] Points lumineux sur l'illustration (position, taille, couleur, clignotement), accrochés à
      l'image, posés dans la fiche ; migration `tcg_card_glow_points` (ajout d'une colonne).
- [x] Effets d'ambiance : braises, caustiques, rayons de lumière, pétales, feuilles d'automne,
      ombres possédées ; migration `tcg_visual_effects_ambiances` (ajout seul).
- [x] Effets visuels réglés à part pour la normale et la full art (`visualEffectKeysFull`) ;
      migration `tcg_card_visual_effects_par_version` (ajout d'une colonne + recopie des effets
      de chaque carte sur sa full art, rien de retiré).
- [x] Lumières à placer : arc électrique, rayons depuis un point et trait lumineux, en plus des
      points lumineux (même colonne `glow_points`, champ `kind`).
- [x] Effet « Lumière de vitrail » (`vitrail`, nouveau rendu) : la lumière traverse une
      illustration en vitrail, suit le pointeur, rayonnement et éclats ; migration
      `tcg_visual_effects_vitrail` (ajout seul).
- [x] Lumière à placer « Eau » (`water`) : zone ovale où l'illustration ondule, ronds dans l'eau
      et scintillements ; étendue et ondulation réglables (même colonne `glow_points`).
- [x] Lumières à placer « Onde de fusion » (`shockwave` : onde de choc qui déforme l'image) et
      « Tourbillon » (`vortex` : l'image s'enroule en spirale) ; effet « Énergie vivante »
      (`energie` : les zones vives changent de teinte et pulsent), migration
      `tcg_visual_effects_energie` (ajout seul).
- [x] Effet « Vent » (`vent`) : traînées d'air et grains qui tourbillonnent autour du centre de
      l'illustration (pour la full art « Spinning spinning ») ; rotation et transparence
      seulement ; migration `tcg_visual_effects_vent` (ajout seul). v2 : sens des aiguilles d'une
      montre, plus fort, plus vite, rafales et trajectoires irrégulières (cinq calques).
- [x] Plus de halo blanc qui suit la souris au survol d'une carte (calque `tcg-glare` retiré).
- [x] Fiche d'une carte : bouton « ← Retour aux cartes » en haut à droite, qui ramène à la
      planche avec ses filtres.
- [x] Boosters et Potodex en test (admins, `/admin/boosters`, `/admin/potodex`) : tirage par
      rareté avec SSR garantie au 30e paquet, collection (`tcg.owned_cards`) et journal des
      paquets (`tcg.booster_openings`), migration `tcg_boosters_potodex` (ajout seul) ; ouverture
      dans la page : paquet 3D à faire tourner, découpe à la souris le long de la ligne
      pointillée, vidéo de découpe en relais sans saut, cartes à retourner ; vrais bruitages
      de Pokémon TCG Pocket (révélation de plus en plus forte selon la rareté) ; tout est
      préchargé.
      pointillée, vidéo de découpe en relais sans saut, cartes à retourner ; bruitages
      synthétisés ; tout est préchargé.
- [x] Potodex : miniatures entières (plus rognées), carte trouvée ouverte en grand au clic.
- [x] Onglet Boosters : vraie description, bloc « Ce qu'il y a dans un paquet » (raretés de
      chaque carte, chances de la carte chance en barres, garanties, compteur du joueur) ;
      garantie SR ou mieux au 20e paquet et SSR repoussée au 90e (option A, confirmée), taux
      réels inchangés (calibrés par simulation) ; migration `tcg_booster_sr_pity` (ajout d'une
      colonne, calculée pour les paquets existants) ; dans l'admin, paquets de test avec une carte
      de chaque rareté haute, hors garanties.
- [x] Potodex paginé (24 cases par page) et cartes plus grandes (220 px).
- [x] Cartes en deux versions, normale et Alt Art (« AA », full art), chacune activable avec son
      illustration et son cadrage ; l'Alt Art sort à 10 % quand la carte tirée a les deux versions
      (taux et garanties inchangés), les deux se collectionnent à part dans le Potodex. Migration
      `tcg_card_versions` (colonnes ajoutées, valeurs calculées pour l'existant).
- [x] Note admin sur une carte (« Doublon de … »), visible dans la liste et la corbeille, jamais
      montrée aux joueurs ; migration `tcg_card_admin_note` (ajout d'une colonne).
- [x] Stats liées à l'effet : coût et puissance des cartes Snap (`snap-cards.ts`), remplis et
      suivis dans la fiche, case « Stats manuelles », règle appliquée par le serveur ; migration
      `tcg_card_stats_manual` (ajout d'une colonne, aucune carte réécrite).
- [x] Catalogue Marvel Snap complet : les 507 cartes de collection, coût et puissance actuels
      (`pnpm snap:catalog`, données téléchargées une fois, pages snap.fan vérifiées), texte
      français reformulé pour chacune (`snap-effects.ts`), nouveaux moments (activation,
      défaussée, déplacement, début de partie, début de tour, objectif) ; choix de l'effet dans la
      fiche par recherche et filtres (moment, coût).
- [x] Boosters pour les membres, partie serveur (réglages retenus le 13/12/2026) : sets publiés
      (`published_at`, S1 publié par migration), tirage des membres (`drawMemberPack`, garanties
      SR 20 / SSR 40, seule une SR remet la garantie SR), inventaire (`booster_credits` : 1 gratuit
      par jour + 1 bonus après la journée de TROIS, achats à 10 000, 2 par semaine), achat d'une
      carte manquante, désenchantement des doublons, cartes favorites, sons de victoire pour tous ;
      migration de remise à zéro des parties de TROIS du jour du déploiement.
- [x] Boosters pour les membres, interface (2026-12-18, d'après le prototype validé) : nouvel
      accueil (proposition K : tuiles 176 px par catégorie, place entière), bloc Boosters et solde
      cliquable dans le cadre avatar, boosters du jour sous le compte, activité compacte, page
      `/boosters` (achat, ouverture), `/potodex` pour tous (sets publiés, favorites, achat des
      cartes manquantes, désenchantement), publication des sets par les admins, images des
      membres présignées sans identité d'admin (`lib/member-cards.ts`), thème JoJo compact,
      stockage en lecture seule sur les previews.
- [ ] Tirages SR et SSR dans l'activité ; lieux.
- [ ] Decks, défis, moteur de résolution des tours, page de partie.
- [ ] Crédits des illustrations libres (CC BY, CC BY-SA : auteur et licence) sur la page
      Crédits, dès que les cartes seront visibles des membres.

**Tests**

- Catalogue : clés uniques, texte pour chaque effet, réglages bornés.
- Cartes : réservées aux admins, numérotation à la suite, texte d'effet proposé, effet inconnu ou
  mal réglé refusé, variantes (stats reprises et recopiées, pas de variante d'une variante), import
  (idées déjà importées ignorées, tout ou rien), illustration (envoi présigné, clé vérifiée dans le
  stockage, formats et droits).
- Effets visuels : catalogue réservé aux admins et trié en français, plusieurs effets posés dans
  l'ordre (doublons retirés), gardés quand ils ne sont pas envoyés, remplacés, retirés, effet
  inconnu refusé sans rien enregistrer, variante avec ses propres effets, import.
- Mise à jour en masse : carte retrouvée par son idée (le nom départage), reste gardé, variantes
  suivies, tout ou rien, admins seulement.
- Idées : `listIdeaImageUrls` réservé aux admins.
- Stockage : `presignGetStable` donne la même URL pendant 5 min, valable 15 min, avec
  l'en-tête de cache renvoyé par le stockage.

**Fini quand**

- Les cartes du set 1 sont en base de prod et modifiables dans l'admin ; puis les étapes suivantes
  (boosters, parties) cochées.

---

## Étape 14 : intégration de GOTY Party (services et exploitation préparés)

Le [plan d’intégration](PLAN_INTEGRATION_GOTY_PARTY.md) décrit les lots. Le
[contrat fonctionnel](CONTRAT_FONCTIONNEL_GOTY_PARTY.md) fixe droits, transitions, projections HTTP
et scénarios de recette. Le module possède sa tuile et ses pages dans le portail ;
les notifications et le [guide d’exploitation](EXPLOITATION_GOTY_PARTY.md) sont intégrés.
La recette technique locale, le parcours navigateur et la restauration isolée sont réalisés ; la répétition terrain,
l’acceptation et la mise en service restent ouvertes dans le [bilan](RECETTE_GOTY_PARTY.md).

- [x] Lot 1 : comparaison des sources, règles, matrice des droits, transitions, contrats HTTP et
      scénarios R01 à R30. Décisions utilisateur : départ à zéro, archives pour tous les membres.
- [x] Lot 2 : module `games/goty`, schéma PostgreSQL (huit tables), migration additive, règles
      pures, services d’accès, éditions, inscriptions, tests de concurrence et de transactions.
- [x] Lot 3 : préparation serveur, catégories et votes, jeux, imports CSV/XLSX avec aperçu,
      palmarès privés et catalogue IGDB (cache et quotas PostgreSQL partagés). Formulaires au lot 5.
- [x] Lot 4 : pronostics, score, commandes de cérémonie versionnées, conducteur, audio,
      snapshots membres/TV confidentiels, archives et tests de concurrence PostgreSQL.
- [x] Lot 5 : interface React, navigation du portail, routes privées, synchronisation et écran TV.
- [x] Lot 6 : profils du portail, notifications transactionnelles ciblées, médias externes
      et guide d’installation, sauvegarde/restauration, diagnostic et bascule.
- [ ] Lot 7 : contrôles locaux et restauration fictive validés ; confirmations intégrées au
      portail et retrait temporaire `GOTY_ENABLED` testés. Parcours navigateur complet et
      synchronisation TV sous cinq secondes vérifiés localement. Répétition terrain, acceptation,
      CI GitHub et mise en service autorisée restent nécessaires ; voir le bilan de recette.

**Fini quand**

- Une édition fictive complète passe la recette sur plusieurs comptes et une TV ; les droits,
  les projections confidentielles et la concurrence sont vérifiés sur PostgreSQL.
- Les contrôles habituels passent et la mise en service suit le circuit de PR du dépôt.

---

## Étape 15 : Pose JoJo (en cours)

Jeu du portail : une pose célèbre de JoJo s'affiche, il faut mettre un pantin articulé dans la même
position. Détails du jeu : [games/pose/README.md](../games/pose/README.md).

**Tâches**

- [x] `games/pose` : squelette à 10 segments, pantin SVG à manipuler par ses mains et pieds
      (cinématique inverse), ses articulations ou ses membres (souris et doigt), score sur l'angle de chaque articulation (relatif, pose debout
      à 25 % au plus, miroir compris), notes Z, S puis A à E et une soixantaine de répliques, 3 poses par jour (les mêmes pour tous), bonus JoJo (ゴゴゴ quand on approche, Star Platinum, The World), « Jojo Pose » en musique, 56 poses (parties 1 à 6) calées sur les images (repointées le 2026-11-08),
      éditeur `/pose?editeur` en local.
- [x] Page `/pose`, tuile « Pose JoJo » dans le registre des apps.
- [x] Base `pose` (table `rounds`, migration `20261102230000_pose`, ajout seul) : une partie par
      jour et par membre, score calculé par le serveur ; classement jour, semaine et mois avec
      l'historique et le podium, comme TROIS ; journée finie dans le fil d'activité.
- [x] Répliques JoJo au hasard pendant la partie (35 voix, parties 1 à 6).
- [ ] Récompense en monnaie.

**Fini quand**

- Le jeu est testé par les membres et les poses jugées justes ; puis la récompense.

---

## Étape 16 : DOUZE (en cours)

Jeu du portail : douze épreuves par jour autour du nombre 12, notées chacune sur 12.
Détails du jeu : [games/douze/README.md](../games/douze/README.md).

**Tâches**

- [x] `games/douze` : 12 épreuves (chrono à l'aveugle, douze clics, compter, douze ou pas douze,
      fais 12, dodécagone, horloge, douze lettres, compteur fou, calculs, le vrai 12, l'Oracle),
      tirées chaque jour à partir de la date, l'Oracle toujours en 12e ; points calculés par le
      serveur ; recharger en pleine épreuve compte 0.
- [x] Page `/douze`, tuile illustrée « DOUZE » ; journée rejouable pour de faux (un jour passé
      tiré au hasard) en local et pour les admins.
- [x] Base `douze` (table `rounds`, migration `20261113190000_douze`, ajout seul) ; classement
      jour, semaine et mois avec l'historique et le podium ; journée finie dans le fil d'activité
      et sur la place.
- [x] Sortie immédiate (plus d'attente du 12/12), intro courte, plus d'aléatoire chaque jour
      (grilles, leurres, positions ; le vrai 12 jamais à la case de la veille), sous-titre de
      la tuile raccourci.
- [ ] Retours des membres, nouvelles épreuves.

**Fini quand**

- Le jeu est ouvert et joué par les membres.

---

## Étape 17 : patch notes (en cours)

Bouton « Nouveautés » dans le header, à gauche du thème : les mises à jour du site, la plus récente
en haut, avec une pastille tant que la dernière n'a pas été lue.

**Tâches**

- [x] Données versionnées `apps/web/content/patch-notes.ts` (une entrée par jour, validées par zod,
      testées), bouton et panneau `components/PatchNotes.tsx`, pastille mémorisée dans le
      navigateur.
- [x] Contenu de départ : les mises à jour depuis DOUZE (13 et 14 novembre).
- [ ] Chaque PR visible pour les membres ajoute son entrée (règle notée dans le README).

**Fini quand**

- Les membres voient les nouveautés de chaque mise à jour.

---

## Étape 18 : hauts-faits (en cours)

Hauts-faits des membres (`packages/achievements`), en trois PR toutes fermées aux joueurs : socle
(admins seulement), événements du navigateur, puis récompenses en PotoCoins et ouverture.

**Tâches**

- [x] PR 1, socle serveur : module `achievements` (tables `unlocks`, `counters`, `seen`), catalogue
      codé des 169 hauts-faits retenus (validé par zod), `tcg.card_history` (cartes obtenues un
      jour, vide au déploiement), date de départ `achievements.meta.tracking_start` (rien de
      rétroactif, compteurs à zéro au déploiement), `statsFor(userId, { since })` dans chaque
      module, évaluation après chaque action serveur pour tous les membres, recalcul admin
      idempotent, drapeau
      `ACHIEVEMENTS_OPEN`, aucun crédit (`ACHIEVEMENT_COINS_ENABLED = false`).
- [x] PR 1, interface (admins) : toast de déblocage (C « Le coffre », son Steam), page « Mes
      hauts-faits » (`/hauts-faits`), `/admin/hauts-faits` (bouton « Recalculer pour tous », toasts
      de démonstration), entrée Nouveautés visible des admins.
- [x] Interrupteur (14/12) : remise à zéro par migration (déblocages, compteurs, choses vues,
      `card_history`, date de départ retirée), hauts-faits éteints jusqu'au bouton admin
      « Démarrer les hauts-faits » ; recherche et filtre par catégorie (Mes hauts-faits et admin),
      détail d'un dernier déblocage au clic.
- [ ] Démarrer les hauts-faits (bouton admin), avec les cartes, sur décision de l'utilisateur.
- [ ] PR 2 : événements du navigateur (`reportClientEvent`, liste fermée, plafonds) pour les
      hauts-faits `tracking: "client"`.
- [ ] Fin du set : recaler les hauts-faits « à revoir » (`reviewAtSetEnd`).
- [ ] PR 3 : récompenses en PotoCoins par le ledger (crédit idempotent des déblocages déjà enregistrés), puis
      ouverture (`ACHIEVEMENTS_OPEN=1`) sur décision de l'utilisateur.

**Fini quand**

- Les membres voient leurs hauts-faits et en reçoivent les récompenses.
