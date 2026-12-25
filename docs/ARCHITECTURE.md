# Architecture et décisions

Plateforme web de mini-jeux pour un groupe d'amis Discord. Nom de code et nom de la monnaie : voir
`packages/config/brand.ts` (seul endroit où ils apparaissent).

Ce document décrit la plateforme telle qu'elle est : socle (accès Discord, monnaie, activité,
notifications), boîte à idées, avatars et place, cinq jeux (TROIS, Agents Doubles, Pose JoJo, Morpion et DOUZE) et le vote du
design des futures cartes. Il est tenu à jour à chaque changement (voir CLAUDE.md).

## Stack

| Sujet       | Choix                                                                                |
| ----------- | ------------------------------------------------------------------------------------ |
| Monorepo    | pnpm workspaces + Turborepo, TypeScript 6.0 strict                                   |
| Web         | Next.js 16 (App Router), React 19, Tailwind v4                                       |
| Base        | PostgreSQL (Neon, URL poolée), Prisma 7 + `@prisma/adapter-pg`, multiSchema          |
| Auth        | Better Auth, provider Discord uniquement                                             |
| Stockage    | Cloudflare R2 privé (`@aws-sdk/client-s3`, `s3-request-presigner`) ; RustFS en local |
| Validation  | zod 4                                                                                |
| Tests       | Vitest 5, Postgres et stockage S3 locaux via Docker (`docker compose`)               |
| Hébergement | Vercel, repo GitHub public ; migrations appliquées par le build de production        |

Notes de versions :

- TypeScript reste en 6.0 tant que typescript-eslint ne supporte pas la 7.
- Prisma reste en 7.x : la version « latest » sur npm est une RC de la 8, et Better Auth exige `^7`.

Pourquoi Better Auth plutôt qu'Auth.js :

- il ne dépend d'aucun framework, donc `auth.api.getSession({ headers })` sera réutilisable par le
  futur serveur temps réel ;
- il a un adapter Prisma ;
- il propose des hooks pour refuser une connexion ;
- il chiffre les tokens OAuth en base.

## Arborescence

```
apps/web/            app Next mince : routes, layouts, server actions, route handlers
games/
  agents/            Agents Doubles, jeu d'espions coopératif à deux (règles de Codenames Duet)
  douze/             DOUZE : douze épreuves par jour autour du 12, notées sur 12 chacune
  goty/              GOTY Party : services, imports, IGDB, UI React, cérémonie et TV
  traineau/          Traîneau express : runner de l'event de Noël 2026 (boosters EVENT)
  pose/              Pose JoJo : un pantin à mettre dans une pose célèbre, 3 poses par jour
  morpion/           duels entre membres, cinq univers du DM original, revanches aléatoires (perdant au premier tour)
  tcg/               futur jeu de cartes : pour l'instant, le vote du design des cartes (/cartes)
  trois/             Wordle français à 3 mots par jour (premier jeu intégré)
packages/
  achievements/      hauts-faits : catalogue codé, évaluation serveur, déblocages (admins seulement)
  config/            tsconfig, eslint, brand.ts
  db/                client Prisma partagé, assemblage des schémas, migrations, contrôle des
                     frontières, migrations de production (`deploy:production`)
  core/              auth, users, rôles, accès, registre des apps, activité, notifications, avatars
  avatar/            compositeur d'avatars LPC (client et serveur), éditeur, place du dashboard
  avatar-assets/     sprites LPC importés, catalogue, palettes, crédits (pnpm assets:import)
  economy/           monnaie : ledger + wallets
  ideas/             boîte à idées (module autonome, indépendant du futur TCG)
  inventory/         inventaire : objets trouvés (Émeraudes du Chaos), puis hauts faits
  storage/           client R2 + URLs présignées (aucune logique métier)
  ui/                thème (variables CSS, sombre par défaut) + composants de base
```

Chaque module (`core`, `economy`, `ideas`, plus tard chaque jeu) contient :

- son `schema.prisma`, sous la forme d'un schéma Postgres à son nom ;
- son code serveur ;
- son dossier `ui/`, en React pur sans import Next.

Les server actions vivent dans `apps/web` : elles appellent les fonctions des modules et passent les
actions aux composants en props.

**Liens entre pages.** Sans import Next, un composant de package ferait des `<a>` simples, qui
rechargent tout le site (la musique du header s'arrête, l'état client repart de zéro). Il utilise
donc `AppLink` (lien) et `useNavigate()` (navigation depuis du code) de `@app/ui` : `<a>` et
`window.location` par défaut, branchés sur `Link` et `router.push` de Next par
`apps/web/components/NextNavigation.tsx`, posé dans le layout racine. Un lien externe ou un
téléchargement d'API reste un `<a>`. Une page dont le composant client dépend d'un paramètre
d'URL le remonte avec `key` (ex. `<AgentsGame key={id} />`), pour repartir d'un état neuf quand on
passe d'une partie à l'autre sans rechargement.

**Assemblage des schémas.** Prisma n'accepte qu'un seul dossier de schéma. Un script
`packages/db/scripts/assemble.ts` copie donc les `schema.prisma` des modules dans
`packages/db/prisma/schema/` (dossier généré et gitignoré), avant `generate` et `migrate`.

## Règles d'architecture

1. **Frontières.** Un module ne lit et n'écrit jamais les tables d'un autre ; il passe par les
   fonctions exposées par ce module.
   - Il n'y a **pas de FK ni de relation Prisma entre domaines** : `userId` est une simple colonne.
   - Les FK restent autorisées à l'intérieur d'un même domaine.
   - On ne supprime jamais d'utilisateurs, donc il n'y a pas de risque de données orphelines.
   - Le script `pnpm check:boundaries`, lancé en CI, vérifie qu'aucun package n'utilise
     `db.<modèle>` d'un autre domaine.
2. **Transactions composables.** Chaque fonction d'écriture a la forme
   `fn(input, opts?: { tx?: DbTx })`, ce qui permet de composer plusieurs modules dans une même
   transaction SQL.
3. **Nom de marque.**
   - La marque vient uniquement de `brand.ts`.
   - Packages : `@app/*`. Schémas et tables : noms fonctionnels (`core`, `economy`, `ideas`).
4. **Pas de Next dans `packages/*` ni dans `games/*`.** Une règle ESLint `no-restricted-imports`
   l'interdit, pour que ces modules restent réutilisables dans le futur serveur temps réel
   (`apps/realtime`).
5. **Secrets.** Aucun secret dans le repo : `.env` est gitignoré, `.env.example` est documenté.
6. **Contenu.** Aucun contenu réel dans le repo : tout vit en base ou dans R2. Les seeds ne
   contiennent que des données fictives. Le repo étant public, la doc, les tests et les messages de
   commit n'utilisent que des placeholders : ni ID Discord réel, ni infos de prod (domaine, bucket,
   comptes), ni pseudos ou contenus des membres.

## Accès

- **Connexion** par Discord, avec les scopes `identify email guilds`.
  - À la connexion, le serveur appelle `GET /users/@me/guilds` et vérifie la présence de
    `DISCORD_GUILD_ID`.
  - Si l'utilisateur n'est pas membre, aucun compte ni session n'est créé et il est redirigé vers
    `/refused`.
  - Ce contrôle vit dans le `getUserInfo` du provider Discord : il s'exécute juste après l'échange
    du code OAuth, avant toute écriture de Better Auth en base. Si Discord est injoignable, la
    connexion échoue vers `/login?error=…`.
  - `discordId` est recopié depuis le compte Discord lié (`accounts.account_id`) à chaque création
    de session. Il n'est jamais modifiable par l'utilisateur (`input: false`), sinon un membre
    pourrait se donner l'ID d'un admin via l'API Better Auth.
  - Pseudo, image et e-mail viennent de Discord et ne se modifient pas depuis le site : les
    endpoints génériques de Better Auth qui le permettraient (`/update-user`, `/change-email`,
    `/change-password`, `/link-social`, `/unlink-account`) sont désactivés (`disabledPaths`) et
    répondent 404, sinon un membre pourrait prendre le pseudo d'un autre dans le fil d'activité
    ou les classements.
- **Connexion de développement** (`packages/core/src/auth/dev-login.ts`, route
  `/api/auth/dev-login`) : en local, `/login` y renvoie aussitôt et une session s'ouvre sans
  Discord (`/login?discord` garde la vraie page). Compte ouvert : celui du premier ID de
  `ADMIN_DISCORD_IDS` s'il existe en base, sinon le compte fictif `dev-local` (« Dev local »,
  simple membre), créé au besoin. Session créée par Better Auth (`internalAdapter.createSession`),
  cookie signé comme le sien ; sa revérification Discord est repoussée à son expiration (le
  compte fictif n'a pas de compte Discord). Fermée dès que `NODE_ENV` vaut `production`
  (`next build` / `next start`) ou que `VERCEL` est posée (tous les déploiements Vercel, previews
  comprises) : la route répond 404 et `createDevSession` refuse.
- **Cookie de session par port en développement** (`packages/core/src/auth/cookie-prefix.ts`,
  `sessionCookiePrefix`, exporté aussi par `@app/core/cookies` pour le proxy) : un cookie ne
  tient pas compte du port, et plusieurs serveurs locaux en parallèle (3000, 3001…, chacun sur sa
  base) s'écrasaient leur session ; la page restait affichée connectée, puis l'action suivante
  répondait 401. Avec `next dev` sur `localhost` ou `127.0.0.1` avec un port, Better Auth prend le
  préfixe `better-auth-<port>` (`advanced.cookiePrefix`), et le proxy lit le même nom. Partout
  ailleurs (prod, previews Vercel, `next start`, tests), le préfixe reste `better-auth` : même
  nom de cookie qu'avant, personne n'est déconnecté au déploiement (testé dans
  `packages/core/test/cookie-prefix.test.ts`).
- **Revérification toutes les 6 h** (champ `guildCheckedAt` sur la session). Un membre qui a quitté
  le serveur voit sa session révoquée ; ses données sont conservées.
  - Le token Discord est rafraîchi au besoin. Un 401 de Discord sur la liste des serveurs vaut
    révocation immédiate (l'utilisateur a retiré l'autorisation).
  - Une panne ou un rate-limit de Discord ne révoque rien : la session est gardée, la date de la
    première panne est notée (`guildUnknownSince`) et la vérification n'est retentée qu'après
    15 min (`GUILD_RETRY_MS`), pas à chaque requête. Better Auth ne distingue pas un refresh de
    token refusé d'une panne du endpoint token : ce cas est traité comme une panne. Au bout de
    24 h sans vérification réussie (`GUILD_GRACE_MS`), la session est révoquée malgré tout.
  - `requireMember` renvoie 401 sans session, 403 quand la session vient d'être révoquée.
- **Pas de bot Discord.** La plateforme ne connaît donc que les membres déjà connectés au moins une
  fois. Un bot pourra être ajouté plus tard si besoin.
- **Admins** : liste `ADMIN_DISCORD_IDS`.
  - Les contrôles d'admin lisent toujours l'env directement, ce qui rend une révocation immédiate.
  - Le champ `role` en base est un simple miroir, mis à jour à chaque connexion.
- **Contrôles côté serveur** : chaque layout, server action et route handler appelle
  `requireMember()` ou `requireAdmin()`. `proxy.ts` ne fait qu'un contrôle optimiste du cookie
  (redirection vers `/login`, ou 401 JSON pour `/api/*`). Il ne s'exécute pas pour les fichiers
  de Next ni pour les médias décoratifs de `public/` (`brand/`, `avatar-assets/`, et les images,
  sons et sprites des thèmes, du header et des tuiles : `apothicaire/`, `apps/`, `audio/`, `emeralds/`, `jojo/`,
  `tcg/ouverture/` (paquet 3D et vidéos de l'ouverture d'un booster),
  `luffy/`, `onepiece/`, `orb/`, `sonic/`), qui n'ont rien de privé. Ces derniers sont gardés un
  jour par le navigateur puis revalidés en fond (`headers()` de `next.config.ts`) : un fichier
  remplacé sous le même nom peut rester un jour à l'ancienne version.
  - Dans `apps/web`, les layouts et pages passent par `getCurrentMember()` / `getCurrentAdmin()`
    (`lib/session.ts`) : redirection vers `/login` sans session, vers `/refused` si la session
    vient d'être révoquée, `forbidden()` (403, `app/forbidden.tsx`) pour un non-admin. Les server
    actions appellent `actionMember()` / `actionAdmin()`, qui lèvent `UnauthorizedError` (401) ou
    `ForbiddenError` (403).
  - Seules exceptions : les routes `/api/auth/*` de Better Auth (et `/api/auth/dev-login` en
    local) et les actions de connexion et de déconnexion, qui ouvrent et ferment la session.
  - Les cookies posés par `getAuth().api.*` depuis une server action sont recopiés par
    `applyAuthCookies` (`lib/auth-cookies.ts`), l'équivalent du plugin `nextCookies` de Better
    Auth, qui ne peut pas vivre dans `packages/core` (pas d'import Next).

## Modèle de données

### core

- `User` : id, `discordId` (unique), name, image (avatar sur le CDN Discord), email,
  `role` (`member` | `admin`), createdAt, updatedAt.
- `Session`, `Account`, `Verification` : tables de Better Auth. Les tokens OAuth sont chiffrés, et la
  session porte en plus `guildCheckedAt`.
- `ActivityEvent` : id, userId, app, type, payload (Json), createdAt.
- `Notification` : id, userId, title, link?, readAt?, createdAt.
- `Avatar` et `UserAvatarItem` : voir « Avatars et place ».

### economy

- `Wallet` : userId (PK), balance (Int, `CHECK balance >= 0`), updatedAt.
- `Transaction` (table `transactions`) : id, seq (ordre réel d'application, tiré à l'insertion), userId,
  amount (Int signé, ≠ 0), reason, ref?,
  idempotencyKey (unique), balanceAfter, actorId? (l'admin à l'origine de l'opération), createdAt.
- **Ledger en ajout seul** : un trigger SQL lève une erreur sur tout UPDATE ou DELETE de
  `transactions`. Une correction se fait par une transaction inverse.
- Jeux du jour (`packages/economy/src/daily.ts`) : finir la partie du jour de DOUZE, TROIS ou Pose
  JoJo crédite `DAILY_GAME_COINS` (100) dans la transaction de l'événement `day_completed`
  (`creditDailyGame`, appelé par `games/*/src/play.ts`). `reason = "daily_game"`,
  `ref = <jeu>:<date>:<numéro>`, clé `daily:<jeu>:<membre>:<date>` : une fois par jeu et par jour de
  Paris ; une partie d'un autre jour (TROIS après minuit) ne rapporte rien. Pas de rattrapage.

### ideas

- `Idea` : id, authorId, title (≤ 100), description (≤ 2000), concernedPeople (texte libre ≤ 200,
  optionnel), suggestedRarity (`common` | `uncommon` | `rare` | `legendary`, optionnel), effectIdea
  (≤ 1000, optionnel), imageKey?, createdAt.
- `IdeaUpload` : key (PK), userId, contentType, size, createdAt, usedAt?. Une idée ne peut
  référencer qu'une clé émise par le serveur, pour ce même utilisateur, et une seule fois.

### tcg

- `TcgDesignVote` : designId, userId, stars (0 à 5 ; 0 = commentaire sans note ou note retirée),
  comment?, createdAt, updatedAt. Une note par membre et par design (`(design_id, user_id)`
  unique). Les designs eux-mêmes sont dans le code (`games/tcg/src/designs.ts`), pas en base.
- `TcgSet` : code (unique, `S1`), name, createdAt, publishedAt? (publié : ouvert aux membres ; null,
  brouillon réservé aux admins ; `setSetPublished`). Une édition de cartes. Les membres voient le set
  sous son nom public (`PUBLIC_SET_NAMES` : S1 = « Set de base »), le nom en base ne change pas.
  Migration `20261218100100_tcg_set_published` : ajout de la colonne, et MODIFIE une ligne (le set
  de code S1 marqué publié).
- `TcgCard` : setId?, number? (`(set_id, number)` unique ; contrainte `cards_set_number_check` : un
  numéro si et seulement si la carte est dans un set, sinon elle est dans la réserve), name, rarity (enum `TcgRarity` :
  common, uncommon, rare, epic, legendary, sr, ssr), type, family?, cost (0 à 8), power,
  statsManual (défaut false : avec un effet, cost et power suivent sa carte Snap), effectKey?,
  effectParams? (JSON), effectText, flavor?, imageKey?, imageKeyFull? (illustration de la
  version Alt Art ; null, elle reprend `imageKey`), revealSoundKey?, revealSoundKeyFull? (son
  propre MP3 joué au retournement dans un booster, clé `sounds/<uuid>.mp3`, 2 Mo au plus ; la
  full art reprend celui de la normale, `revealSoundKeyFor` ; posé par `createCardSoundUpload` +
  `setCardSound`, éditeur admin `CardSoundUpload` ; migration `tcg_card_reveal_sound`, ajout
  seul), imageFrame? (JSON : cadrage de
  effectParams? (JSON), effectText, flavor?, adminNote? (note de l'admin, 120 caractères :
  « Doublon de … » ; jamais montrée aux joueurs, sans effet en jeu ; absente d'une modification,
  elle ne change pas ; migration `tcg_card_admin_note`, ajout seul), prepStage (étape de préparation
  d'une carte, `CARD_PREP_STAGES` : todo par défaut (À traiter), illustrated, described, integration ;
  repère d'admin sans effet en jeu ; migration `tcg_card_prep_stage`, ajout seul, puis
  `tcg_card_prep_stage_v2`, qui reclasse une fois les cartes existantes : celles du set S1 en
  illustrated, ancienne étape illustration en todo, effect en illustrated, integration inchangée), imageKey?, imageFrame? (JSON : cadrage de
  l'illustration en carte normale, point de cadrage x/y en % et zoom de 0,25 à 4 ; sous 1, l'image
  rétrécit et sa copie floutée remplit le vide ; l'image n'est jamais rognée), imageFrameFull? (JSON :
  cadrage en full art, zoom de 1 à 4 ; null, celui de la carte normale sans son dézoom), glowPoints? (JSON : points lumineux posés sur
  l'illustration, voir plus bas ; null, aucun), layout
  (enum `TcgCardLayout` : normal, fullart ; version dans laquelle la carte s'affiche sur les
  planches, toujours une version active), hasNormal (défaut true), hasFullArt (défaut false) :
  versions qui existent, au moins une (voir « Deux versions » plus bas), ideaId? (index simple, `ideas.ideas`
  sans relation : lien de gestion, une idée peut donner plusieurs cartes), baseCardId? (variante full art → sa carte de base), deletedAt? (mise à la corbeille ; null,
  carte active), createdAt,
  updatedAt. La base ne contient aucune logique d'effet : seulement la clé
  d'un effet du catalogue et ses réglages.
- `TcgVisualEffect` (`visual_effects`) : key (clé primaire, `holo`), name (affiché dans la fiche),
  createdAt. Catalogue des effets visuels, rempli par migration ; le rendu est dans le code.
  Réglages par carte et par version (`effect_tuning` pour la normale, `effect_tuning_full` pour la
  full art, réglés à part depuis le 05/12 ; JSON validé par zod) : force, vitesse, sources des effets
  placés, coche « Reverse », et `quantite` pour les effets à quantité (`EFFECT_QUANTITY` :
  étoiles filantes, 1 à 12). Un effet refusé déjà en ligne se retire par `RETIRED_EFFECTS`
  (`effect-places.ts` : ni choisi ni affiché, base intacte) ; l'averse couvre toute la carte
  normale par défaut (`REVERSE_BY_DEFAULT`).
- `TcgCardVisualEffect` (`card_visual_effects`) : cardId, version (`normal` ou `fullart`, enum
  `TcgCardLayout`), effectKey, position (ordre des calques, 0 en dessous). Clé primaire
  `(card_id, version, effect_key)`, index sur `effect_key`, suppression en cascade des deux côtés.
  Les effets visuels d'une carte, plusieurs à la fois, propres à chaque carte (variantes
  comprises) et à chaque version : la normale et la full art se règlent à part (rareté, titre,
  textes, type, effet de jeu et stats restent communs). La migration
  `20261121200000_tcg_card_visual_effects_par_version` a recopié les effets de chaque carte sur
  sa full art.
- `TcgOwnedCard` (`owned_cards`) : userId, cardId, version (`TcgCardLayout`, défaut normal),
  count, firstAt, updatedAt. Clé primaire `(user_id, card_id, version)`, index sur `card_id`,
  supprimée avec la carte. Les cartes trouvées d'un joueur (Potodex), version par version, et leur
  nombre d'exemplaires.
- `TcgBoosterOpening` (`booster_openings`) : userId, setId, cardIds (les 5 ids, dans l'ordre du
  paquet), hasSsr, hasSrPlus (SR ou SSR dans le paquet), hasSr (une SR dans le paquet : seule
  elle remet à zéro la garantie SR des membres), isTest (paquet de test de l'admin, ignoré
  par les garanties), createdAt. Index `(user_id, set_id,
created_at)`, supprimé avec le set. Journal des paquets ouverts, qui sert aussi aux garanties
  (SR ou mieux pour les paquets admin, SR pour ceux des membres, SSR). Migration
  `tcg_booster_sr_pity` : ajout de `has_sr_plus`, calculé pour les paquets déjà ouverts ;
  migration `20261218100200_tcg_booster_openings_has_sr` : ajout de `has_sr` (défaut false), rempli
  pour les paquets déjà ouverts qui contiennent une carte aujourd'hui SR.
- `TcgBoosterCredit` (`booster_credits`) : inventaire des boosters à ouvrir des membres. id, userId,
  kind (enum `TcgBoosterCreditKind` : DAILY, BONUS, PURCHASE, ADMIN, EVENT), period (jour de Paris `YYYY-MM-DD`
  pour DAILY et BONUS, semaine ISO de Paris `2026-W51` pour PURCHASE), seq (rang dans la période :
  0, ou 0 et 1 pour les achats), createdAt, openedAt? (ouvert), openingId? (unique, le paquet ouvert
  avec ; mis à null si le journal est vidé). Unique `(user_id, kind, period, seq)` : un seul gratuit
  et un seul bonus par jour, deux achats par semaine au plus, même en parallèle. Index
  `(user_id, opened_at)`. Migration `20261218100300_tcg_booster_credits` : ajout seul. EVENT :
  gagné à un jeu d'event (`grantEventBooster`, période = id de l'event, `noel-2026`), rang 0 ou 1
  seulement (contrainte CHECK `booster_credits_event_seq_check`, migration
  `20261225120000_traineau_event_noel`) : 2 au plus par membre et par event.
- `TcgFavoriteCard` (`favorite_cards`) : userId, cardId, createdAt ; clé primaire
  `(user_id, card_id)`, index sur `card_id`, supprimée avec la carte. Cartes favorites d'un membre
  (3 au plus, `MAX_FAVORITES`), en tête du petit Potodex de l'accueil (`getMiniPotodex`). Migration
  `20261218100000_tcg_favorite_cards` : ajout seul.
- `TcgPendingBooster` (`pending_boosters`) : le prochain paquet d'un joueur, déjà tiré. userId,
  setId, isTest, cards (JSON : `[{ id, rarity, version }]`, dans l'ordre du paquet), poolKey
  (empreinte du tirage, `poolKey`), createdAt. Unique `(user_id, set_id, is_test)`, supprimé avec
  le set. Migration `tcg_pending_boosters` : ajout seul (nouvelle table).
- `TcgCardHistory` (`card_history`) : cartes obtenues un jour, pour les hauts-faits. userId,
  cardId, version, firstAt, totalObtained ; clé primaire `(user_id, card_id, version)`, index sur
  `card_id`, sans relation vers `cards` (une carte supprimée garde son historique). Ajout seul :
  écrite par `recordCardGains` dans la même transaction que chaque gain de carte (aujourd'hui
  l'ouverture de booster, `openBooster` ; demain don ou échange : appeler `recordCardGains`),
  `total_obtained + n` et `first_at` gardé ; jamais décrémentée (le désenchantement ne
  touche que `owned_cards.count`, la remise à zéro de la collection de test de l'admin ne la vide
  pas). Écrite aussi par l'achat d'une carte manquante (`buyMissingCard`). Vidée seulement par `resetCardHistory` (au démarrage des hauts-faits,
  `startAchievementTracking` : une carte obtenue avant ne compte jamais) et par la migration de
  remise à zéro du 14/12. Aucune reprise de `owned_cards` ni de `booster_openings` (rien de
  rétroactif). `statsFor` (statistiques des hauts-faits) lit cette table, jamais `owned_cards`.

### goty

Huit tables métier dans le schéma `goty` : `editions`, `members`, `rounds`, `games`, `choices`,
`predictions`, `proposals`, `votes`. Le module utilise les identités de `core` sans FK entre
domaines. Année unique, clés composites pour inscriptions, choix, pronostics et votes ; noms
normalisés et positions uniques dans le conducteur. Les FK de jeux utilisés sont restrictives.

Le socle fournit création d’édition, résumés filtrés, identités publiques et gestion des inscrits.
Les écritures sont composables avec `{ tx }`. Le remplacement des inscrits verrouille la ligne
édition, vérifie `expectedVersion` puis l’incrémente. Les lectures d’accès prennent un verrou
partagé sur cette ligne pour stabiliser phase, version et inscriptions. Les droits d’admin sont
recalculés via `core`, et les archives sont lisibles par tous les membres du portail.

La migration `20261031230000_goty` est additive et n’importe aucune donnée de goty-party.
Le lot 3 ajoute catégories/votes, ouverture en préparation, jeux et palmarès privés. Chaque
écriture verrouille l’édition et incrémente sa version ; les lectures partagées ne transmettent
ni choix caché ni ordre futur de révélation. Les imports CSV/XLSX disposent d’un aperçu réutilisable
et sont revalidés atomiquement au moment de l’ajout.

La migration additive `20261101010000_goty_catalog` ajoute deux tables techniques :
`catalog_cache` (métadonnées IGDB publiques, expiration d’une heure) et `catalog_quotas` (limites
communes entre instances : 30 recherches/membre/minute et 4 appels fournisseur/seconde, fenêtres
fixes, protégées par verrou consultatif). Aucun secret ou jeton OAuth en base. Les variables
facultatives `IGDB_CLIENT_ID` et `IGDB_CLIENT_SECRET` restent côté serveur ; sans clés ou en cas
de panne, la saisie manuelle reste possible. Les appels réseau sont bornés à 10 secondes chacun.

Le lot 4 fournit pronostics, score dérivé des réponses révélées, commandes versionnées de
cérémonie, conducteur, état audio et archives. `getMemberSnapshot` ne retourne que ses choix
et pronostics personnels ou ceux déjà révélés ; `getPresentationSnapshot` omet aussi les
réponses personnelles cachées, les rôles et les compteurs de préparation, même pour un admin.
L’ordre futur du tirage n’est jamais transmis. Le classement accepte les ex æquo sans départage
et n’est visible qu’aux présentateurs/admins, lorsqu’affiché ou après clôture (sur la TV,
uniquement lorsqu’affiché ou archivé).

Les snapshots gardent le verrou partagé de l’édition pendant toutes leurs lectures GOTY,
ce qui empêche les écritures métier entre deux requêtes même en READ COMMITTED. Les commandes
et changements de conducteur vérifient la version attendue sous verrou exclusif : un rejeu ou
une commande concurrente devient un conflit sans deuxième effet. L’échange des positions utilise
deux passes pour respecter leur unicité. Le retour en préparation exige `confirmRestart: true`,
garde les choix et pronostics, efface les tirages et remet les points dérivés à zéro. Les archives
sont immuables. Aucun nouvel objet SQL ni variable d’environnement pour ce lot ; voir le
[README du module](../games/goty/README.md).

Le lot 5 ajoute les exports React `@app/goty/ui` et ses styles, la tuile du portail,
`/goty`, `/admin/goty`, les onglets d’édition et le layout TV séparé. Les handlers
`/api/goty/[...path]` contrôlent session, origine des mutations et tailles d’entrée avant
d’appeler les services publics ; aucun accès direct aux tables. Les réponses sont privées et
`no-store`. Le polling à trois secondes s’arrête hors écran et utilise un ETag lié à l’acteur,
aux droits et à la version. Les réponses périmées sont ignorées ; compte changé ou accès révoqué
efface la projection. Le top dispose d’un remplacement atomique préservant les places figées.
Les lecteurs utilisent le volume commun et `claimMediaFocus` pour suspendre la musique du portail.
L’audio TV est activé explicitement, les commandes ne sont pas rejouées automatiquement.

Le lot 6 relie les inscriptions et transitions aux notifications internes `core.notify`, avec
le même `DbTx` et verrou d’édition : rollback commun, aucun message supplémentaire pour un
rejeu versionné. Les destinataires sont les nouveaux inscrits ou participants actuels, sauf
l’acteur et les identités supprimées. Aucun texte libre ni secret, aucune activité globale.
Les profils restent lus depuis les services publics du portail. Le lecteur YouTube officiel
applique le volume à `onReady`, signale blocages/erreurs et se détruit à la fermeture ; les
jaquettes distantes disposent d’un repli et IGDB est attribué. Pas de cache binaire, stockage
supplémentaire, variable ou migration. Le [guide d’exploitation](EXPLOITATION_GOTY_PARTY.md)
couvre sauvegarde complète du portail, stockage privé commun, restauration isolée et diagnostic.

Le lot 7 ajoute `@app/config/features` : `isGotyEnabled()` consulte `GOTY_ENABLED` côté serveur.
Absent ou `true` = actif ; sinon le registre et l’administration cachent leurs entrées et
`resolveActor` refuse les accès métier en 404. Les pages traduisent ce refus après authentification.
Pas de suppression de données, d’inscription ou de notification lors du retrait/rétablissement.
Les confirmations utilisent le dialogue du portail et capturent la commande/version à l’ouverture,
pour conserver le conflit serveur malgré le polling. Le [bilan de recette](RECETTE_GOTY_PARTY.md)
consigne cycle HTTP complet, tests globaux PostgreSQL/RustFS et restauration complète vérifiée
sur données fictives, ainsi que les validations terrain et de mise en service encore ouvertes.

### achievements

Schéma `achievements` (module `packages/achievements`, voir son
[README](../packages/achievements/README.md)) :

- `AchievementUnlock` (`unlocks`) : id, userId, achievementId (id du catalogue codé), tier (rang du
  palier, 0 pour un haut-fait simple), unlockedAt, seenAt (null : pas encore montré), rewardTxId
  (toujours null : récompenses fermées). Unique `(user_id, achievement_id, tier)` : un double
  déblocage est impossible, l'évaluation est rejouable. Index sur `achievement_id`.
- `AchievementCounter` (`counters`) : userId, key, value (bigint), updatedAt ; clé `(user_id, key)`.
  Compteurs que nul module ne garde (`morpion:abandons` ; PR 2 : événements du navigateur).
- `AchievementSeen` (`seen`) : userId, kind, item, firstAt ; clé `(user_id, kind, item)`. Choses
  « différentes » vues (animations, thèmes… en PR 2).
- `AchievementMeta` (`meta`) : key (clé), value (timestamptz). `tracking_start` = date de départ
  des hauts-faits et interrupteur : absente = éteints ; posée par le bouton admin « Démarrer les
  hauts-faits » (`now()`, `ON CONFLICT DO NOTHING`).

Migration `20261213120000_achievements` : ajout seul (schéma, tables et `tcg.card_history` vides,
plus la ligne `tracking_start`), aucune table existante modifiée, aucune donnée reprise.

Migration `20261214120000_achievements_remise_a_zero` : **supprime des données** (accord de
l'utilisateur du 14/12) : vide `achievements.unlocks`, `counters`, `seen`, `tcg.card_history` et
retire la ligne `tracking_start` (hauts-faits éteints). Aucun changement de schéma, aucune autre
table touchée (cartes possédées, boosters, ledger intacts).

### trois et agents

Décrits dans les README des jeux : [games/trois/README.md](../games/trois/README.md) (`games`,
`guesses`, `daily_words`) et [games/agents/README.md](../games/agents/README.md) (`games`, `clues`,
`guesses`, index unique partiel : une seule partie en cours par paire de joueurs). Pose JoJo :
[games/pose/README.md](../games/pose/README.md) (`rounds`). DOUZE :
[games/douze/README.md](../games/douze/README.md) (`rounds`, une ligne par épreuve jouée). Traîneau express :
[games/traineau/README.md](../games/traineau/README.md) (`runs`, une ligne par partie).

## Mécanismes clés

**`credit()` et `debit()`.** Tout se fait dans une seule transaction SQL :

1. créer le wallet s'il n'existe pas ;
2. le verrouiller avec `SELECT … FOR UPDATE` (crédit comme débit, pour que `balanceAfter` reste
   juste sous concurrence) ;
3. si la clé d'idempotence existe déjà, renvoyer la transaction d'origine, même si le solde a changé
   depuis ; une clé réutilisée pour un autre membre ou un autre montant lève
   `IdempotencyConflictError` ;
4. refuser l'opération si le solde deviendrait négatif (`InsufficientFundsError`) ou dépasserait
   `MAX_BALANCE` (1 000 000 000, `BalanceLimitError`, loin de la limite d'une colonne `integer`) ;
   l'admin voit un message d'erreur lisible dans le formulaire ;
5. `INSERT … ON CONFLICT (idempotency_key) DO NOTHING RETURNING`, qui couvre la même clé insérée en
   parallèle sur un autre wallet ;
6. mettre à jour le solde.

Ces étapes sont en SQL brut plutôt que de rattraper l'erreur Prisma P2002, car une erreur dans une
transaction Postgres annule toute la transaction.

Le trigger d'ajout seul bloque UPDATE et DELETE, pas TRUNCATE : les tests vident la base avec
TRUNCATE.

Pour l'instant, aucune app ne crédite de monnaie : seul l'admin le fait, avec un motif obligatoire.
Les hauts-faits non plus : leurs PotoCoins (`proposedCoins` du catalogue) ne sont qu'un barème
proposé, jamais crédité tant que `ACHIEVEMENT_COINS_ENABLED` vaut `false`
(`packages/achievements/src/rewards.ts`, aucun appel au ledger dans le module).

**Hauts-faits** (`packages/achievements`, PR 1 « socle », réservés aux admins).

- **Interrupteur** (14/12 : remis à zéro, « on active avec les cartes ») : éteint par défaut, c.-à-d.
  sans ligne `tracking_start` dans `achievements.meta`. Éteint : `evaluate` (et `evaluateSafely`)
  ne lit ni n'écrit rien, `bumpCounter` et `recordSeen` n'écrivent rien (0 / false),
  `recomputeAll` ne fait rien (0 membre), `listUnseenUnlocks` renvoie [] et `markUnlocksSeen` 0
  (aucun toast) ; la page « Mes hauts-faits » affiche « Hauts-faits pas encore démarrés : rien
  n'est compté pour l'instant. ». `recordCardGains` (tcg) continue d'écrire `card_history`, vidée
  à l'allumage.
  - Allumer : `/admin/hauts-faits`, carte « Interrupteur » (« Éteint (pas commencé) » ou « Allumé
    depuis le … »), bouton « Démarrer les hauts-faits », confirmation dans une fenêtre (« Les
    déblocages compteront à partir de maintenant. »). La server action admin
    `startAchievements({ confirm: true })` (`requireAdmin`, zod) appelle
    `startAchievementTracking()` qui, dans une transaction, vide `card_history`
    (`resetCardHistory` de `@app/tcg`) puis pose `tracking_start = now()` (`ON CONFLICT DO
NOTHING`). Déjà allumés : rien n'est vidé, la date ne change pas. « Recalculer pour tous » n'est
    proposé qu'une fois allumés ; les toasts de démonstration restent.
  - Éteindre : pas de bouton. Supprimer la ligne à la main (`DELETE FROM achievements.meta WHERE
key = 'tracking_start'`) ; les déblocages déjà enregistrés restent en base (non montrés en
    toast tant que c'est éteint). Remise à zéro complète : la migration du 14/12 en donne le SQL.

- Catalogue codé (`src/catalog.ts`, 169 hauts-faits, validé par zod au chargement), généré hors
  dépôt depuis le catalogue des idées (fichier « ne pas éditer ») ; le nom de marque y est un jeton
  (`{marque}`, `{monnaie}`, `{monnaies}`) remplacé par `BRAND`. 103 sont évalués côté serveur
  (`tracking: "server"`, une règle chacun dans `src/rules.ts`), 64 attendent des événements du
  navigateur (PR 2, `client`) et 2 restent en pause (`paused`, donnée absente).
- Rien de rétroactif, compteurs à zéro à l'allumage : seules les actions postérieures à
  `achievements.meta.tracking_start` comptent (aucune reprise d'historique). `bumpCounter` et
  `recordSeen` n'enregistrent rien avant cette date (ni sans elle) ; `readSeen` ne lit que les
  lignes `seen` datées de `since` ou après.
- Hauts-faits « à partir du lancement » (en pause jusqu'au 13/12, état actuel ou donnée non
  datée, redéfinis par l'utilisateur) :
  - `coins-solde` (Tirelire, paliers 50 à 25 000) : somme des crédits (montants positifs) du
    ledger datés de `since` ou après (`economy.statsFor().earned`), pas le solde ; tout déclencheur.
  - `coins-palindrome` (Solde miroir) : un solde d'au moins 3 chiffres palindrome atteint juste
    après une opération (crédit ou débit) datée de `since` ou après (`balance_after` du ledger,
    `palindromeBalance`) ; un solde actuel atteint avant ne compte pas ; tout déclencheur.
  - `avatar-phrase` (Le mot de la fin) : compteur `avatar-phrase` ≥ 1, incrémenté par la server
    action de la phrase (`trackAvatarPhrase`) quand la phrase enregistrée est non vide et différente
    de la précédente ; déclencheur `avatar`.
  - `cal-anniv` (Joyeux Potoversaire) : `now` ≥ `tracking_start` + 1 an (pas l'inscription) ;
    tout déclencheur (`anyTrigger`).
  - `idee-carte` (De l'idée à la carte) : une carte née d'une idée du membre (`tcg.cards.idea_id`
    parmi ses idées), créée depuis `since`, rangée dans un set, hors corbeille
    (`tcg.statsFor().cardsFromIdeas`). La date d'entrée dans le set n'existe pas : la création de
    la carte en tient lieu (une carte créée avant le lancement ne compte jamais). Évalué pour
    l'auteur après la création, l'enregistrement ou le rangement d'une carte dans un set par
    l'admin (`trackIdeaCards`) ; l'import JSON est rattrapé par « Recalculer pour tous ».
  - `sons-disque-raye` (Disque rayé) : plus grand compteur `victory-sound:<id du son>` ≥ 10.
    Chaque son de victoire tiré à l'ouverture d'un booster (`withVictorySounds`, joué au
    retournement) ajoute une écoute (`trackVictorySounds`) ; la réécoute dans le Potodex ne compte
    pas ; déclencheur `tcg`.
  - `abs-coffre-vide` (Courant d'air) : la page « Ma monnaie » (`/wallet`) affichée avec un solde à
    0 note `seen` (`wallet-empty` / `visit`, `trackWalletVisit`, jamais d'échec de la page) puis
    évalue (déclencheur `economy`, source `seen`).
- Toujours en pause (donnée absente) : `goty-proposition` (Lobbyiste) et `goty-seul` (Seul contre
  tous). GOTY Party n'a ni vote pour un jeu ni gagnant de catégorie : chaque participant révèle
  son propre jeu par rubrique ; propositions et votes (`goty.proposals`, `goty.votes`) portent sur
  les noms de rubriques.
- Statistiques : chaque module exporte `statsFor(userId, opts: { since, tx? })` (tcg, douze, pose,
  trois, morpion, agents, goty, economy, inventory, ideas, core), lit ses propres tables et ne
  compte que les lignes datées de `since` ou après ; `achievements` lit `tracking_start`, le passe
  en `since` et appelle ces fonctions sans lire leurs tables (`check:boundaries`).
- `evaluate(userId, trigger, opts?: { tx })` n'évalue que les hauts-faits liés au déclencheur (le
  module de l'action), insère les paliers atteints manquants (`createManyAndReturn`,
  `skipDuplicates`) et renvoie les nouveaux `UnlockView`. Une source en échec saute ses seuls
  hauts-faits. Sans `tracking_start` (éteints), rien n'est évalué. `recomputeAll()` rejoue tout
  pour tous les membres (idempotent), avec la même date de départ : une action antérieure ne
  débloque rien ; éteints, il ne fait rien.
- Branchement (`apps/web/lib/achievements.ts`, `trackAchievements`) : après chaque action serveur
  concernée (épreuve DOUZE, pose, essai TROIS, coup de Morpion ou abandon, coup d'Agents Doubles
  pour les deux joueurs, pronostic et pilotage GOTY, booster et ses sons de victoire, émeraude,
  avatar et phrase, idée, doublon marqué par l'admin, carte d'une idée rangée dans un set,
  ajustement de solde, « Ma monnaie » ouverte à 0), pour tous les membres concernés. Hors de la transaction
  de l'action (une app n'ouvre pas de transaction) et sans jamais la faire échouer
  (`evaluateSafely` : erreur journalisée) ; le recalcul admin rattrape un échec.
- Drapeau d'affichage : `achievementsVisible({ isAdmin })` (admin, ou `ACHIEVEMENTS_OPEN=1`),
  vérifié côté serveur par les server actions `app/actions/achievements.ts`
  (`getUnseenAchievements`, `markAchievementsSeen` ; pour l'admin `recomputeAchievementsForAll` et
  `startAchievements`). Un membre non admin ne reçoit rien ; ses déblocages sont enregistrés pour
  l'ouverture (une fois les hauts-faits allumés).
- Affichage, seulement si `achievementsVisible` est vrai (décidé dans le layout `(platform)`,
  côté serveur) :
  - Toast C « Le coffre » (`AchievementToaster` de `@app/achievements/ui`, styles
    `ui/achievements.css` importés par `globals.css`), monté par
    `components/AchievementToasterHost.tsx` dans le layout. À chaque navigation, l'hôte appelle
    `getUnseenAchievements` et met les déblocages en file ; chaque toast entré à l'écran est marqué
    vu (`markAchievementsSeen`). Un composant client peut aussi pousser les déblocages renvoyés par
    une action avec `pushAchievementToasts(unlocks)` ; sans toaster monté, rien ne s'affiche. File
    (`ui/toast-queue.ts`, fonctions pures) : 4 toasts au plus, empilés en bas à droite, le plus
    récent au-dessus, badge « +N en attente » au-delà, le suivant entre dès qu'une place se libère ;
    6 s chacun, entrées espacées de 0,35 s. Toast de 460 px (borné à la largeur de l'écran), icône
    88 px qui se lève dans un halo, nom en 22 px (il sort du flou pour un caché), « Palier k / n ·
    nom · RANG », gerbe de pièces, montant seulement si des pièces ont vraiment été créditées
    (jamais tant que les récompenses sont fermées). Calque `position: fixed`, `z-index` au-dessus de
    tout, `pointer-events: none` partout (clic à travers) ; `prefers-reduced-motion` : fondu simple.
  - Son (`ui/sound.ts`) : `public/sounds/achievements/vh-steam-succes.mp3` (son Steam choisi le
    30/11, 0,5 s), joué à l'entrée d'un toast au plus une fois toutes les 1,2 s, au volume du site
    (`effectiveVolume` de `@app/ui`, bouton du header) ×0,5, soit environ -6 dB sous les sons de
    victoire ; aucun son (ni chargement) si le volume est à 0.
  - `/hauts-faits` (« Mes hauts-faits », lien « Hauts-faits » du menu de gauche) : 404 si les
    hauts-faits ne sont pas visibles pour le membre. Total débloqué, « Compté à partir du … » (ou,
    éteints, le bandeau « Hauts-faits pas encore démarrés… »), 5 derniers déblocages
    (`recentUnlocks`), puis chaque haut-fait par catégorie (`getProgress`, `AchievementsView`) :
    icône (grisée si verrouillée, mystère et « ??? » avec l'indice pour un caché non débloqué), nom,
    condition, barre de paliers (3 / 5), prochain seuil, étiquettes
    « Bientôt » (`tracking: "client"`, PR 2) et « En pause » (`tracking: "paused"`), part des
    membres. PotoCoins gagnés : 0 tant que les récompenses sont fermées.
    - Derniers déblocages : chaque ligne est un bouton (`RecentUnlocks`, composant client) qui
      ouvre le détail dans la fenêtre du site (`Modal` de `@app/ui`, `<dialog>` : focus, Échap,
      clic dehors, bouton Fermer) : nom, condition, palier k / n et son nom (avec le seuil), date.
      Un caché débloqué y montre son vrai nom (`recentUnlockModels`, `RecentUnlockDetail`).
    - Recherche et filtre (`AchievementBrowser`, composant client, aucune requête serveur) :
      champ texte et menu « Catégorie » (« Toutes » + les catégories dans l'ordre du catalogue),
      « n résultats » (`role="status"`), message si aucun. Règles (`ui/filter.ts`, fonctions
      pures) : chaque mot doit se trouver dans le nom, la condition, la catégorie ou un nom de
      palier, sans casse ni accents (`normalizeSearch` : é → e, œ → oe). Les lignes sont mises en
      forme côté serveur (`achievementRow`) : un caché non débloqué n'y a que « ??? », son indice
      et sa catégorie (ni nom, ni condition, ni paliers), il n'est donc trouvable que par eux et son
      vrai nom ne part pas vers le navigateur.
  - `/admin/hauts-faits` (admins) : carte « Interrupteur » (voir plus haut), ouvert ou fermé,
    nombre de hauts-faits par état de suivi, déblocages et membres par haut-fait
    (`achievementAdminStats`) avec la même recherche et le même filtre (`AchievementTable` ;
    l'admin voit les cachés en clair, condition et paliers compris), bouton « Recalculer pour
    tous » une fois allumés (`recomputeAchievementsForAll`, résultat affiché) et toasts de
    démonstration (1, 4 ou 7, rien en base).

**Upload d'image (boîte à idées).**

Avant tout, le navigateur réencode l'image en WebP (2048 px de côté max, métadonnées EXIF
retirées), puis contrôle la taille. S'il ne sait pas encoder le WebP, il envoie l'original.

1. `POST /api/ideas/upload-url` : validation zod (jpeg, png ou webp, 3 Mo max).
2. Le serveur compte les demandes du membre sur l'heure glissante (au plus 30,
   `UPLOAD_RATE_LIMIT`, sous `pg_advisory_xact_lock` par membre ; au-delà, `UploadRateLimitError`
   → 429 « Trop d'images envoyées en une heure »), génère la clé `ideas/<uuid>.<ext>`, crée la
   ligne `IdeaUpload`, puis renvoie une URL PUT présignée valable 5 min, qui signe `ContentType`
   et `ContentLength`.
3. À la soumission de l'idée, **avant** d'ouvrir la transaction, le serveur vérifie que la clé a
   été émise pour ce membre et jamais utilisée, puis fait un `HeadObject` (l'objet existe-t-il, sa
   taille et son type sont-ils ceux annoncés ?). L'appel réseau au stockage reste ainsi hors
   verrou et hors du délai de 5 s de la transaction. Dans la transaction, la ligne `IdeaUpload`
   est verrouillée (`FOR UPDATE`), revérifiée puis marquée comme utilisée. Toute anomalie lève
   `InvalidImageError` et annule la soumission.
4. **Purge** : chaque demande d'URL supprime au passage jusqu'à 20 uploads jamais utilisés de plus
   de 24 h (`purgeStaleUploads` : ligne supprimée sous verrou, objet supprimé du stockage dans la
   même transaction, annulée et retentée plus tard si le stockage refuse). Une image envoyée puis
   abandonnée ne reste donc pas dans le bucket.

En base, on stocke la clé, jamais une URL. Le CORS du bucket n'autorise que le PUT et le GET depuis
l'origine de l'app (`pnpm storage:init` en local, dashboard R2 en prod). En local, `storage:init`
autorise aussi les ports 3000 à 3003 (un port par agent, même stockage local).

**Lecture d'image.** `GET /api/admin/ideas/[id]/image` exécute `requireAdmin()` puis redirige (302)
vers une URL GET présignée valable 5 min. Toute autre personne reçoit un 403.

**Boîte noire.**

- L'action de soumission renvoie seulement `{ ok: true }`.
- Aucune API de lecture n'est ouverte aux membres : `listIdeas`, `getIdea` et `getIdeaImageUrl`
  prennent le lecteur en premier argument et lèvent `ForbiddenError` s'il n'est pas admin, en plus
  des contrôles de l'app.
- Le seul événement d'activité émis est `ideas / idea_submitted`, avec un payload vide.
- Seule exception (décidée le 2026-10-25) : l'idée exemple du vote des designs de cartes
  (`SHOWCASE_IDEA_ID`). `getShowcaseIdea` et `getShowcaseImageUrl` la renvoient sans contrôle
  d'admin, et `/cartes` et `/api/cartes/exemple` (requireMember) l'affichent à tous les membres.
  Aucune autre idée n'est concernée.

**Limites d'envoi.**

- Idées : aucune limite, la plateforme est réservée au groupe.
- Demandes d'URL d'envoi d'image : 30 par membre et par heure glissante (voir « Upload d'image »),
  pour qu'un onglet qui boucle ou un script ne remplisse pas le bucket.

**Notifications.**

- Les admins reçoivent « Nouvelle idée reçue », sans aucun contenu.
- Un membre est notifié quand un admin le crédite ou le débite.

**Registre des apps** (`packages/core/src/apps/registry.ts`).

- Une entrée a la forme `{ id, name, icon, route, requiredRole, art?, artLetters? }`. `icon` est
  un nom déclaré dans l'union `AppIconName` (`registry.ts`) et associé à une icône lucide dans
  `ICONS` (`packages/core/ui/AppGrid.tsx`) : une nouvelle icône demande les deux. Elle sert aux
  apps sans illustration.
- Accueil (`apps/web/app/(platform)/page.tsx`, proposition K retenue le 2026-12-18) : les apps en
  tuiles fixes de 176 × 176 (`AppsParCategorie`, `apps/web/components/Accueil.tsx`), groupées par
  catégorie sans titre (`APP_CATEGORIES` : DAILY = TROIS, DOUZE, Pose ; VERSUS = Agents Doubles,
  Morpion ; puis le reste), groupes côte à côte ; une app sans catégorie va à la fin du dernier
  groupe (`groupApps`, testé), le vote des designs de cartes n'y est plus (`HIDDEN_ON_HOME`,
  toujours ouvert par `/cartes`). Dessous, la place entière à sa taille normale (au moins
  31 rem : la scène dessine ses arbres du bas à partir de 400 px). Les icônes lucide des apps
  sans illustration sont aussi dans `ICONS` de `Accueil.tsx`.
- Grille `AppGrid` (classe `.app-grid` de `packages/ui/theme.css`, plus utilisée par l'accueil) : calcul en CSS (container queries + `round()`) du nombre de tuiles d'au moins 10 rem qui tiennent dans le bloc, puis des lignes équilibrées (9 apps : 5 + 4, jamais 8 + 1) ; les tuiles remplissent la largeur, 18 rem au plus, 3 colonnes sur téléphone.
- `art` (facultatif) : chemin d'une illustration carrée de `apps/web/public/apps/`, qui remplit
  toute la tuile à la place de l'icône et du nom (le nom reste l'`aria-label` du lien). Toutes les
  apps actuelles en ont une (`apps/<id>.webp`, 480 px, recadrées sur leur cadre néon : même
  mascotte, titre et sous-titre de l'app). Une illustration remplacée prend un nouveau nom
  (`trois-2.webp`) : `public/apps/` est gardé un jour par le navigateur, l'ancienne image
  resterait affichée sous le même nom. Au survol, styles `.app-art*` de `theme.css` : la tuile
  se penche et grossit, un cadre en dégradé conique tourne autour, l'image zoome et s'éclaire,
  une lueur pulse et le reflet `.shine` balaie. Cadre et lueur aux couleurs de Wordle dans les
  thèmes de base (Classique, Fantasy, RGB), à celles du thème (`--accent`, `--arcane`) dans JoJo,
  One Piece et Apothicaire.
- `artLetters` (facultatif) : lettres en cases façon Wordle qui jaillissent des coins de la tuile
  illustrée au survol puis flottent (styles prévus pour trois lettres). Seule TROIS en a
  (« OUI »), toujours aux couleurs de Wordle.
- Taille des tuiles : 6,5 rem sur mobile, 7,5 rem à partir de `sm`, et à partir de `xl`
  (1280 px) jusqu'à 13,125 rem (175 %, icônes, noms et lettres agrandis), réduite juste assez
  pour que toutes les apps visibles tiennent sur une ligne (`--n` = nombre d'apps, largeur lue
  en `cqw` sur le conteneur de la grille) : 210 px pour les membres sur un écran 1920 px, un peu
  moins pour les admins qui ont une tuile de plus. La grille réserve deux rangées (une seule en
  `xl`) pour que la place ne bouge pas quand une app s'ajoute.
- Toutes les tuiles ont le même arrondi (`rounded-xl`, `1.25rem` en `xl`) dans tous les thèmes :
  le `--radius` des thèmes JoJo, One Piece et Apothicaire les rendait presque carrées.
- Une tuile n'est visible que si l'utilisateur a le rôle requis.
- Tuiles actuelles, dans l'ordre : « GOTY Party » (si `GOTY_ENABLED`), « TROIS », « Agents
  Doubles », « Pose JoJo », « DOUZE », « Morpion », « Boîte à idées », « Vote design des cartes » (membres), puis
  « Administration » (admins).
- Le fil d'Ariane prend le nom des apps dans ce registre (`components/Breadcrumb.tsx`, composant
  serveur) ; seule exception, le libellé plus court « Design des cartes » pour `/cartes`.

**Thèmes.** Tout le style passe par `packages/ui/theme.css` : couleurs, police des titres, dégradés et
décors.

- Un thème est un bloc `[data-theme="…"]` de variables CSS, déclaré aussi dans
  `packages/ui/src/themes.ts`. Six thèmes : **Classique**, le thème par défaut (bleu sobre, sans
  décors), **Fantasy** (or, pourpre, cadres ornés, braises, titres en Cinzel), **RGB** (néon gaming :
  la teinte de l'accent tourne en continu via une propriété CSS animée, cadres à bordure arc-en-ciel,
  boucle de watercooling animée en fond, titres en Orbitron), **JoJo** (Stardust Crusaders : nuit
  indigo, or et violet, cadres encrés façon case de manga avec étoiles Joestar, titres en Anton ;
  petits textes en capitales pleines pour rester lisibles) et **One Piece** (la Grand Line de
  nuit : bleu nuit de la mer, jaune du chapeau de paille, rouge de Luffy ; cadres translucides
  bordés comme une carte marine ancienne, trait or et graduation entre deux filets, Jolly Roger
  de l'équipage au coin ; titres en Luckiest Guy cerclés de brun comme le logo de la série) et
  **Apothicaire** (Les Carnets de l'apothicaire : le Palais intérieur de nuit, jade profond, or
  impérial, laque vermillon ; cadres de laque rouge filetés d'or, tissés en filigrane du brocart du
  site officiel de l'anime (`brocade.webp`, une tuile de 12 Ko), avec ses coins en frise
  géométrique 回紋 (`corner-*.svg`) ; titres en Zen Old Mincho).
- Les décors s'activent par variables (`--ornaments`, `--embers`, `--ambient`, `--fans`, `--jojo`,
  `--onepiece`, `--apothicaire`) :
  un thème sobre les coupe sans toucher aux composants. Décor JoJo (`JojoDecor`) : trame, rayons
  qui partent de DIO (un carré centré sur lui, qui tourne sans jamais montrer de bord : son
  demi-côté est la distance au coin d'écran le plus loin, `hypot()`, et rien de plus, pour ménager
  la mémoire graphique), portraits pixel art du jeu de Capcom (`public/jojo/portrait-*.webp` :
  Jotaro, Star Platinum, DIO, The World), « ゴゴ » animés qui montent (`menacing-gogo-strip.webp`),
  étoiles, et en bas DIO en attente (`dio-idle-strip.webp`) face à Jotaro qui prend la pose
  (`jotaro-pose.webp`).
  Le cadre du compte devient la **fiche de Stand** du membre (`StandCard` de `@app/ui`, rendue
  pour tous les thèmes, affichée par celui-ci seulement, à la place de `theme-identity`) : le nom
  de son Stand, jeu de mots sur son pseudo calqué sur un vrai Stand des parties 3 à 6 (108 noms ;
  un clic en tire un autre au hasard, gardé sur l'appareil, `StandName` ; les 7 émeraudes
  débloquent les deux Requiem), « Manieur », son avatar dans une aura, et l'hexagone des six
  capacités notées de A à E d'après ses vraies données (calculées par le layout ; fiche compacte
  depuis le 2026-12-18 : deux colonnes, bouton STAND, nom et manieur à gauche, hexagone de 128 px
  à droite, `.jojo-stand*` en fin de `packages/ui/theme.css`) : Puissance =
  solde, Vitesse = essais moyens à TROIS, Portée = parties d'Agents Doubles (`countGames`),
  Endurance = plus longue série TROIS, Précision = journées TROIS parfaites (`getStats` de
  `@app/trois`), Potentiel = émeraudes ; un clic sur une capacité ouvre une bulle qui l'explique.
  Son bouton « STAND » invoque Star Platinum.
  **Effets JoJo** (`apps/web/components/JojoFx.tsx`, composant client monté par le layout racine,
  actif seulement avec ce thème) : Star Platinum invoqué flotte près de la souris (gardé sur
  l'appareil, sons d'apparition et de disparition) ; clic maintenu dans le vide : rafale « ORA ORA »
  sur le thème de Jotaro. Les dégâts (`apps/web/components/jojoDamage.ts`) : la case que frappent
  ses poings tremble tout entière, sans jamais sortir de la zone qui la contient (aucune barre de
  défilement n'apparaît ; la colonne de gauche a 6 px de marge intérieure pour ça), et se fissure
  petit à petit (fêlures en étoile tirées au hasard, en SVG dans la case, de plus en plus grandes,
  serrées et fréquentes à mesure qu'elle s'use, et elle tremble de plus en plus fort). Une
  **fissure principale** part du premier coup, ramené vers le centre de la case (surtout dans une
  grande case), et grandit comme une vitre qui prend coup sur coup : par à-coups (la tension monte,
  puis elle bondit d'un coup, dessinée en une centaine de millisecondes, à angles vifs, par
  segments très inégaux, avec des ramifications, et la case accuse le coup). Au début, 1 à 3
  rayons dans des directions au hasard, qui grandissent vite (les bords vers 55 % de l'usure) ;
  puis d'autres rayonnent du même point, chacun dans le plus grand trou entre les autres, jusqu'à
  une douzaine (14 dans une grande case) qui partent dans tous les sens et touchent tous les bords
  vers 90 % ; et des cercles de fissures brisés et incomplets relient les rayons voisins, de plus
  en plus loin du point d'impact : juste avant le bris, la toile de verre brisé couvre toute la
  case. Une étoile s'élargit autour du point de départ. Chaque bond craque (début de bris de verre, `public/audio/jojo-glass-crack.mp3`, de plus
  en plus fort, hauteur au hasard), fait sauter des éclats de verre au bout de la fissure et lâche
  parfois un « ピキッ ». On arrête de la frapper : tout s'estompe en 1,5 s. On s'acharne jusqu'au
  bout (100 coups, environ 8,5 s de rafale sur la même case) : elle **vole en éclats** le long de
  cette fissure (« ガシャーン », verre brisé `public/audio/jojo-glass.mp3`) : elle est masquée, et
  ses morceaux, découpés en secteurs entre les rayons de la fissure (prolongées jusqu'aux bords),
  puis recoupés en éclats de tailles très différentes (`clip-path`, une trentaine, une quinzaine
  dans une grande case), chacun avec son reflet, partent chacun de son côté, à leur vitesse et à
  leur moment, en tournoyant (en 2D, un écrasement sur un axe imite le verre qui pivote), avec de
  la poussière de verre, puis retombent et disparaissent. Chaque éclat emporte une copie de la case
  (texte, avatars, fêlures compris). Pour rester fluide : les copies sont allégées (ni ombres, ni
  filtres, ni animations) ; dans chacune, ce qui tombe entièrement hors de son morceau est mis en
  sommeil (`content-visibility: hidden`, à sa taille : rien à styler, mettre en page ni dessiner) ;
  les fêlures (des centaines de traits SVG) sont peintes une fois dans un canvas dont chaque éclat
  recopie sa part ; chaque éclat a la taille de son morceau, pas celle de toute la case. Une case ne tremble qu'une fois à la fois (deux
  tremblements additionnés la feraient déborder), sans sortir de la place qu'elle a ; et tant
  qu'elle tremble, la zone qui la contient (la colonne de gauche…) a son défilement coupé sur les
  axes où rien ne débordait : aucune barre de défilement n'apparaît. Les éléments marqués `data-ora` encaissent : Sonic perd ses
  anneaux, les coups rebondissent sur Luffy (« 効かねェな… ゴムだから »), la steel ball tourne, les
  boutons du header valsent. La **mascotte** (tout élément `data-ora="mascot"` affiché ; aucun
  depuis le retrait de la mascotte flottante, le code reste prêt) encaisse une dizaine de secondes (118 coups), et quand
  les poings sont sur elle (à 24 px près), ils ne frappent rien d'autre. Thème réservé aux adultes
  du groupe, la violence est assumée : le sang gicle à chaque coup, de plus en plus, elle crie
  (« グハッ », « ゴフッ »…), et des blessures de plus en plus graves se posent sur son image,
  placées d'après ses repères (yeux derrière les lunettes, nez, bouche : `.mascot-hurt-*` de
  `globals.css`) : bleus, nez qui saigne, arcade ouverte, œil au beurre noir, verre de lunettes
  fendu, lèvre fendue, joue enflée, entaille, larmes, étoiles, visage couvert de sang ; sa couronne
  s'en va, ses yeux se ferment, puis elle est envoyée s'écraser sur le bord de l'écran, qui se
  fissure et se couvre de sang, et une dent s'envole ; elle y reste incrustée. Une fois la rafale
  finie (0,7 s après), **Crazy Diamond** (le Stand de Josuke, rendu officiel du jeu All Star Battle :
  `public/jojo/crazy-diamond.webp`, halo rose cuit dans l'image) répare tout : il sort, le son de la
  réparation (`public/audio/jojo-cd-restore.mp3`, 3 s, remonté de 12 dB, devant) et celui de ses
  coups (`jojo-dora-rush.mp3`, voix de Josuke dans l'anime, à moitié du volume) partent ensemble et
  il frappe (« DORA »), et dans le même temps tout se rembobine (les morceaux refont leur chute à
  l'envers et se recollent, la mascotte revole à sa place, ses blessures s'effacent, sa couronne
  revient, le sang disparaît), jusqu'à être comme neuf à la fin du son ; puis « ドラァ ! » et
  « グレート ! ». Il attend la fin d'un arrêt du temps ; quitter le thème remet tout en place d'un
  coup ; près de DIO, il sort The World
  qui répond en « MUDA MUDA ». Secret : pendant ZA WARUDO, un clic sur DIO lâche le rouleau
  compresseur dans le temps arrêté (`ROAD_ROLLER_EVENT`) ; 5 s de rafale le renvoient, sinon « To
  Be Continued ». Clic sur Jotaro : « Yare yare daze » ; sur DIO : « WRYYY ». Sprites du jeu de
  Capcom en bandes animées en `steps()` (`public/jojo/*-strip.webp`, WebP sans perte ; le rouleau
  en grille 11 × 4, `dio-road-roller-grid.webp`, une bande de 44 images dépassant la taille de
  texture des cartes graphiques), voix et musiques (`public/audio/jojo-*.mp3`, tirés de vidéos du
  jeu et de l'anime) ; sprites et bruitages sont préchargés et décodés dès que le thème est
  affiché, le thème de Jotaro (1,4 Mo) se lit en flux à la première rafale ; pendant une rafale,
  ORA, MUDA et le thème suivent le bouton volume du header en direct (`onVolumeChange`). Star Platinum suit la
  souris dans une boucle `requestAnimationFrame` qui ne tourne que pendant qu'il la rattrape (rien
  sans Stand ni hors du thème), déplacé par `translate`. Sécurités : une rafale
  s'arrête si l'onglet passe en arrière-plan ou si le clic est relâché hors de la fenêtre (pas de limite de durée) ; le thème de Jotaro reprend là où la rafale précédente l'a laissé ; rien pendant l'arrêt du temps,
  sauf le rouleau (la couche `.jojo-fx` échappe au gel, comme Star Platinum).
  Décor One Piece (`OnePieceDecor`) : la carte du monde (Red Line, Grand Line, les quatre
  Blues : `public/onepiece/world-map-night.webp`) en fond, rendue en luminosité seulement sur le
  bleu de la nuit (une vieille carte marine), qui dérive très lentement ; ce rendu (luminosité,
  assombrissement, contraste, moitié d'opacité sur le fond `#0b1d33`) est cuit dans l'image, au
  lieu d'un `mix-blend-mode` et de filtres recalculés à chaque image ; Gear 5 qui rit en haut, devant
  les rayons du soleil de Nika, Zoro et Luffy en bas (`portrait-*.webp`, illustrations
  officielles détourées), en grand et à peine visibles ; des « ドン!! » de manga. De temps en
  temps (35 à 80 s), le **Haki des rois** (`OnePieceHaki`, composant client) : des éclairs noirs
  cerclés de rouge, tirés au hasard (déplacement des milieux, avec ramifications), crépitent
  depuis les bords dans un voile sombre ; seulement avec ce thème, onglet visible, temps qui
  s'écoule, jamais si l'appareil demande moins d'animations.
  Le cadre du compte devient l'**avis de recherche** du membre (`WantedPoster` de `@app/ui`, rendu
  par le layout de la plateforme pour tous les thèmes, affiché par celui-ci seulement) : une vraie
  affiche vierge « WANTED / DEAD OR ALIVE / MARINE » (`wanted-blank.webp`, fenêtre de la photo
  transparente, en `loading="lazy"` : masquée, elle ne se télécharge pas hors du thème), la photo de profil sous la fenêtre, le nom et la prime écrits en Abril Fatface
  (`--font-wanted-face`), la prime étant le solde du membre (« 1,500- », à l'anglaise comme sur
  les affiches) ; le chapeau de paille (`straw-hat.webp`) est accroché au coin. Il remplace alors
  la ligne du profil et le solde, marqués `theme-identity` (`AccountPanel`) et `theme-balance`
  (layout). Les images viennent du web (wiki One Piece, illustrations officielles, carte du
  monde d'un fan), réduites en WebP.
  **Performance des thèmes JoJo et One Piece** (mêmes règles que l'Apothicaire) : animations en
  `transform` et `opacity` seulement. Pas de `backdrop-filter` sur les cadres (le décor bouge
  derrière : flou recalculé à chaque image), donc un fond un peu plus opaque. Pas d'ombre floue
  sur les grands portraits qui rebondissent. Les planches de sprites (décor et effets JoJo, classe
  `jojo-strip` de `theme.css`) glissent par `transform` dans la fenêtre de l'élément (`::before`
  de `--frames` images de large, `--strip`, `--strip-time`) au lieu de `background-position`,
  qui repeint à chaque image ; seul le rouleau compresseur, en grille, garde `background-position`.
  L'aura de la fiche de Stand passe d'un halo fixe à l'autre en opacité au lieu d'animer une
  ombre floue.
  Décor Apothicaire (`ApothicaireDecor`) : le Palais intérieur de nuit sous la Voie lactée, avec
  la danse du « fantôme » sur le rempart (`palace-night.webp`), la pleine lune de l'anime
  (`moon.webp`, découpée dans le visuel officiel de la nuit à la fenêtre à treillis), des nuages
  qui passent, des lanternes rouges qui se balancent (`lantern.webp` : la lanterne de la
  couverture française du manga, détourée et rendue symétrique), des pétales de prunier, les noms de poisons et de
  remèdes du carnet de Mao Mao (附子, 曼陀羅華, 毒…) écrits à la verticale qui montent ; Gyokuyou
  et Lihua en grand, à peine visibles, et en bas à droite Mao Mao et Jinshi en pied
  (`*-stand.webp`). Images dans `public/apothicaire/` : visuels officiels de l'anime (site
  officiel, PV et fonds d'écran), réduits en WebP (environ 250 Ko au chargement du thème ; vidéos
  et voix seulement au clic). Pour rester léger, rien n'y oblige à redessiner à chaque image :
  animations en `transform` et `opacity` seulement (le halo de la lune est un calque dont seule
  l'opacité change), pas de flou animé, teinte du fond cuite dans l'image, et pas de
  `backdrop-filter` sur les cadres (il serait recalculé à chaque image avec les pétales qui
  passent derrière).
  Le cadre du compte devient le **registre du Palais intérieur** (`PalaceRecord` de `@app/ui`,
  rendu pour tous les thèmes, affiché par celui-ci seulement, à la place de `theme-identity` et
  `theme-balance`) : papier ivoire à treillis du site officiel (`paper.webp`) et bandeau de laque « 後宮 Registre du Palais », le rang du
  membre au palais (下女 Servante, 侍女 Dame de compagnie à 10 points, 女官 Dame du palais à 30,
  中級妃 Concubine de rang moyen à 75, 上級妃 Concubine de haut rang à 150 ; points = mots trouvés
  à TROIS + parties d'Agents Doubles), son nom, un sceau vermillon à son initiale, trois chiffres
  (poisons goûtés = mots trouvés à TROIS, remèdes préparés = parties d'Agents Doubles, taels
  d'argent = solde) et la barre de jade jusqu'au rang suivant.
  **Effets Apothicaire** (`apps/web/components/ApothicaireFx.tsx`, layout racine, actif seulement
  avec ce thème) : un clic sur un personnage du décor ouvre au-dessus de lui une vignette de
  l'anime (GIF converti en MP4 sans son, `public/apothicaire/*.mp4` et leur image d'attente
  `*.jpg`) avec la réplique en japonais, sa traduction et la voix d'Aoi Yuuki
  (`public/audio/apothicaire-*.mp3`, extraits officiels Crunchyroll et d'une compilation). Mao
  Mao : une de ses extases devant un poison (« これ…毒です », « ああ…この苦みが… », le fugu, les
  serpents), jamais deux fois de suite la même ; Jinshi : il scintille (étincelles kirakira), puis
  Mao Mao le regarde comme une limace (« はあ ») ; la lune : 毛毛, le chat. Secret : taper
  « poison » hors d'un champ ouvre la grande extase au centre, sur son monologue du fugu (clic
  pour fermer). Le clic est écouté en phase de capture (le jeu TROIS arrête la propagation) ;
  la voix s'arrête si l'onglet passe en arrière-plan.
- Passer au thème JoJo, ou cliquer de nouveau dessus dans le sélecteur, déclenche **ZA WARUDO**
  (`apps/web/components/ZaWarudo.tsx`, `zaWarudo()` de `@app/ui`) : la voix
  (`public/audio/za-warudo.mp3`), une onde qui inverse les couleurs, puis la page figée et délavée
  (« 時よ止まれ ! »), puis la reprise (`time-resume.mp3`, onde inverse). En passant au thème, le
  temps repart seul à la fin de la réplique (4,5 s) ; en cliquant de nouveau sur le thème déjà
  actif (`zaWarudo({ hold: true })`), il reste arrêté jusqu'à un clic ou Échap. Un clic écourte
  toujours l'arrêt. Pendant l'arrêt, tout s'arrête vraiment : les animations CSS (classe `time-stop`), les
  animations Web et transitions en cours (`document.getAnimations()`, mises en pause puis
  relancées), les animations en JavaScript, qui lisent l'horloge commune `timeNow()`
  (`packages/ui/src/timeStop.ts`) que `stopTime()` fige (Sonic, Luffy, La Place, sprites
  d'avatar, confettis de TROIS…) ; les sons en cours sont mis en pause puis reprennent
  (`trackMedia()`), la musique en Web Audio de Super Sonic aussi (`onTimeStop`).
- Passer au thème One Piece déclenche **ドン!!** (`apps/web/components/Don.tsx`, `don()` de
  `@app/ui`) : le vrai bruitage « ドン!! » de l'anime (un coup de taiko qui résonne,
  `public/audio/onepiece-don.mp3`, préchargé au montage), un flash, des lignes de vitesse de
  manga qui convergent vers le centre, « ドン!! » qui tombe de haut, s'écrase et tremble sous le
  choc, et Luffy en Gear 5 qui surgit derrière en riant, rebondit comme du caoutchouc dans une
  couronne de nuages de vapeur (1,9 s).
- Passer au thème Apothicaire ouvre le **rouleau du titre** (`apps/web/components/
ApothicaireOpening.tsx`, `apothicaire()` de `@app/ui`) : la page s'assombrit sous une pluie de
  pétales, un rouleau horizontal se déroule depuis le centre (tringles laquées qui s'écartent,
  papier découvert par un `clip-path`), 「薬屋のひとりごと」 s'écrit à l'encre caractère par
  caractère, Mao Mao apparaît et le sceau 「猫猫」 s'imprime, sur les premières mesures de
  l'opening « Hana ni Natte » (`apothicaire-opening.mp3`, 7,5 s avec fondu). Un clic ferme ;
  la musique s'éteint en fondu, et s'arrête si l'onglet passe en arrière-plan.
- Le choix se fait avec le bouton palette du header (`ThemeSwitcher`). Il est mémorisé par appareil
  dans le cookie `theme`, que le layout racine lit pour poser `data-theme` dès le rendu serveur, sans
  flash.
- Les animations (apparitions en cascade, reflets, cloche, braises) sont coupées si l'appareil demande
  moins d'animations.
- Les jeux gardent leur propre style pour l'instant (TROIS, Agents Doubles, Pose JoJo, cartes du vote) : une
  feuille CSS par jeu (`games/*/ui/*.css`), importée dans `apps/web/app/globals.css`.
- Firefox dessine les curseurs (`input type="range"`, volume…) à sa façon, même avec
  `accent-color` : `globals.css` les redessine avec ses pseudo-éléments `::-moz-range-*` comme
  sous Chrome (rail fin, partie remplie et bouton à la couleur du thème). Firefox ne rétrécit pas
  non plus un curseur sous sa largeur naturelle (~190 px) : dans une ligne flex, il porte
  `min-w-0`, sinon il dépasse de son cadre (fenêtre du volume).

**Header** (`packages/core/ui/Header.tsx`, boutons passés par `(platform)/layout.tsx`). De gauche à
droite : Sonic, Luffy, la boule musicale, nouveautés, thème, cloche, volume, menu du profil.

- Nouveautés (`components/PatchNotes.tsx`, juste à gauche du thème) : le bouton ouvre la liste des
  mises à jour du site, la plus récente en haut (date, titre, puces). Données dans
  `apps/web/content/patch-notes.ts`, une entrée par jour, validées par zod au chargement côté
  serveur (`parsePatchNotes` : date AAAA-MM-JJ, au moins une ligne, pas deux entrées le même jour).
  Chaque ligne a sa visibilité : texte simple pour tous, `{ text, admin: true }` pour les admins
  seulement. Le layout (serveur) passe au bouton `notesFor(PATCH_NOTES, isAdmin)` : un non-admin
  ne reçoit aucune ligne admin, ni une entrée qui n'aurait que des lignes admin (titre de
  remplacement `publicTitle` si le titre en parle) ; rien d'admin dans le HTML ni les données du
  navigateur. La pastille suit la dernière entrée visible par le compte (`latestPatchNote`) : une
  nouveauté admin ne l'allume pas chez un non-admin. Une pastille reste tant que la dernière entrée n'a pas été ouverte sur
  l'appareil (`localStorage`, clé `potopia-patch-notes-vu` = date de la dernière lue), lue par
  `useSyncExternalStore` (aucune pastille au rendu serveur, puis celle du navigateur ; suit aussi les
  autres onglets). Fermeture : clic à côté, Échap ou le bouton.

- Sonic (`apps/web/components/SonicRun.tsx`, masqué sous 1024 px), Luffy
  (`components/LuffyRun.tsx`, masqué sous 640 px) et la boule (`components/SpinOrb.tsx`) lancent
  une animation et une musique en boucle au clic, et se mettent en pause au second. Au repos, la
  boule (46 px) rebondit régulièrement sur place (toutes les 3 s environ) : elle descend toucher le
  liseré, s'écrase, rebondit sans sortir de l'écran, avec des étincelles dorées et un reflet au
  contact.
- Sonic : planches en pixel art à l'échelle 1 dans `public/sonic/` (attente, marche, course, sprint,
  puis transformation, course, vol et attente de Super Sonic), tirées de gifs de sources
  différentes, ramenées à la même taille de pixel et aux mêmes couleurs. À l'arrêt il attend (la
  pause du gif d'origine allongée) ; au clic, musique `public/audio/sonic.mp3` (silences de début
  et de fin coupés, pour boucler sans trou) : il marche, accélère, court, pique des sprints de 4,5
  à 7 s, avec de petits traits de vitesse dans son bleu. Traînée en tirets sur le liseré, à la couleur du thème, dont les tirets défilent à sa
  vitesse. Les 7 Émeraudes du Chaos trouvées et leur pouvoir libéré (`superSonic`, voir
  Inventaire), le clic le transforme en Super Sonic : transformation (~1,7 s), départ en
  trottinant puis sprint bien plus rapide que Sonic (4,5 s en tout), puis il s'envole. Traînée
  toujours dorée quel que soit le thème, de plus en plus longue (vol : ~600 px, le double du
  sprint), avec images rémanentes et lignes de vitesse quand il fonce. Sa musique
  (`public/audio/super-sonic.mp3`, morceau d'origine) boucle sans blanc ni fondu grâce à
  `components/loopTrack.ts` (Web Audio, trois tours exacts du thème de 19,69 s). Une fois transformé, il le reste (mémorisé sur
  l'appareil) : son attente devient celle de Super Sonic (`sonic-ss-idle.png`), en lévitation
  au-dessus du liseré, et les clics suivants sautent la transformation.
- Combo Luffy + steel ball (`components/LuffyCombo.tsx`, état partagé dans
  `components/headerStage.ts`) : si la boule tourne et qu'on clique sur le fruit, Luffy sort du
  fruit en courant sur place (`public/luffy/luffy-run-sheet.webp`) puis file vers la gauche. La
  boule se charge dans sa case pendant que sa musique s'éteint (0,9 s), en jaillit dans un éclair
  et le poursuit en roulant sur le liseré (rotation = distance / rayon, dans le sens du
  mouvement). Aux bords, elle freine, s'écrase, soulève un peu de poussière et repart en
  accélérant ; Luffy fait demi-tour en sautant et c'est lui qui la poursuit. Le générique de One
  Piece (`public/audio/one-piece.mp3`, 128 kbit/s) arrive ensuite en fondu. Pendant le combo, la case de la
  boule montre un bouton stop ; à l'arrêt, tout s'efface en 0,6 s et chacun regagne sa case. Le
  calque ne déborde jamais du header (pas de barre de défilement).
- Notification de test : « M'envoyer une notification de test » en bas de la liste de la cloche
  (server action `sendTestNotification`, réservée aux admins, `lib/notifications.ts`).
- Luffy : à l'arrêt, son fruit du démon flotte au-dessus du liseré (`public/luffy/devil-fruit.png`,
  pixel art 24 × 33, étoiles de l'image d'origine retirées) avec quelques étincelles qui
  s'allument au hasard. Au clic, le fruit tremble, éclate en lumière et Luffy en sort en
  rebondissant ; en pause, l'inverse (animations `luffy-*` de `app/globals.css`).
- Luffy en action : planche de 25 frames à fond transparent (`public/luffy/luffy-sheet.webp`,
  tirée du gif d'origine ; WebP qualité 90, affichée réduite à 38 %), musique
  `public/audio/luffy.mp3` (128 kbit/s, sans pochette intégrée). Le sol du gif est retiré : c'est le liseré
  doré du header qui se creuse et se bombe quand il rebondit (profils par frame dans
  `components/luffyGround.ts`, déformation exagérée ×2,5, Luffy décalé pour suivre la ligne, qui
  s'allume quand elle se tend). Le liseré du header accepte une trouée, `--line-gap-from` /
  `--line-gap-to` (px depuis son bord gauche) posées sur le `<header>` ; Luffy y redessine le
  liseré en SVG, déformé, avec le même dégradé.

**To Be Continued** (`apps/web/components/ToBeContinued.tsx`, monté dans le layout racine).
`toBeContinued()` de `@app/ui` le déclenche : un mot raté à TROIS (mode test compris), une mission perdue
sous les yeux du joueur à Agents Doubles. Dès la défaite, la page se fige en sépia
(`html.tbc-freeze`, animations en pause, sauf dans la fenêtre du jeu) et la flèche « To Be
Continued » (`public/jojo/to-be-continued.webp`) glisse toujours en bas à gauche, sa pointe
juste à droite de la colonne de gauche (« Activité récente », marquée `data-fx-side` dans
`(platform)/layout.tsx`), raccourcie pour ne pas déborder sur la fenêtre du jeu
(`data-fx-anchor`) ; sans cette colonne (mobile), contre le bord gauche. Sur Roundabout
(`public/audio/roundabout.mp3`, 6,4 s découpées à la main, à 45 % du volume du site, fondu de
0,9 s sur la fin). Rien ne bloque : les clics traversent, on enchaîne sur le mot suivant. Échap
écourte. L'effet se coupe pour de bon dans les paramètres (voir ci-dessous) : `toBeContinued()`
ne fait alors plus rien.

**Effets à côté du jeu** (`apps/web/components/besideGame.ts`). Mao Mao, qui surgit en cours de
partie, se place à côté de la fenêtre du jeu ouvert, jamais dessus : la fenêtre est marquée
`data-fx-anchor` (celle de TROIS, `games/trois/ui/App.tsx`), et `besideGame(largeur voulue,
minimale, débord)` la mesure au moment de l'effet. À droite de la fenêtre quand la place y est,
sinon à sa gauche (sur le podium), la largeur réduite à la place libre ; sans la place (petit
écran), l'effet garde sa position par défaut.

**Mao Mao** (Les Carnets de l'apothicaire, `apps/web/components/MaoMao.tsx`, layout racine), à
TROIS (`maoMao()` / `maoMaoSoon()` de `@app/ui`, appelés par `maoReact` de `games/trois/ui/Game.tsx`,
mode test compris). Au 3e essai raté de suite sur un mot, elle juge : à droite de la fenêtre de
TROIS (`besideGame`, voir ci-dessus ; à sa gauche quand la place manque), sous quelques pétales de prunier, un rouleau suspendu
glisse et se déroule (tringles laquées, brocart), avec son regard
qui s'assombrit, main sur la bouche (`public/apothicaire/mao-judge.mp4`), une réplique tirée au
hasard (clins d'œil à l'anime) et un sceau vermillon « 三連続 » (trois de suite) qui s'imprime. À
l'avant-dernier essai, son dégoût, cachée derrière sa manche (`mao-disgust.mp4`, « 五連続 »). Le
mot enfin trouvé après au moins 3 ratés : elle surgit, détourée (`mao-smug.webp`), du bas de
l'écran à côté de la fenêtre du jeu, avec un sourire narquois. Une vraie phrase de guzheng tirée de la BO de l'anime pour chaque
humeur (`public/audio/maomao/guzheng-judge|disgust|smug.mp3`, préchargées avec les vidéos), au
volume du site ; elle se tait (l'image reste) si « To Be Continued » vient de se lancer, pour ne pas
couvrir Roundabout. Les vidéos se chargent au 2e raté. Rien ne bloque le jeu :
pas de voile sur la page, les clics traversent le rouleau (`pointer-events: none`, on continue de
taper au clavier ou sur les lettres à l'écran) et il repart seul au bout de 4 s, sans clic ; le
mot perdu garde « To Be Continued ». L'effet se coupe dans les paramètres. Images et vidéos fournies par les
membres (extraits de l'anime) ; Mao Mao détourée avec rembg (modèle isnet-anime), hors du dépôt.

**Paramètres** (`/parametres`, entrée « Paramètres » du menu de l'avatar du header,
`ProfileMenu`). Réglages du membre, gardés sur l'appareil (`localStorage`) :
`apps/web/components/SettingsView.tsx`. Réglages : « To Be Continued » quand on perd
(`useToBeContinuedDisabled` / `setToBeContinuedDisabled` de `@app/ui`, clé
`potopia:to-be-continued-disabled`), Mao Mao à TROIS (`useMaoMaoDisabled` / `setMaoMaoDisabled`,
clé `potopia:mao-mao-disabled`).

**Images préchargées** (`preloadImages` / `imagesReady` de `@app/ui`, `src/preload.ts`). Les
planches de sprites et images d'effets (Sonic et Super Sonic, fruit, Luffy et combo, flèche « To
Be Continued », « ゴゴゴゴ » de TROIS) sont téléchargées et décodées dès l'affichage du composant,
et gardées en mémoire : sinon le navigateur ne les charge qu'au premier affichage et le
personnage disparaît le temps du chargement. Un clic sur Sonic ou le fruit avant la fin du
chargement attend que les planches soient prêtes. Gear 5 du « ドン!! » (choix du thème One Piece)
est préchargé à l'ouverture du menu des thèmes (`ThemeSwitcher`), pas à chaque page.

**Inventaire** (`packages/inventory`, schéma `inventory`, table `items` : `user_id`, `item_id`,
`found_at`, unique par membre et objet).

- Catalogue dans le code (`src/catalog.ts`) : les 7 Émeraudes du Chaos. `collectItem`
  (idempotent, refuse un objet hors catalogue) et `listItems`.
- Chaque émeraude est cachée dans une page (`HiddenEmerald`, discrète, un éclat de temps en
  temps), à des endroits variés : accueil (à côté du lien des crédits de la place), Ma monnaie
  (au bout de la phrase de l'historique), Mon avatar (bord gauche), TROIS (après le fil d'Ariane),
  Agents Doubles (bord droit), Crédits (tout en bas), Boîte à idées (dans le titre). Le layout
  `(platform)` charge les objets du membre et pose `EmeraldsProvider`, qui cache celles déjà
  trouvées ; un clic joue un bruitage de Sonic 2 (`public/audio/emerald.mp3`, découpé à la main, discret) et appelle
  la server action `collectEmerald` (`app/actions/inventory.ts`), qui rafraîchit le layout.
- Page `/inventaire` (« Mon inventaire », dans le menu sous « Mon avatar ») : « Chaos Emerald »,
  les 7 pierres disposées comme sur l'image d'origine (six en cercle autour de la bleue), en noir
  tant qu'elles ne sont pas trouvées (les hauts-faits ont leur propre page, `/hauts-faits`).
- Les 7 réunies, « Sceller le pouvoir » / « Libérer le pouvoir » (`EmeraldCircle`, réglage gardé
  sur l'appareil, `ui/superSonic.ts`) : scellées, les pierres sont ternes et Sonic reste Sonic de
  base. La bascule passe d'une pierre à l'autre en vague (libéré : de la bleue vers le cercle,
  chacune s'illumine puis retombe sur son éclat ; scellé : en sens inverse, chacune brille une
  dernière fois puis s'éteint), avec un bruitage de Sonic 2 (`emeralds-unseal.mp3`,
  `emeralds-seal.mp3`, découpés à la main).
- Un clic sur une pierre trouvée : elle sursaute en penchant, s'illumine et lâche quelques éclats
  de sa couleur, avec un « tink » : l'orbe d'expérience de Minecraft (0,2 s,
  `public/audio/emerald-tink.wav`, `playTink`, `ui/sounds.ts`, en WAV pour éviter le blanc
  d'encodeur du mp3), téléchargé et décodé une fois quand le cercle s'affiche puis joué par Web
  Audio (lecture immédiate, sans recharger le fichier à chaque coup), à une note différente à
  chaque coup (la vitesse de lecture change la hauteur, jamais la même note deux fois de suite).
  Sens, angle, hauteur, éclats
  et note (gamme pentatonique, jamais la même deux fois de suite) changent à chaque coup, comme
  les coups de pioche d'un jeu de minage.

**Dates.** Toutes les dates affichées passent par `BRAND.timeZone` (`Europe/Paris`) : le serveur
Vercel tourne en UTC, les navigateurs des membres en France ; sans fuseau explicite, l'heure
affichée serait décalée et le rendu serveur différerait du rendu client (erreur d'hydratation).

**Erreurs, 404 et chargement** (`apps/web/app`).

- `error.tsx` (page entière) et `(platform)/error.tsx` (header et colonne gauche conservés) :
  message en français sans détail technique, boutons « Réessayer » (`retry()`) et « Accueil » ;
  l'erreur part dans la console. `global-error.tsx` couvre une panne du layout racine (son propre
  `<html>`, styles en ligne car sans `globals.css`).
- `not-found.tsx` : page introuvable aux couleurs du thème ; `forbidden.tsx` : 403.
- `(platform)/loading.tsx` : la mascotte seule, au centre, qui rebondit (une roue qui tourne sans
  image). Limite de Next sans Cache Components : il ne
  s'affiche qu'une fois le layout `(platform)` chargé (session, notifications, solde, activité).
- La mascotte y apparaît : affaissée sur les erreurs (`ErrorScreen`), perplexe sur la page
  introuvable, qui rebondit pendant le chargement. Pour un visiteur non connecté
  (ou sans image envoyée), l'icône habituelle reste à sa place.

**Mascotte** (`apps/web/components/Mascot.tsx`, `lib/mascot.ts`). Son visage est celui d'un
membre : ses images ne sont jamais dans le repo ni dans `public/`.

- Deux images dans le bucket privé, à clé fixe : `site/mascotte/corps` (512 × 673 px) et
  `site/mascotte/couronne`, animées séparément. Un admin les remplace sur `/admin/mascotte`
  (server action `uploadMascotAction` : PNG ou WebP, 900 Ko au plus, signature du fichier
  vérifiée).
- Lecture : `GET /api/mascotte/[partie]` (requireMember, `corps` ou `couronne`), 302 vers une URL
  présignée de 15 min, redirection gardée 10 min par le navigateur (donc une nouvelle image se
  voit sous 10 min).
- `<Mascot mood height fallback>` : `repos` (respiration, couronne qui flotte, clignement),
  `victoire` (saut, couronne qui tourne, halo rose), `chargement` (rebonds), `erreur` (affaissée,
  couronne de travers, yeux mi-clos), `perdu` (regarde à gauche et à droite). Animations en CSS
  dans `globals.css` (bloc « Mascotte », coupées si l'utilisateur réduit les animations), à
  l'échelle `--s` ; les paupières (couleur peau) et la couronne y sont placées en px du dessin
  d'origine. Si l'image ne charge pas (401, 404), le composant affiche `fallback`.
- Pas de mascotte flottante par-dessus les pages (retirée) : elle n'apparaît que sur les écrans
  ci-dessous et sur `/admin/mascotte`.
- Sous le podium de TROIS (`(platform)/trois/TroisWithMascot.tsx`, 180 px, prop `belowPodium` de
  `TroisApp`, qui reçoit la réaction au dernier mot : saut sur un mot trouvé, affaissée sur un
  perdu ; le podium de gauche n'existe qu'au-delà de 1280 px).
- Utilisée aussi par les pages d'erreur, la 404, le chargement et la confirmation de la boîte à
  idées (prop `successIcon` d'`IdeaForm`) : les packages et les jeux ne la connaissent pas, l'app
  la leur passe. Jamais sur `/login` ni `/refused`, vues par des non-membres.

**Réponses des routes.** Les routes JSON privées répondent via `json()` (`apps/web/lib/route.ts`),
qui pose `cache-control: private, no-store`. `errorResponse` traduit les erreurs connues (401, 403,
400, 429, erreurs de jeu) et laisse les autres en 500 sans détail. Après une server action qui change
ce qu'affiche le layout (notification lue, avatar enregistré), `refresh()` de `next/cache`
rafraîchit le routeur client sans recharger la page.

**Vote du design des cartes** (`/cartes`, module `games/tcg`).

- Les propositions sont dans `games/tcg/src/designs.ts` (`DESIGNS`, 71 aujourd'hui). Leur numéro
  affiché est leur place dans la liste : on n'ajoute qu'à la fin et on ne renomme jamais un id
  (il est stocké avec chaque note).
- Une proposition garde le rendu sur lequel on l'a notée et commentée : une nouvelle vague ne
  modifie jamais un composant partagé en place, elle ajoute une option. Exemple : `SnapCard` a
  `firstWave` pour la n°17 (SR dans une fenêtre, SSR qui vole en éclats au survol, classes
  `tcg-shard`, `tcg-crack`, `tcg-drift`), les vagues suivantes ont la SR qui sort de la carte et la
  SSR lenticulaire.
- Onglets (`TABS` dans la page) : **Design** (les propositions en cours, `DESIGN_TAB`, montrées
  sans effet de rareté, plus des points de départ repliés, `REFERENCES`, vide aujourd'hui). Vague en
  cours (n°67 à 71, `ui/v5.tsx`, `FinalCard`) : le 65 affiné. Bandeau du titre et encadrés
  ardoise du 65, cadre fin (7 px) du 66, puissance en bas à droite ; le bandeau est au plan de la
  bordure et passe dessous, pour épouser le cadre. Dans l'encadré, l'effet en haut et la
  description en italique plus petite en bas. En pied de carte : numéro, rareté et étoiles
  (`RARITY_STARS` : 1 pour la légendaire, 2 pour la SR, 3 pour la SSR), précédés du code du set
  (« S1 07/116 »). Pas de symbole d'édition : la rareté se voit au cadre (`RARITY_FRAME` : argent,
  vert, bleu, violet (épique), or, carmin, arc-en-ciel), uni et sans lumière venant d'un côté pour une épaisseur égale
  tout autour, puis aux effets. La SSR ajoute deux comètes d'énergie qui font le tour du cadre (`SsrComets`,
  « SSR-2 » du 22/11) ; la SR, un carmin qui tourne et des éclats dorés (`SrCarmine`, « SR-2 » du
  22/11). Aura simple (`.tcg-aura`, `CARD_AURA_FINISHES`, 26/11) : une lueur fixe qui suit le
  contour de la carte, sans aucune animation depuis le 27/11 (la respiration coûtait trop sur le
  Potodex), épique très légère, légendaire dorée, SR carmin, SSR aux couleurs de son cadre, rien
  pour commune/peu commune/rare ; partout où la carte est dessinée, Potodex compris. Le gros halo animé
  (`CardAura`) n'est affiché qu'à l'ouverture des boosters (et au banc d'essai). Les deux
  (`FRAME_MOTION`, `FrameRun`) : 4 bandes droites, une par bord, où un dégradé défile (translation
  seule, aucun masque ni rotation : 60 im/s visés dans Firefox). Bandeau court (n°70) : titre à la hauteur du mana, centré sur toute la
  largeur de la carte ; la planche du n°70 montre aussi les sept raretés. Le n°67 (`final-bandeau`) a le bandeau plein et
  se montre dans chaque rareté ; les n°68 à 71 (`BAND_DESIGNS`, `BandShape`) essaient d'autres
  formes de bandeau autour du mana : échancré, mana serti dans un anneau de métal, bandeau court
  (le mana déborde dessous), sans bandeau. Seul le n°70 (bandeau court), retenu pour l'instant,
  est dans l'onglet Design ; les autres sont aux Archives. Vague précédente (55 à 66,
  `ui/v4.tsx`, aux Archives) : titre en haut, grille fixe identique en normale et en full art,
  quatre versions par ligne (puissance en bas ou en haut) ; les 12 styles (`TOP_STYLES`) varient
  la fenêtre, les encadrés (nuit, givre, parchemin, ardoise) et le titre (barre, plaque gravée,
  bandeau). Puis **Effets de rareté** (`EFFECTS_TAB`) et **Variantes**, tous deux masqués pour
  l'instant (`hidden: true`), et **Archives**. Tant qu'un onglet est masqué, ses designs restent
  visibles et notables dans les Archives, dans une carte à part ; repasser `hidden` à false les
  renvoie dans leur onglet.
- Archives : seule la proposition ouverte (`?voir=<id>`) rend sa planche, les autres n'affichent que
  titre et résumé. `?masquer=1` cache ce que le membre a déjà noté (au moins une étoile ou un
  commentaire).
- Mots-clés lus dans les commentaires **des admins** (`commentTags`) : « à supprimer » envoie le
  design à la corbeille (en bas des Archives), « variant » le range dans les variantes à ressortir
  plus tard. Accents et majuscules ignorés ; un mot-clé précédé d'une négation dans le même membre
  de phrase (« pas à supprimer », « plutôt qu'une variante ») ne compte pas.
- Tout membre vote (server action `rateDesignAction`, `actionMember`) et voit les avis des autres.
  L'export JSON des notes (`/api/admin/cards/votes`) reste réservé aux admins.
- Carte exemple : l'idée `SHOWCASE_IDEA_ID` (voir « Boîte noire »), image servie par
  `/api/cartes/exemple` (302 vers une URL présignée de 5 min, redirection gardée 4 min).
- Toutes les cartes affichent leurs informations d'emblée, rien n'apparaît au survol. Polices :
  seules celles de l'onglet Design sont préchargées (`cartes/fonts.ts`).

**Cartes du jeu** (`/admin/cartes`, module `games/tcg`). Structure décidée le 2026-10-30
(document « Potopia TCG — structure finale ») : rareté fixe portée par la carte, sets, variantes
full art qui reprennent les stats de leur carte de base. Pour l'instant, seuls les admins lisent
et modifient les cartes.

- Sets et réserve : une carte rangée dans un set y prend un numéro (le suivant) et ira en prod avec
  lui ; hors set, elle attend dans la réserve, sans numéro. `moveCards` déplace une ou plusieurs
  cartes vers un set (à la suite) ou la réserve, et renumérote de 1 à N le set qu'elles quittent ;
  `createSet` crée un set (code unique).
- Étapes de préparation : chaque carte porte une étape (`prepStage`) : 1. À traiter (nouvelle
  carte), 2. Illustration ok, 3. Description et effet ok, 4. À intégrer à un set. `setCardStage` la
  change sans toucher à la place ni au numéro de la carte (l'étape est gardée quand elle change de
  place). Les étapes ne concernent que les cartes en préparation, dans la réserve : dans
  /admin/cartes, la réserve a un onglet par étape plus « Toutes » (filtres, `?etape=`), et des
  coches sous chacune de ses cartes la classent en un clic ; à la dernière étape, un bouton par set
  l'y range (`moveCards`). Sur la fiche d'une carte, le menu « Déplacer vers… » propose aussi
  « Réserve · 1. » à « 4. » : la carte va dans la réserve (hors set, hors corbeille) et prend cette
  étape (`moveCardsToStage` = `moveCards` + `setCardStage` en une transaction ; déjà dans la
  réserve, son étape actuelle n'est pas proposée). Un set montre toutes ses cartes, sans onglet d'étape ni coches (l'étape
  reste en base, sans effet ; `placeCards`, `inPreparation` dans `admin/cartes/stages.ts`). Sous chaque carte de la planche (miniatures), les boutons
  « Normale » et « Full art » la montrent sur place dans cette version (`CardVersionSwitch`, les deux
  versions préparées par `cardFaces`), grisés pour une version qu'elle n'a pas (`cardVersions`) ;
  « Tout cocher », dans la barre de déplacement, coche les cartes affichées (miniatures et liste).
  Ouvrir une fiche garde la planche : le lien de la carte passe sa requête (place, étape, vue, page,
  recherche) dans `?retour=`, et le bouton « ← Retour aux cartes », en haut à droite de la fiche,
  y ramène, ancré sur la carte
  (`admin/cartes/board-url.ts`, seuls ces paramètres sont gardés).
- Corbeille (pour les doublons, les essais) : `trashCards` met des cartes à la corbeille
  (`deletedAt`) ; elles sortent de leur set (renuméroté) et de toutes les listes (`listCards` ne
  les rend qu'avec `trashed: true`, la mise à jour en masse les ignore), mais restent en base.
  Les ranger (`moveCards`, vers la réserve ou un set) les restaure. Une carte de base n'y va et
  n'en sort qu'avec ses variantes ; on ne crée pas de variante d'une carte à la corbeille.
  `deleteCards` supprime pour de bon des cartes de la corbeille seulement (variantes avec leur
  base, sinon refus), puis retire leurs illustrations du stockage après la transaction (sans
  bloquer si l'une échoue ; dans une transaction appelante, elle renvoie les clés à retirer). Un
  import ne recrée pas la carte d'une idée dont la carte est à la corbeille.
- Doublon : dans /admin/cartes, l'onglet « Doublon » (`?set=doublon`), à côté de « Corbeille »,
  montre les cartes de la corbeille marquées « Doublon » (`isDuplicateNote`) ; « Corbeille »
  montre les autres. Ranger une carte au « Doublon » (`trashCards` avec `duplicate`) la met à la
  corbeille et pose la marque (`markDuplicateNote`) ; la passer du Doublon à la Corbeille retire
  la marque (`unmarkDuplicateNote`), tout comme l'en sortir (`moveCards`). La marque reste la
  note admin ; la carte d'origine est une référence (`duplicateOfId`, colonne `duplicate_of_id`,
  `ON DELETE SET NULL`) choisie dans une liste (`DuplicateOfPicker` : recherche par nom, miniature,
  cartes hors corbeille seulement), jamais du texte libre : `trashCards` refuse `duplicate` sans
  `duplicateOf` valide (carte gardée, autre que les cartes envoyées). Menus : ligne de la liste,
  planche (cartes cochées) et page de la carte ; au Doublon, « Doublon de… » change l'original.
  Sous la carte (onglet Doublon) et sur sa page : « Doublon de : nom » (lien), ou « à relier »
  sans référence. La migration `20261121120000_tcg_card_duplicate_of` a relié les doublons en
  texte libre dont le reste de la note est exactement le nom d'une seule carte gardée. Sous chaque carte tirée d'une idée (liste et miniatures) : « Lié à
  l'idée : titre — auteur » (`getIdeaLabels` du module `ideas`), lien vers la page de l'idée.
- Lien avec une idée (`ideaId`) : seulement pour la gestion (retrouver la description et l'image
  proposées), aucun effet en jeu ; une idée peut donner plusieurs cartes. Depuis la page admin d'une
  idée, « Créer une carte » ouvre `/admin/cartes/nouvelle?idee=<id>` avec le nom, la rareté, la
  famille et la description pré-remplis et l'image de l'idée. Garde-fou : si l'idée a déjà des
  cartes, elles sont listées et il faut cocher « Créer quand même » (vérifié côté serveur).
  Dans la liste `/admin/ideas`, chaque idée indique si elle a déjà une carte (badge vert « Carte
  créée » ou « N cartes », hors corbeille et hors doublons) ; sinon, badge « Pas de carte » et
  bouton « Créer la carte » qui ouvre directement la création. Idée en doublon : sa carte porte la
  note admin « Doublon… » (menu « Doublon » avec sa carte d'origine, `markDuplicateNote` ; une seule règle
  de reconnaissance, `isDuplicateNote`, pour l'éditeur et les listes), même à la
  corbeille, et l'idée n'a aucune autre carte gardée (`ideaStateOf`) ; elle affiche le badge
  rouge « Doublon », sans « Pas de carte » ni bouton de création (liste et page de l'idée).
  Retirer la marque de la carte rend l'idée normale : cet état-là est calculé. Idée à la corbeille : toutes ses cartes sont à la corbeille sans marque « Doublon »
  (`trashed` de `ideaStateOf`). Une idée peut aussi être marquée « Doublon de… » sans passer par
  une carte : sur sa fiche admin, choix dans la liste des idées (recherche titre ou auteur, pas de
  texte libre), stocké dans `ideas.ideas.duplicate_of_id` (`setIdeaDuplicateOf` ; FK SET NULL ;
  l'origine ne peut être ni l'idée elle-même ni un doublon, et les doublons d'une idée qui devient
  doublon passent sur la nouvelle origine). Lien « Doublon de : titre — auteur » dans la liste et
  sur la fiche ; « Ce n'est plus un doublon » retire la marque. Les cartes liées ne bougent pas
  (la fiche le rappelle) ; la marque l'emporte sur l'état des cartes (`combineState`). La liste a
  quatre onglets (`?onglet=`) : « Idées » (les autres), « Carte à créer » (`a-creer` : idées
  gardées sans carte, `needsCard`), « Doublon », « Corbeille » ; une idée suit ainsi ses cartes et
  revient quand une carte en sort (`cardStatesByIdea` donne le filtre `onlyIds` / `exceptIds` de
  `listIdeas`). En tête, le compteur des idées à transformer en carte (ni carte gardée, ni
  doublon, ni corbeille). Le
  module `ideas` ne connaît pas les cartes : l'app lui passe l'état de chaque idée (`cards`,
  `duplicate`, `trashed`, calculés par `ideaCardStates` du TCG) et l'adresse de création
  (`newCardHref`).

- Catalogue d'effets (`games/tcg/src/effects.ts`, `EFFECTS`, 507 effets : un par carte de
  collection de Marvel Snap) : chaque effet reprend
  une vraie carte de Marvel Snap (`snap`, obligatoire, affichée dans l'éditeur : Heimdall, Magneto,
  Galactus, Wong, Iron Man…), dont l'effet, les valeurs (réglages par défaut) et, pour la carte,
  le coût et la puissance servent de repère : ces cartes sont déjà équilibrées. Règle décidée le
  2026-10-31 : pas d'effet inventé. Deux sources : `BASE_EFFECTS` (les 85 premiers, écrits à
  la main, clés stables utilisées en base) et, pour toutes les autres cartes, les textes français
  de `snap-effects.ts` (`SNAP_TEXTS`, indexés par nom de carte Snap, clé `snap_<nom>`) :
  `templateEffect` transforme chaque `{amount:2}`, `{amount2:…}`, `{count:…}`, `{cost:…}`
  (nombres) et `{name:Écureuil}`, `{name2:…}` (noms de jetons) en réglage, avec la valeur de la
  carte Snap par défaut (un nom de jeton se change : Thor peut mélanger un « Grosmarto ! »). Moments
  ajoutés pour le catalogue complet : début de partie, début de tour, activation, quand elle se
  déplace, quand elle est défaussée, objectif, sans capacité. Le coût et la puissance de chaque
  carte Snap (valeurs actuelles, après équilibrages, avec sa page snap.fan) sont dans
  `games/tcg/src/snap-cards.ts` (`SNAP_CARDS`), **généré** par `pnpm snap:catalog`
  (`games/tcg/scripts/snap-catalog.ts`) : il télécharge la liste des cartes de
  marvelsnapzone.com (valeurs identiques à snap.fan, vérifiées sur 109 cartes puis sur 20 tirées au
  hasard le 2026-11-14), garde les cartes de collection sorties, retrouve l'adresse de chaque page
  dans l'index de snap.fan (`--check-urls` les vérifie toutes) et liste les cartes sans texte
  français. Aucun appel réseau au build ni à l'exécution. `effectStats(effectKey)` donne les stats
  d'un effet ; les tests vérifient qu'il y a un effet par carte de `SNAP_CARDS`, que les clés des
  premiers effets n'ont pas changé, que chaque texte et ses réglages par défaut sont valides.
  Recherche de la fiche : `searchEffects` (`src/effect-search.ts` : mots du nom Snap, du libellé
  ou du texte, sans casse ni accents ; filtres moment et coût, « 6+ ») et `ui/EffectPicker.tsx`. **Stats liées à l'effet** (décision du 2026-11-13) : une
  carte avec effet prend le coût et la puissance de sa carte Snap, sauf `statsManual`.
  `cards.ts` applique la règle à chaque enregistrement (`followEffect` : `createCard`,
  `updateCard`, `importCards`, `updateCards`) ; `statsManual` absent garde l'état enregistré
  (faux à la création). Les cartes déjà enregistrées ne sont pas réécrites : elles prennent les
  stats de leur effet à leur prochain enregistrement (la fiche prévient quand elles diffèrent).
  Fiche (`CardEditor`) : mana et puissance affichent les stats de l'effet et suivent son
  changement, case « Stats manuelles » pour les saisir. Migration `tcg_card_stats_manual`
  (ajout d'une colonne, valeur par défaut). Chaque effet a une clé, un moment (`TRIGGER_LABELS`),
  des réglages (nombre
  borné ou nom de jeton, validés par `paramsSchema` ; les valeurs fixées par la carte Snap, comme
  « 10 de puissance ou plus » de Shang-Chi, ne se règlent pas) et un modèle de texte
  (`effectText`). L'admin choisit l'effet d'une carte dans cette liste et règle ses nombres, sans
  déploiement ; un effet nouveau s'ajoute dans le code, avec sa carte Snap. Plusieurs effets
  demanderont au moteur de partie des mécaniques à créer (Rochers, lieu inondé ou détruit,
  cartes cachées, fusion, pioche adverse, fin de partie).
- `games/tcg/src/cards.ts` : `listSets`, `createSet`, `ensureSet`, `listCards` (par set, réserve
  ou idée), `getCard`, `createCard` (numéro suivant du set, sous verrou, ou réserve), `moveCards`, `trashCards`, `deleteCards`, `updateCard`, `createCardImageUpload` (PUT présigné,
  clé `cards/<uuid>.<ext>`, 5 Mo), `setCardImage` (vérifie l'objet), `importCards`. Toutes
  prennent l'admin en premier argument et lèvent `ForbiddenError` sinon. Constantes sans
  dépendance serveur dans `src/card-rules.ts` (importables côté navigateur).
- Variante (`baseCardId`) : elle reprend mana, puissance, stats manuelles, type, famille et effet
  de sa carte de base ; `updateCard` sur la carte de base les lui recopie, et sur la variante ne change que le
  nom, la rareté et la description. Pas de variante d'une variante.
- Mise à jour en masse (même page, `updateCards`) : fichier `{ updates: [{ ideaId, name?, cost?,
power?, statsManual?, effectKey?, effectParams?, effectText? }] }` (cost et power ne comptent
  qu'en stats manuelles ou sans effet). Chaque carte de base est retrouvée par son
  idée (le nom départage si l'idée a plusieurs cartes) ; seuls le coût, la puissance et l'effet
  changent, et les variantes suivent. Un nouvel effet sans texte prend le texte du catalogue.
  Tout ou rien.
- Import (`/admin/cartes/import`, `importCards`) : fichier JSON `{ set?: { code, name }, cards }`.
  Le set est créé au besoin, les cartes prennent les numéros suivants (sans set : la réserve) ; une carte dont l'idée a
  déjà une carte est ignorée (réimporter ne crée pas de doublon et n'écrase pas les
  modifications). Tout ou rien, avec la carte fautive dans le message. Les fichiers de cartes
  générées depuis les idées ne vont jamais dans le dépôt (contenu des membres).
- Pages : `/admin/cartes` (un onglet par set, la réserve et la corbeille, `?set=<code>`,
  `?set=reserve` ou `?set=corbeille` ; la réserve par défaut ; deux vues, miniatures (les cartes
  dessinées, 24 par page) ou liste (`?vue=liste` : un tableau édition, nom, rareté, type, mana,
  puissance, effet, 100 par page ; le menu « Édition » de chaque ligne range la carte tout de
  suite dans un set, la réserve ou la corbeille, `PlaceSelect` et `placeCardAction`), gardées par la recherche, les onglets et la pagination ;
  `?page=`, pagination « < 1 2 … 5 > » qui garde
  toujours la première et la dernière page (`Pagination`, `pageList`) ; recherche `?q=` juste
  au-dessus des cartes, sur le nom, le type, la famille, l'effet et la description, dans tous les
  sets et la réserve, sans tenir compte des accents : `CardSearch` met l'adresse à jour pendant
  la frappe (300 ms après la dernière touche, Entrée tout de suite, Échap efface) par une
  navigation côté client, sans recharger la page ; cases à cocher pour déplacer des cartes d'un coup vers un set, la réserve ou la corbeille,
  et, dans la corbeille, pour les restaurer ou les supprimer définitivement (confirmation) ; même
  choix sur la fiche d'une carte ; création d'un set), `/admin/cartes/[id]` et
  `/admin/cartes/nouvelle` (`CardEditor` : formulaire, formulaire sur la place restante, aperçu en direct avec le cadrage et l'envoi
  d'illustration à sa droite (dès 1536 px) ; les cases des effets visuels forment un L autour de la
  carte (dès 1280 px) : une colonne à sa gauche (15rem), autant qu'il en tient sur sa hauteur
  (mesurée avec un `ResizeObserver`), puis, dessous, des colonnes de 12.5rem remplies de haut en bas (4 lignes de plus que si elles occupaient toute la
  largeur, puis 2 colonnes de plus, dans la limite de la largeur) ; choix de l'affichage
  de la carte, normale ou full art, enregistré avec elle), `/admin/cartes/import`, `/admin/cartes/illustrations` (`CardImagesUpload` :
  plusieurs images d'un coup, chacune posée sur la carte dont elle porte le numéro, « 12.jpg »). Les cartes s'affichent dans le design retenu
  (n°70, `GameCard`, ligne de type « {type} — {famille} », « S? » en pied de carte hors set).
  Pied des vraies cartes (`gameFooter` de `FinalCard`, les propositions notées gardent le leur) :
  set et numéro (« S1 1/100 », `serialLabel` ; hors set « S? » seul), rareté abrégée (C, PC, R,
  E, L, SR, SSR) collée à ses étoiles, badge « AA », puis « idée de {auteur} »
  (`getIdeaAuthorIds` + nom du membre, `cardAuthors`), sur tous les écrans, booster et Potodex
  compris. Les sets s'appellent S1, S2… : la mise en page ne prévoit que ce code court. Rien
  n'est coupé : `card-fit.ts` calcule sans mesure du DOM la taille du pied (8 px au plus) et du
  texte d'effet (13,5 px au plus), qui rapetissent pour tout faire tenir. **Source unique de l'affichage** : chaque écran qui montre une carte (menu « Cartes »,
  fiche, booster, Potodex) la prépare avec `buildCardFaces` (`lib/card-face.ts`), via `cardFaces`
  (`admin/cartes/images.ts`, lectures admin) ou `memberCardFaces` (`lib/member-cards.ts`, lectures
  sûres pour un membre) : image de la version (propre, sinon celle de l'idée ; réduite + grande),
  son de révélation, auteur de l'idée renommé par un admin (`card.author`, que `GameCard` lit quand
  l'écran ne passe pas `author`) et taille du set (`countSetCards` = `getPotodex().size` : cartes
  numérotées, hors corbeille). Une seule règle pour l'aperçu admin et les joueurs (audit du 19/12,
  `test/cartes-parite.test.ts` : Potodex et booster = aperçu admin, champ par champ). Tout ce qui
  est dans la carte vient donc des mêmes règles ; seul l'autour reste propre à l'écran (aura et
  halo du booster, ×N et légendes du Potodex, case à cocher et lien de l'admin), ainsi que les
  options de `GameCard` qui ne masquent rien dans la carte : `still` (figée : planches, vignettes
  du Potodex), `hoverHalo` (coupé au booster, où l'aura le remplace), `layout` (version tirée,
  trouvée ou choisie). Pour l'instant seuls les admins voient les
  cartes ; quand les membres les verront, ce pied dira qui a proposé l'idée (à décider avec la
  règle de la boîte noire). Sur la planche, les cartes sont figées (`GameCard still`, classe
  `tcg-still`) : sans 3D, animation ni grande ombre floue, pour un défilement fluide ;
  la carte survolée redevient vivante, comme dans sa fiche : inclinaison 3D vers le pointeur,
  ombre et animations (une seule à la fois, pas sur mobile faute de survol ;
  `still-hover.ts` écoute le survol sur le lien, la carte y étant insensible au pointeur, et
  `Tilt` pose `data-live` sur la carte) ; l'éditeur garde la carte vivante. Résolution
  exacte (`tilt-net.ts`, 05/12, revue le 12/12) : inclinée en 3D, la carte est rastérisée à 1 pixel
  par pixel CSS de son calque puis mise à l'échelle par la carte graphique (floue sur écran à
  125-150 %, crénelée dans une planche réduite) ; dès l'affichage (`data-net`, jamais en mouvement
  réduit), boîte et contenu agrandis de `--net` = densité de l'écran, entière dans Firefox (`zoom`,
  marges : même place ; densité × échelle des parents : flou, mesuré) et réduits d'autant dans la
  transformation : même rendu au repos et au survol (le ×2 fixe, posé au survol seulement, faisait sauter la netteté). Image fixe au repos
  (cartes ultra légères, option 1, 27/11) : `StillCard` laisse la carte s'animer `REPOS_MS`
  (1,2 s) puis pose `data-repos` ; tcg.css met alors en pause toutes ses animations là où elles en
  sont (cadre SR/SSR, effet visuel `.tcg-vfx`, holo) et `watchFrozenSvg` ses animations SVG. Au
  survol tout reprend ; quittée, la carte se fige sur l'instant courant. La carte en grand (zoom)
  et la révélation du booster n'utilisent pas `still` : toujours vivantes. Niveaux de détail
  (étape 8) : éclats SR retirés et grains d'effets (poussières, braises, bulles, reflets du
  vitrail) réduits à un sur trois hors survol ; `EFFETS_LOURDS` (`data-lourd`) signale les effets
  qui repeignent (leurs filtres SVG s'arrêtent aussi hors de l'écran)
  (`test/rendu/planche.rendu.test.tsx`, Firefox + Chrome). Plus de reflet blanc qui
  suit le pointeur au survol (ancien calque `tcg-glare`, retiré le 2026-11-22) : holo, paillettes
  et effets restent dosés par `--glare` (1 sous le pointeur).
- Coût et puissance de la carte retenue (`ImageCost`, `ImagePower` de `snap.tsx`) : une image
  pixel art néon sertie d'or (`apps/web/public/tcg/badge-cost.webp`, losange cyan ;
  `badge-power.webp`, arche magenta ; 256 px, fond transparent), le chiffre restant du texte SVG
  par-dessus (plus petit à partir de deux chiffres). Les anciennes propositions gardent leurs
  badges dessinés (`Cost`, `Power`).
- Cadre de la carte retenue (`BackStyleFrame` de `v5.tsx`) : le style du dos posé sur la bordure
  de rareté (qui garde sa couleur) : polissage en diagonale, filet doré intérieur. Les cartes du
  jeu (`GameCard`, donc partout dans l'admin et à l'ouverture des boosters) passent `refined` à
  `FinalCard` : ni plaques d'angle dorées ni gemmes dans les coins, filet doré collé au cadre de
  couleur (sans le trait noir qui faisait un jour entre les deux), et en full art les textes posés
  sur l'illustration sans encadrés, avec un contour sombre (`TEXT_OUTLINE`, le titre en dégradé
  par un filtre `TITLE_OUTLINE`). Sans `refined` (le design n°70 du vote), les plaques d'angle
  dorées et les gemmes cyan (haut droit) et magenta (bas gauche) restent. Dégradés et halo dans
  `SnapDefs` (`tcg-back-*`). La plaque du haut et son losange magenta restent au dos seulement.
  Avec le bandeau court, la fenêtre d'illustration monte jusqu'au trait sous le titre
  et s'étend sur toute la largeur contre la bordure (`FINAL_ART`, 286 × 186 px, de 46 à 232,
  coins droits), fermée en bas par le même trait que sous le titre, proportions reprises par le cadrage de l'éditeur.
  Les encadrés (ligne de type, effet) ont le même esprit, très fin (`PanelTrim`) : un filet doré
  de 1 px à la place de la bordure grise, doublé à l'intérieur d'un liseré cyan presque invisible.
  En full art (sans `refined`), les encadrés (bandeau du titre compris) sont plus transparents
  (`finalPanel` : ardoise à 35 %, flou de 3 px).
- Effets visuels : rubrique « Effets visuels » de la fiche (`CardEditor`), cases à cocher sur trois
  colonnes (deux sur mobile) tirées de `listVisualEffects` (admins seulement, tri français) ; on en coche plusieurs, empilés dans
  l'ordre où on les coche (le premier en dessous, « calque n » affiché), enregistrés dans
  `visualEffectKeys` (absent : inchangé ; liste vide : aucun ; doublons retirés ; 10 au plus).
  Chaque version a les siens : les cases sont celles de la version montrée sur l'aperçu (onglets
  Normale / Alt Art au-dessus des coches « … active »), titre « Effets visuels — Normale » ou
  « — Alt Art (AA) » ; ceux de la full art vont dans `visualEffectKeysFull` (absent : inchangé ;
  à la création et à l'import : copie de ceux de la normale). « Reprendre ceux de la version … »
  recopie la liste de l'autre version. Au rendu, `visualEffectsFor(card, version)` choisit la
  liste de la version affichée (planche, fiche, booster, Potodex, carte agrandie).
  Les effets s'affichent sur la carte (aperçu, planche, fiche). Rendu dans
  `games/tcg/ui/visual-effects.tsx` : `VISUAL_EFFECTS` associe chaque clé du catalogue à un
  composant React (CSS de `tcg.css`, classes `tcg-vfx-…`, et JS au besoin), posé par
  `FinalCard` en calque rogné qui ne capte pas le pointeur : en carte normale sur l'illustration
  seule (dans sa fenêtre), en full art sur toute la carte, au-dessus des encadrés et sous le coût
  et la puissance. En carte normale, chaque effet a sa place (`effectPlace` de
  `games/tcg/ui/effect-places.ts`, module à part sans « use client » parce que `FinalCard`, rendu
  côté serveur, l'appelle : une fonction d'un module client n'y est qu'une référence) :
  `art` par défaut (l'illustration seule), `card` (toute la carte, sous le bandeau du titre, la
  bordure et les encadrés : calque de profondeur 5, l'éclair) ou `frame` (toute la carte,
  par-dessus la bordure et le bandeau mais sous les encadrés : profondeur 20, effets de cadre).
  Ces « profondeurs » (`Layer z`) ne donnent plus que l'ordre voulu : les calques sont à plat
  (`.tcg-layer`, `transform: none`) et la carte s'incline d'un bloc ; seuls les effets d'image
  (ex. `parallaxe`) bougent sur elle. L'empilement suit l'ordre du DOM (coût et puissance en dernier).
  Un effet `image` redessine l'illustration (il reçoit la carte et la redessine avec
  `PremiumArt`) : il se pose juste sur elle, sous les autres effets de l'illustration et sous le
  texte, en carte normale comme en full art. Sur la
  planche, les effets tournent même sans survol (tcg.css ne coupe pas le calque `.tcg-vfx`, et
  `VisualEffectLayer` passe toujours `still` à faux aux effets en JS) ; avec
  `prefers-reduced-motion`, leurs animations sont coupées. Une clé sans
  rendu codé ne montre rien (la fiche l'indique « rendu pas encore codé ») ; une clé hors
  catalogue est refusée à l'enregistrement et à l'import (rien n'est enregistré). Premiers
  effets : `holo` (« Reflet holographique » : bandes arc-en-ciel qui glissent avec le pointeur
  quand on incline la carte, plus vives autour de lui, d'après `--mx`/`--my` de `Tilt` ; CSS
  seul, seulement quand le pointeur est sur la carte (invisible au repos) ; fusion `color` : la carte prend la teinte des bandes en
  gardant sa luminosité, l'holo ne l'éclaircit ni ne l'assombrit) et `eclair` (« Éclair » : sur une carte vivante (la fiche, ou la carte
  survolée d'une planche) ; un éclair en
  zigzag tiré au hasard en JS part d'un bord de la carte (haut, gauche ou droite) tout de suite,
  puis toutes les 1 à 3,5 s, la traverse avec deux ou trois ramifications, scintille et l'illumine
  d'un flash parti de son point de départ ; rendu en couches SVG : grand halo flou violet et
  cyan (bloom, `feGaussianBlur`), lueur cyan, cœur blanc net et point d'impact qui brille,
  fusionnés en `screen`, sans sortir de la carte ; mouvement réduit : un éclair fixe). Repris des anciennes propositions de
  design, avec leurs styles de `tcg.css` tels quels (migration
  `tcg_visual_effects_propositions`) : sur l'illustration, `eclat` (« Éclat de lumière », `tcg-shine`) ; sur le cadre, `orbite`
  (« Liseré lumineux », `tcg-orbit` en cyan), `prisme` (« Cadre prismatique », `tcg-prism`),
  `flux` (« Liseré d'énergie », `tcg-flow` cyan, blanc, magenta et violet) et `halo` (« Halo
  qui respire », `tcg-breathe` : lueur cyan intérieure), `neon` (« Néon qui grésille », tube magenta le long du cadre, `tcg-flicker`),
  `aurore`
  (« Aurore cosmique », `tcg-aurora` et `tcg-stars` dans la carte, place `card`) ; illustration
  redessinée (place `image`) : `lenticulaire` (« Lenticulaire », `tcg-lenti` : bascule vers
  l'illustration aux couleurs inversées quand la carte penche à droite, toute seule sans
  pointeur ; une vraie seconde image demanderait une colonne de plus) et les styles
  d'illustration Snap (`ExtraArt` de `snap-styles.tsx`, filtres SVG de `SnapDefs`) : `glitch` (canaux rouge/cyan écartés de 1 px, 3 px par à-coups brefs ; tranches de 4 px au plus au survol),
  `or` (« Or massif »), plus `aquarelle` et `cosmos` (« Ciel
  cosmique »), refaits dans `visual-effects.tsx` (`Watercolor`, `Cosmic`) avec des marges et un
  fondu plus petits, réglés selon la mise en page (`full`), pour que l'illustration en garde la
  plus grande part. Effets d'ambiance (migration `tcg_visual_effects_ambiance`, classes
  `tcg-vfx-…`) : `parallaxe` (« Parallaxe », place `image` : l'illustration agrandie glisse à
  l'opposé du pointeur, une poussière de lumière au premier plan glisse avec lui), `lampe`
  (« Lampe torche », place `card` : carte assombrie sauf un rond de lumière qui suit le
  pointeur, pénombre légère au repos), `metal` (« Métal brossé » : stries fines et reflet net
  qui suit le pointeur), `donnees` (« Pluie de données », place `card` : colonnes de caractères
  cyan qui tombent), `particules` (« Particules flottantes », place `card` : lucioles cyan,
  magenta et blanches qui montent), `mirage` (« Distorsion de chaleur », place `image` :
  l'illustration ondule par un filtre SVG de turbulence animé en SMIL, figé et plus léger sur
  la planche ou en mouvement réduit), `givre` (« Givre », place `frame`, `vfx-givre.tsx`, refait le
  12/12/2026 : buée qui gèle au bord, voile grenu et gouttelettes peints une fois, front de gel = 12
  calques sans filtre dont seule l'opacité change, le survol essuie la vitre) et `brume` (« Brume », place
  `card` : deux voiles qui dérivent dans le bas de la carte). Positions et rythmes des éléments
  tirés au hasard le sont avec une graine fixe, pour un rendu serveur identique.
  Fumées (migration `tcg_visual_effects_fumee`, place `card`) : `fumeeverte` (« Fumée verte »)
  et `fumeeblanche` (« Fumée blanche ») : un fond de fumée au pied de la carte et des bouffées
  floues (`tcg-vfx-puff`, tirées avec une graine fixe) qui montent, grossissent, dérivent et
  s'estompent, en fusion `screen` ; la couleur passe par `--smoke` (`smoke(rgb)` dans
  `visual-effects.tsx`) ; figées à mi-hauteur en mouvement réduit.
  Ambiances (migration `tcg_visual_effects_ambiances`, tirages à graine fixe, figées à
  mi-course en mouvement réduit) : `braises` (« Braises », place `card` :
  étincelles orange qui montent en vacillant, lueur chaude au pied), `caustiques`
  (« Caustiques », sur l'illustration : deux réseaux d'anneaux clairs qui glissent en sens
  contraire, reflets d'un fond de piscine, et des bulles), `rayons` (« Rayons de lumière »,
  place `card` : faisceaux doux depuis le coin haut gauche, qui oscillent), `petales`
  (« Pétales ») et `feuilles` (« Feuilles d'automne ») (place `card` : tombent en tournoyant,
  `falling`), `ombres` (« Ombres possédées », place `card` : volutes noires qui rampent depuis
  les bords et s'écartent du pointeur, par un masque autour de `--mx`/`--my`).
  Effets argent / or (`vfx-argent-or.tsx`, migration `tcg_visual_effects_argent_or`, place `art`,
  superposables) : `paillettes` (« Paillettes d'or » : 60 écailles brun-or sombres qui s'allument en
  éclair blanc deux fois par tour), `billets` (« Pluie de billets » : vrais billets en euros 5 à 500 €,
  images BCE 72 ppp marquées SPECIMEN, recto et verso, `public/tcg/billets/` ; règle de reproduction
  électronique de la décision BCE/2013/10, art. 2 § 3 f) et § 4 ; un tiers planent, un tiers culbutent
  vite) et `piecesv2` (« Jetons de casino » : volume 3D, deux faces SVG + tranche en 5 tranches,
  six valeurs, vitesses et sens variés). Trois éléments emboîtés par objet (chute, balancement,
  culbute) ; départ et arrivée hors champ : boucle invisible.
  `vitrail` (« Lumière de vitrail », place `image`, migration `tcg_visual_effects_vitrail`,
  `StainedGlass`, pensé pour une illustration déjà en vitrail) : un « soleil » derrière la carte
  éclaire les morceaux de verre autour de lui (copie de l'illustration plus claire et saturée,
  masque rond deux fois plus grand que la carte dont le centre tombe en `100% - --mx`/`--my` ;
  les plombs, noirs, le restent) ; il dérive au repos et suit le pointeur au survol (seul le
  masque bouge, par `mask-position` : masque et image en `translate` opposés se désynchronisaient
  dans Firefox, la carte « tremblait », 05/12) ; une copie
  floutée en `screen` fait rayonner les couleurs autour du soleil seulement (dans `-lit`, sous son
  masque : posée sur toute la carte, elle la voilait loin du pointeur, 12/12 ;
  `test/vitrail-immobile.test.ts`), elle respire, et des éclats en étoile
  s'allument tour à tour (graine fixe). Mouvement réduit : soleil fixe, pas d'éclats.
  `nuagepet` (« Nuage de pet », `FartCloud`) : planche `public/tcg/nuagepet-gaz.png` tirée d'une
  simulation de gaz, grille de 14 × 13 vues de 180 px (181 vues jouées à 30 i/s pendant 6 s, puis
  2 s vides) ; jusqu'au 05/12, bande de 73 vues à 12 i/s, qui avançait par à-coups (6 i/s à
  Vitesse 0,5). Une rangée de la grille par paire d'images-clés (`steps(14, jump-none)` sur la
  rangée, `step-end` pour sauter à la suivante) ; `test/nuagepet-fluide.test.ts` rejoue
  l'animation et vérifie que chaque vue passe une fois, dans l'ordre, à 30 i/s.
  `energie` (« Énergie vivante », place `image`, migration `tcg_visual_effects_energie`,
  `LivingEnergy`) : seules les zones vives et saturées de l'illustration (volutes d'énergie,
  magie) pulsent et changent lentement de teinte (aller-retour de ±70°, 9 s), avec un
  rayonnement flou en `screen`. Filtre SVG : saturation estimée par les écarts entre canaux
  (`feColorMatrix`, les deux signes additionnés), multipliée par la luminosité au-dessus de 40 %
  (vêtements sombres, peau et nuages blancs restent hors du masque) ; une copie à la teinte
  tournée n'est gardée que dans ce masque. Mouvement réduit : teinte fixe.
  `vent` (« Vent », place `art`, migration `tcg_visual_effects_vent`, `Wind`, pensé pour la full
  art « Spinning spinning ») : bourrasques de lumière dans le style de l'illustration (v3.3).
  36 traînées effilées (`windStreak` : arc épais à la tête, nul au bout ; halo de couleur plus
  large et pâle en guise de flou de mouvement, cœur clair) aux couleurs de l'image (violets,
  roses, cyan, or), plus 12 étincelles et 10 confettis de fête foraine. Elles glissent le long
  de 8 courbes guides relevées sur l'illustration (`WIND_GUIDES` : ellipses penchées du vortex
  peint autour de la boule, des bandes serrées et aplaties aux remous larges du fond) : de gauche
  à droite en haut de chaque courbe, de droite à gauche en bas, un quart de tour au plus. Chaque
  coup de vent (`WIND_GUSTS`) fait 4 passages par cycle (`tcg-vfx-gust-fly`), chacun sur une
  courbe tirée une fois, visible ≈ 0,5-0,9 s, tous décalés. Déplacement, rotation, échelle et
  transparence seulement ; ni filtre, ni fusion, ni masque, ni 3D. Mouvement réduit : rien.
  Retirés du catalogue le 2026-11-12 (migration `tcg_visual_effects_retires`, les cartes qui les
  portaient les perdent) : `torches`, `popart`, `croquis`, `vitrail` et `onde` ; puis
  `holoclassique` (doublon de `holo`, migration `tcg_visual_effects_holoclassique`). `vitrail` est
  revenu le 2026-11-22 avec un autre rendu (ci-dessus). Le rendu des autres est retiré de `visual-effects.tsx` ; les styles `tcg-torch` et les styles Snap restent pour les
  anciennes propositions de design.
  **Ajouter un effet** : une
  migration qui insère sa ligne (`INSERT INTO "tcg"."visual_effects" ("key", "name") VALUES
(…)`), son composant dans `VISUAL_EFFECTS` sous la même clé, sa place dans `effect-places.ts`
  si ce n'est pas l'illustration, ses styles dans `tcg.css`.
- Dos des cartes (`CardBack`, le même pour toutes) : cadre SVG tout en or, mot « POTOMON »
  (police Rajdhani, `--font-rajdhani` dans `cartes/fonts.ts`) et portail du logo en deux
  calques, `apps/web/public/tcg/portal-frame.webp` (la porte, transparente) et
  `portal-galaxy.webp` (la galaxie qui tourne derrière, 40 s par tour, figée avec
  `prefers-reduced-motion`). `CardFlip` retourne une carte : glisser à l'horizontale (souris ou
  doigt) la fait tourner, une largeur de carte valant un demi-tour, jamais plus d'un demi-tour par
  geste ; au lâcher, passé 45° elle finit de se retourner, sinon elle revient ; un clic sans
  glisser passe au contenu. Le dos n'est dessiné
  qu'au premier retournement. Sur la planche (`CardFlip still` : dos sans inclinaison, galaxie
  figée) un clic ouvre toujours la fiche ; dans l'éditeur, le dos s'incline au survol comme la
  face et un bouton « Voir le dos » / « Voir la face » retourne la carte (clavier).
- Illustrations en **WebP uniquement** : le navigateur convertit chaque image avant l'envoi
  (`toCardImages`, `ui/toCardWebp.ts` : la grande, 2 400 px au plus de côté, et sa version
  réduite, 800 px, chacune en WebP, envoyées chacune par son URL présignée (`sendCardImages`) ;
  un WebP déjà à la bonne taille et léger part tel quel ; refus avec message si le navigateur ne
  sait pas encoder le WebP), dans l'éditeur comme dans l'envoi en masse. Tailles :
  `CARD_IMAGE_SIZES` (`large` 2 400, `small` 800, `sharp` 1 500). Sous 1 500 px de côté long,
  l'image est enregistrée avec un avertissement (« elle sera floue en carte agrandie », `sizeWarning`) ;
  l'envoi n'est jamais bloqué. `setCardImage(…, { version, smallKey })` pose la grande
  (`imageKey` / `imageKeyFull`) et la réduite (`imageKeySmall` / `imageKeyFullSmall`, migration
  `tcg_card_image_small`, ajout seul) ; sans réduite (image déjà sous 800 px), la réduite est
  retirée. La suppression d'une carte efface aussi les réduites. Le serveur refuse tout autre type (`CARD_IMAGE_TYPES`, clé `cards/<uuid>.webp`). Les
  illustrations déjà posées dans un autre format restent lisibles. Dans l'éditeur, une image se
  colle aussi : Ctrl+V n'importe où sur l'éditeur, ou bouton « Coller une image » (lecture du
  presse-papiers, le navigateur peut demander l'accord).
  Titre (`FitTitle`) : en majuscules, police Rajdhani gras et même effet que « POTOMON » au
  dos (italique, dégradé blanc → cyan, halo cyan) ; la
  taille baisse avec la longueur jusqu'à 13 px, puis le titre passe sur deux lignes.
- Cadrage : à droite de l'aperçu de l'éditeur (dessous sur écran moyen), `ImageFramer` montre la fenêtre d'illustration de la mise
  en page choisie (normale ou full art) ; on y fait glisser l'image et on règle le zoom. Chaque
  mise en page a son cadrage (`imageFrame`, `imageFrameFull`), enregistré avec la carte et
  appliqué partout où elle s'affiche (`frameFor` choisit le bon, `frameStyle` l'applique). Une carte
  sans cadrage full art à elle (cadrée avant la séparation) garde en full art celui de la carte
  normale ; « Reprendre le cadrage de la carte normale » le recopie. Une mise à jour qui n'envoie
  pas `imageFrameFull` (fichier `updates`) le laisse tel quel.
  Dézoom de la carte normale (images pensées pour la full art) : le zoom descend jusqu'à
  `FRAME_ZOOM.min` (0,25) ; « Image entière » règle le zoom qui fait tenir toute l'image dans la
  fenêtre (`fitZoom`) et la recentre. Sous 1, `object-fit: cover` rognerait l'image avant le
  zoom : `ZoomedOutImage` (client, lit les proportions de l'image une fois chargée) la place
  entière, en unités de conteneur (`zoomedOutStyle`, `ui/zoomed-out.ts`, module sans « use
  client » car `Art` est rendu côté serveur), au même endroit que le calcul de `glowPlacement` ;
  `ArtBackdrop` (`ui/cards.tsx`) met derrière elle la même image floutée et assombrie. À 1 et
  plus, rien ne change (`frameStyle`). La full art ne descend jamais sous
  `FRAME_ZOOM.fullMin` (1) : validation serveur, curseur, et `frameFor` qui retire le dézoom quand
  elle reprend le cadrage de la normale. La fiche enregistre toujours les deux cadrages : régler
  la normale ne déplace pas la full art. Le glisser suit la souris au pixel près, zoom comme dézoom
  (`framePointShift`, `ui/frame-drag.ts`, testé) ; les points lumineux suivent (`glowPlacement`).
- Lumières à placer (`glowPoints`, 12 au plus par carte), de sept types (`kind`, absent :
  point lumineux) : point lumineux (bloom qui clignote ; des yeux qui brillent…), arc électrique
  (`sparks` : arcs en zigzag qui crépitent autour d'un point, par flashs saccadés, sans halo ;
  taille : portée, vitesse : débit), rayons (faisceaux au fondu doux autour d'un point, très
  flous, deux couches qui tournent en sens contraire et une lueur au centre ; taille : longueur,
  vitesse : rotation) et trait
  lumineux (entre deux poignées, `x2`/`y2` ; bloom SVG diffus en quatre couches, grand halo, halo
  moyen, lueur, cœur fin blanc teinté, filtres calés sur toute la fenêtre (`userSpaceOnUse`) pour que le
  flou d'un trait horizontal ne soit pas rogné ; taille : épaisseur, vitesse : clignotement du trait
  entier, comme un point lumineux) et eau (`water` : zone ovale aplatie centrée sur le point,
  demi-largeur 2 × la taille et demi-hauteur 0,8 × la taille, `ZONE_SHAPES` ; une copie de
  l'illustration posée exactement sur elle, `imageRect` de `src/glow.ts`, y ondule en vagues
  horizontales par un filtre SVG de turbulence fondu sur les bords de l'ovale, avec des ronds dans
  l'eau qui s'élargissent et des scintillements de sa couleur ; taille : étendue, vitesse :
  ondulation, 0 : figée ; les vagues ondulent toujours, figées en mouvement réduit ; nouvelle
  zone : blanc bleuté `#dff4ff`, l'éditeur trace l'ovale en pointillés), onde de fusion
  (`shockwave` : zone ronde, rayon 1,5 × la taille ; à chaque cycle, flash au point puis onde de
  choc qui s'élargit jusqu'au bord en déformant l'image comme une loupe, copie de l'illustration
  agrandie de 8 % vue dans un anneau dont le rayon est animé par la propriété enregistrée
  `--tcg-shock`, bordée d'un anneau lumineux ; taille : portée, vitesse : fréquence, 12 s /
  vitesse) et tourbillon (`vortex` : zone ronde, rayon 1,2 × la taille ; six anneaux de copies
  de l'illustration fondus l'un dans l'autre, chacun tourné d'autant plus qu'il est près du
  centre, d'où une spirale ; la torsion se resserre et se relâche, lueur au cœur ; taille :
  étendue, vitesse : torsion, 40 s / vitesse). Lumières de zone : une copie de l'image calée
  dessus (`ImageCopy`), l'éditeur trace leur zone en pointillés. Toutes les autres
  animations ne bougent que sous le pointeur ; sinon, visibles au calme.
  Le point lumineux a
  une position en % de l'image, une taille de halo en % de la largeur de l'image (1 à 30), une
  couleur `#rrggbb` et une vitesse de clignotement de 0 (fixe) à 10 (durée d'un clignotement :
  6 s / vitesse, `glowPeriod` ; calé sur l'horloge par un délai négatif, les points de même
  vitesse clignotent ensemble). Accrochés à l'image et pas à la carte : `glowPlacement`
  (`src/glow.ts`, testé) refait le placement de l'illustration (`object-fit: cover`, cadrage
  `object-position`, zoom `scale`) pour savoir où tombe le point dans la fenêtre, d'après la
  taille réelle de l'image (lue une fois par URL, `useNaturalSize`) ; le point suit donc le
  cadrage, le zoom et la mise en page ; avec l'effet `parallaxe`, ils prennent le même mouvement
  que l'illustration (`tcg-vfx-plx-back`) et restent à leur place sur elle. Rendu (`GlowPoints`, client) : halo de sa couleur à
  décroissance douce (proche d'une gaussienne), étendu à 2,2 fois sa taille pour qu'aucun bord
  ne se voie, et petit cœur blanc teinté fondu, en fusion `screen`, sur l'illustration (fenêtre en carte normale, toute
  la carte en full art) ; un point clignotant ne clignote que sous le pointeur, sinon (planche,
  carte non survolée, mouvement réduit) il reste immobile à son niveau le plus faible. Fiche : à droite de la carte, deux onglets, « Image » (cadrage puis envoi)
  et « Points lumineux » (`GlowPointsEditor`), l'aperçu restant visible ; l'éditeur montre l'image entière,
  zoomable de 1× à 5× pour viser (curseur, ou molette autour du pointeur), et qu'on parcourt en
  la glissant ; un clic sans glisser pose un point ; un clic pose un point, un glisser le déplace, le point
  choisi se règle (couleur, taille, clignotement) ou se supprime. Une mise à jour sans
  `glowPoints` (fichier `updates`) les laisse tels quels.
- **Deux versions** (décidé le 2026-11-15) : chaque carte a une version normale et une version
  full art, appelée **Alt Art** (« AA », idée reprise du One Piece TCG), chacune active ou non
  (`hasNormal`, `hasFullArt`, au moins une ; `cardVersions`), avec son illustration (`imageKey`,
  `imageKeyFull` ; sans la sienne, l'Alt Art reprend celle de la normale, `imageKeyFor`) et son
  cadrage (`imageFrame`, `imageFrameFull`). L'Alt Art est une mention en plus de la rareté,
  possible pour toute rareté : `GameCard` affiche alors un badge doré « AA » en pied de carte,
  après la rareté. Full art = AA, toujours, y compris pour une carte qui n'existe qu'en full art
  (`isAltArt` ; décision de l'utilisateur du 2026-11-15, `ALT_ART_NEEDS_NORMAL` à `true`
  réserverait la mention aux cartes qui ont aussi leur version normale). Une AA garde les effets lumineux de sa
  carte (halo et effets de sa rareté, effets visuels et lumières communs aux deux versions).
  `layout` est la version montrée sur les planches : la normale si elle
  est active, sinon l'Alt Art (`resolveVersions` l'impose à l'enregistrement). Migration
  `tcg_card_versions` : chaque carte existante n'a d'active que la version de sa mise en page
  d'alors, et ses exemplaires possédés sont rangés dans cette version (valeurs calculées). Les
  points lumineux restent communs aux deux versions.
- Éditeur : sous l'aperçu, les boutons « Normale » / « Alt Art (AA) » choisissent la version
  montrée et réglée (barrée si inactive) ; dessous, deux cases côte à côte, « Normale active » et
  « Alt Art (AA) active », toujours visibles, activent chacune sa version en un clic, quelle que
  soit la version montrée (la dernière active ne se décoche pas). À droite, le cadrage et l'envoi d'illustration portent sur
  cette version (`confirmCardImageAction(id, key, version)`, `setCardImage(…, { version })`).
  Une mise à jour sans `hasNormal` / `hasFullArt` / `layout` (fichier `updates`, import) les
  laisse tels quels ; un `layout` envoyé seul active sa version.
- Illustration : celle de la version de la carte (`layout`) ou, à défaut, celle de son idée
  (`listIdeaImageUrls`). Les pages admin la signent directement (`cardImageUrls`, via `cardFaces`, clé `imageId` :
  id et version, une même carte pouvant paraître dans ses deux versions) avec `presignGetStable` (`@app/storage`) : l'URL
  reste identique pendant une fenêtre de 5 min (signée au début de la fenêtre, valable 15 min) et
  autorise la mise en cache (`response-cache-control: private, max-age=600`), donc le navigateur
  ne retélécharge pas les images d'une page à l'autre ; une nouvelle illustration a une nouvelle
  clé, donc une nouvelle URL. Sur les planches, les images se chargent à l'approche de l'écran
  (`loading="lazy"`) et les cartes hors de l'écran ne sont pas dessinées
  (`content-visibility: auto`).
- Petite et grande image : quand l'illustration a une version réduite (`smallImageKeyFor`),
  `cardFaces` donne la réduite en `imageUrl` et la grande en `card.imageUrlLarge`. La carte
  charge d'abord la réduite ; `SharpImage` / `useSharpSrc` mesurent l'image à l'écran (zooms,
  carte agrandie et densité de l'écran compris) au chargement, peu après et au redimensionnement,
  et passent à la grande dès qu'un pixel d'image couvrirait plus d'un pixel écran (`needsLarger`,
  `ui/sharp.ts`, testé) : planches, Potodex et booster restent sur la réduite, la carte agrandie
  (`CardZoom`, ×2,5) charge la grande. L'éditeur cadre sur la grande. Une illustration envoyée
  avant (sans réduite) s'affiche exactement comme avant. Liste des cartes dont l'image est trop
  petite (relevé du 16/11) : `~/OpenBot/Shared/potopia/cartes/images-trop-petites-2026-11-16.md`
  (hors dépôt).

**Boosters des membres** (sortie officielle, réglages retenus le 13/12/2026 ; module `games/tcg`,
`src/boosters.ts` pour le tirage, `src/member-boosters.ts` pour l'inventaire, `src/card-shop.ts`
pour l'achat de cartes et le désenchantement). Tout membre connecté, sets publiés seulement
(`TcgSet.publishedAt`, `listVisibleSets`, `assertVisibleSet` ; un admin voit et ouvre tous les sets).
Tout est vérifié côté serveur, en transaction, entrées validées par zod :

- **Tirage** (`drawMemberPack`, pur et testé ; `MEMBER_SLOTS`) : cartes 1 à 3 de toute rareté
  (PC 35 %, R 13 %, É 4 %, L 1 %, SR 0,2 %, SSR 0,1 %, commune le reste), carte 4 rare ou mieux
  (É 18 %, L 5,5 %, SR 1,2 %, SSR 0,3 %, rare le reste), carte 5 rare ou mieux (R 40 %, É 40 %,
  L 15 %, SR 4 %, SSR 1 % ; 19/12). Anti-répétition (19/12, `MEMBER_ANTI_REPEAT`,
  `memberCardWeight`) : jamais deux fois la même carte dans un paquet (rareté voisine si toutes
  celles de la rareté tirée y sont déjà) ; dans sa rareté, une carte déjà possédée pèse ×0,5, une
  SR/SSR jamais eue ×2, les autres ×1, puis ×0,25 si elle est sortie dans les 2 derniers paquets du
  membre dans ce set (`booster_openings.card_ids`). Garanties (`MEMBER_PITY`, `memberForced`) : SR exactement au 20e
  paquet d'un set sans SR (seule une SR remet le compteur à zéro, colonne `has_sr` ; une SSR non),
  SSR au 40e sans SSR, la SSR passe avant ; une SR/SSR des cartes 1 à 4 compte. Full art
  (`MEMBER_FULL_ART`, 19/12) : 5 % cartes 1 à 4, 10 % carte 5 (≈ 1 paquet sur 4), 50 % pour une SR/SSR dont la normale est
  possédée. Une SR/SSR jamais eue (aucune version) pèse ×2 (`NEVER_OWNED_HIGH_WEIGHT`). Une carte qui
  n'existe qu'en full art tombe comme les autres de sa rareté (poids 1, pas `drawWeight`), sans jet
  de version, et se reçoit en full art (règle générique, sur `hasNormal`/`hasFullArt`). Le paquet
  suivant est tiré d'avance comme pour les admins (`peekMemberBooster`) ; son empreinte ne dépend pas
  de la collection (acheter une carte ne le fait pas retirer).
- **Inventaire** (`booster_credits`) : 1 booster gratuit par jour de Paris (DAILY) et 1 bonus par
  jour (BONUS) si le membre a fini la partie du jour d'au moins un jeu du jour, DOUZE, TROIS ou
  Pose JoJo (`BONUS_BOOSTER_SOURCES` : événement d'activité `douze`, `trois` ou
  `pose`/`day_completed` publié depuis minuit à Paris, lu par `hasEventSince` de
  `@app/core` ; `payload.date` = jour de la partie, doit être celui de Paris : une partie de la
  veille finie après minuit ne compte pas ; un ancien événement sans `date` compte pour son jour
  de publication), pris d'un clic sur leur tuile de l'accueil (`claimFreeBooster`, jamais donnés tout seuls ;
  le bonus refusé `BONUS_LOCKED` tant qu'aucun jeu du jour n'est fini), sans doublon
  possible (unique). Un jour sans visite ne donne rien ; les boosters non ouverts restent.
  `openMemberBooster` consomme le plus ancien (mise à jour conditionnelle `opened_at IS NULL`, une
  ligne exactement), ouvre le paquet (collection, historique, journal) et relie le booster au
  paquet (`opening_id`), le tout dans une transaction, sous le verrou du joueur.
- **Achat de boosters** (`buyBooster`) : `BOOSTER_PRICE` = 10 000, `WEEKLY_PURCHASE_LIMIT` = 2 par
  semaine ISO de Paris (du lundi au dimanche, `parisWeekKey`). Débit `@app/economy` (`debit`, clé
  d'idempotence `booster:<userId>:<semaine>:<rang>`) dans la transaction qui ajoute le booster ;
  l'unicité `(user_id, kind, period, seq)` rend un 3e achat impossible même en parallèle.
- **Achat d'une carte manquante** (`buyMissingCard`, `CARD_PRICES`) : la version normale d'une
  carte numérotée d'un set publié que le membre n'a pas en normale (refus pour une carte qui n'existe
  qu'en full art) : C 2 000, PC 4 000, R 6 000, É 10 000, L 20 000, SR 40 000, SSR 80 000
  (barème C du 19/12, test `card-prices.test.ts`). Débit, carte et
  historique dans une transaction.
- **Désenchantement** (`disenchantCard`, `DISENCHANT_VALUES`) : un doublon d'une version (2
  exemplaires ou plus) devient C 20, PC 40, R 95, É 225, L 560, SR 1 400, SSR 3 750 (×1,25 le 19/12,
  pour garder la valeur moyenne d'un paquet malgré les cartes 4 et 5 revues) ; full art ×4
  (`FULL_ART_DISENCHANT_FACTOR`). Jamais sous 1 exemplaire (mise à jour conditionnelle
  `count >= 2`). Crédit `@app/economy` avec une clé d'idempotence unique par opération.
- Refus typés : `TcgShopError` (hérite de `CardInputError`), `code` NO_BOOSTER, WEEKLY_LIMIT,
  INSUFFICIENT_FUNDS, NOT_FOR_SALE, ALREADY_OWNED, NO_DUPLICATE et `status` 402/404/409, message en
  français. Sons de victoire SR/SSR (`drawVictorySounds`) et onglet « Sons » du Potodex
  (`getVictorySoundsDex`) ouverts à tous les membres ; leur gestion reste aux admins.

**Interface des membres** (`apps/web`, retenue le 2026-12-18 d'après le prototype validé ; rien
n'est gardé dans le navigateur, tout vient du serveur) :

- **Colonne de gauche** (layout `(platform)`) : sous le profil, sur une ligne, le bloc Boosters
  étroit (`LigneCompte`, `components/Boosters.tsx` : dos de carte + nombre à ouvrir, lien vers
  `/boosters`) et le solde (PotoCoin + montant, lien vers `/wallet` ; plus d'entrée « Ma monnaie »
  au menu). Menu : Accueil, Mon avatar, Potodex, Hauts-faits (si visibles), Mon inventaire,
  Administration (admins). Le layout lit `getBoosterStatus` (lecture seule ; une panne affiche 0
  sans casser le site). Sur toutes les pages, `BoostersDuJour` entre le compte et l'activité : le
  quotidien et le bonus (« À prendre », « Déjà pris ✓ », « 🔒 Finis un jeu du jour ») : un clic
  ajoute le paquet au stock du cadre avatar sans l'ouvrir, la tuile reste grisée « Déjà pris »
  jusqu'au lendemain. Le layout n'est pas rechargé par une partie jouée : chaque POST d'un jeu du
  jour (`games/{trois,douze,pose}/ui/api.ts`) émet `potopia:partie-jouee` et, tant que le bonus
  est verrouillé, le bloc relit `bonusDebloqueAction` (bonus disponible dès la fin du jeu). Activité récente compacte
  (`ActivityFeed compact` : lignes serrées, petit avatar, date courte `formatShort`, 16 lignes).
- **`/boosters`** : achat en haut (« Acheter », prix, « x/2 cette semaine » ; bouton grisé à la
  limite ou sans le solde), puis « À ouvrir : N » et la vraie ouverture (`BoosterOpener`, partagé
  avec l'admin : action `openMemberBoosterAction`, `remaining` = boosters à ouvrir, plus de bouton
  « encore » à 0), à la taille de la fenêtre (`.boosters-page .tcg-opening`, `globals.css`). Sets
  publiés seulement (le premier par défaut, `?set=` sinon, sous leur nom public). Le préchauffage
  ne reçoit que les cartes que le membre connaît (trouvées, prochain paquet).
- **`/potodex`** : le Potodex des sets publiés (un admin y voit ce que voit un membre), S1 affiché
  « Set de base ». Sous une carte possédée : l'étoile des favorites (une par carte) et, pour une
  version en 2 exemplaires ou plus, « Désenchanter · +gain » (`disenchantValue`). Sous une case
  normale pas encore eue : « Acheter · prix », d'après `listCardOffers` (cartes du set sans leur
  normale ; le prix laisse deviner la rareté, choix de l'interface). Confirmation avant achat et
  désenchantement ; refus du serveur (`TcgShopError`) affichés en français sous le bouton. Onglet
  « Sons » des sons de victoire découverts.
- **Server actions** (chacune commence par `actionMember()`, entrées validées par zod, refus
  attendus renvoyés `{ ok: false, error }`) : `openMemberBoosterAction`, `buyBoosterAction`
  (`app/(platform)/boosters/actions.ts`), `toggleFavoriteAction`, `buyCardAction`,
  `disenchantAction` (`app/(platform)/potodex/actions.ts`) ; `setPublishedAction`
  (`actionAdmin()`, `app/(platform)/admin/potodex/actions.ts`). Elles rafraîchissent le layout
  (solde, compteur).
- **Images des membres** (`lib/member-cards.ts`) : `cardFaces` lit les idées et les auteurs
  (admins seulement) ; pour un membre, `memberCardFaces` / `memberPackOf` présignent (URLs courtes,
  `presignGetStable`) les seules clés des cartes reçues des fonctions membres (`getPotodex`,
  `openMemberBooster`, `peekMemberBooster` : sets publiés). D'une idée, seulement son image (carte
  sans illustration propre) et le nom affiché de son auteur (« Idée de … »), jamais son texte ; note
  d'admin et lien d'idée retirés (`memberSafeCard`, testé). Sons
  de victoire des SR/SSR tirés pour le membre à l'ouverture (`withVictorySounds`), comme pour un
  admin.

**Boosters et Potodex des admins** (`/admin/boosters` et `/admin/potodex`, module `games/tcg`,
`src/boosters.ts` ; règles d'origine, gardées pour les essais). Décidé le 2026-11-13 :

- Un paquet donne 5 cartes d'un set (`BOOSTER_SLOTS`) : 3 cartes de base (commune 75 %, peu
  commune 25 %), 1 peu commune ou mieux (peu commune 70 %, rare 25 %, épique 5 %) et 1 carte
  chance (rare 55 %, épique 25 %, légendaire 12 %, SR 6 %, SSR 2 %). Ces taux de la carte chance
  (`CHANCE_RATES`) sont des **moyennes réelles, garanties comprises** (2026-11-14 : les garanties
  n'avantagent pas). Garanties (`BOOSTER_ODDS`, tout le réglage en une constante) : au plus tard
  au 20e paquet d'un set sans SR ni SSR (`SR_PITY`), la carte chance est une SR ou mieux (SR ou
  SSR selon leurs poids) ; au plus tard au 90e sans SSR (`SSR_PITY`, option A, confirmée
  par l'utilisateur), une SSR. Une SSR garantie au 30e paquet rendait 2 % impossible (au
  moins 1/30 = 3,33 % : le taux réel était d'environ 4,4 %). Pour retomber sur les taux annoncés,
  les poids de base de SR et SSR sont plus bas (`baseSr`, `baseSsr`), le reste va au prorata à
  rare, épique et légendaire (`chanceWeights`) ; calibrage par simulation, `pnpm booster:rates`
  (`games/tcg/scripts/booster-rates.ts`, graine fixe), vérifié par test (1 million de paquets,
  ±0,1 point). Option A confirmée par l'utilisateur le 2026-11-14. **Paquets de test de l'admin**
  (`openBooster(…, { test: true })`, utilisé par `/admin/boosters`) : une carte de chaque rareté
  haute (`TEST_PACK_RARITIES` : rare, épique, légendaire, SR, SSR ; `drawTestBooster`) pour
  essayer ouvertures, sons et effets ; notés `isTest`, ils ne comptent pas pour les garanties. Ils piochent dans TOUTES les cartes du jeu (réserve et tous les sets, avec ou sans image, « Doublon » compris ; `loadPool(…, test)`), sauf la corbeille ; décidé le 2026-11-24 (remplace le filtre du 2026-11-22). `/admin/boosters` montre donc l'ouverture même pour un set vide (« Aucune carte » seulement si tout le jeu est vide). `forcedChance` (garantie du prochain paquet), `drawChance`, `simulateChance`.
  Une rareté sans carte dans le set
  prend la rareté juste en dessous (puis la plus proche au-dessus). Doublons possibles. Seules les
  cartes du set tiré comptent (ni la réserve, ni la corbeille). **Version** : une fois les 5
  raretés et cartes tirées, chaque carte tirée qui a ses deux versions sort en Alt Art à 10 %
  (`ALT_ART_CHANCE`, choix de l'utilisateur du 2026-11-15), sinon en normale ; une carte à une seule
  version sort dans celle-ci (`drawVersion`). Tirée après la rareté, la version ne change ni les
  taux ni les garanties (vérifié par test : mêmes cartes qu'un tirage sans versions).
  **Carte qui n'existe qu'en full art** (décision de l'utilisateur du 2026-12-05) : dans sa
  rareté, elle pèse `ALT_ART_CHANCE` au lieu de 1 (`drawWeight`, `pickCard`) et sort toujours en
  full art ; sa full art n'est donc pas plus facile à avoir que l'Alt Art d'une carte à deux
  versions. Poids CALCULÉ depuis `ALT_ART_CHANCE` (une seule constante pour les deux). Un seul
  `rnd()` par carte : raretés, taux annoncés et garanties inchangés. Rareté faite de seules cartes
  full art : tirage normal (poids total nul : poids égaux). `poolKey` inclut `ALT_ART_CHANCE` :
  la changer fait retirer les paquets tirés d'avance.
- **Paquet tiré d'avance** (demande de l'utilisateur du 2026-11-18 : tout est prêt avant le clic) :
  le prochain paquet de chaque joueur, par set et type de paquet (test ou normal), est tiré par la
  même fonction, aux mêmes chances et garanties, et rangé dans `pending_boosters`. `peekBooster` le
  renvoie (le tire s'il n'existe pas) : recharger la page ne le change pas. `openBooster` le
  consomme (sous le verrou du joueur : jamais deux fois le même) puis tire aussitôt le suivant,
  renvoyé avec le paquet (`next`). Son empreinte (`poolKey` : id, rareté et versions des cartes
  tirables du set, et la garantie appliquée) est vérifiée à chaque lecture : carte supprimée,
  déplacée ou modifiée, carte ajoutée ou garanties changées, il est tiré à nouveau.
  `resetCollection` les efface. **Pas d'anti-triche** (choix de l'utilisateur du 2026-11-18,
  « on sera entre potes ») : le navigateur reçoit le prochain paquet avant de l'ouvrir (noms,
  raretés, versions, liens des illustrations) ; commentaire à `packOf`
  (`admin/boosters/pack.ts`), à fermer si le site s'ouvre au-delà des amis.
- `drawBooster` (tirage pur, testable), `openBooster` (ouvre le paquet tiré d'avance, ajoute les
  cartes à la collection, note le paquet, tire le suivant ; un paquet à la fois par joueur, sous
  verrou ; cartes renvoyées dans leur version tirée, `layout`), `getPotodex` (chaque version active de chaque carte du set, dans l'ordre des
  numéros, la normale puis l'Alt Art ; une version pas encore trouvée ne renvoie que son numéro et
  sa version ; `found` et `total` comptent les versions, `size` les cartes), `getCompletePotodex`
  (même Potodex, chaque version trouvée en un exemplaire, sans lire ni écrire la collection ; sert
  l'aperçu admin « Potodex complet », `/admin/potodex?complet=1`, avec un bandeau et sans remise à
  zéro), `getAllCardsPotodex` (onglet « Toutes les cartes » de cet aperçu, ouvert par défaut,
  `?complet=1&set=toutes` (`ALL_CARDS_CODE`) : toutes les cartes du jeu, tous sets et réserve,
  numérotées ou non, hors corbeille et doublons (`isDuplicateNote`), cases numérotées de 1 à n ;
  lecture seule), `resetCollection`
  (vide la collection de test et le journal, garanties comprises), `boosterPity` (paquets au
  plus avant la SR ou mieux et la SSR garanties, affichés sous le paquet). Toutes vérifient l'admin tant que
  c'est un test ; les paquets sont gratuits et illimités.
- `/admin/boosters` : choix du set, bouton « Ouvrir un paquet ». La page reçoit le prochain
  paquet (`peekBooster`) ; ses illustrations sont téléchargées puis décodées dès l'arrivée
  (`ui/card-preload.ts` : `decode()`, images gardées en mémoire), un cran de la barre
  « Préparation… » (délai de garde inchangé). Au clic, les cartes reprennent ces illustrations
  (même lien) : aucune requête d'image après le clic. Le paquet suivant, arrivé avec le tirage, est
  téléchargé aussitôt en basse priorité et décodé une fois toutes les cartes retournées (ou
  l'écran fermé). Filet : une carte tirée n'est montrée qu'avec son illustration décodée, au plus
  3 s d'attente (« Tirage des cartes… »). Rien n'est préchargé sur les autres pages (vidéo 5,2 Mo,
  modèle 1,1 Mo, code 3D : trop lourd pour chaque arrivée sur le site). L'écran d'ouverture
  (`BoosterOpening`, `ui/`) s'affiche aussitôt dans la fenêtre, pendant que le serveur ouvre le
  paquet (`openBoosterAction`) : 1) le paquet en 3D (`PackScene`, three.js et React Three Fiber,
  chargés à la demande), reflets irisés : clic gauche ou un doigt pour le tourner, clic droit ou
  deux doigts pour le déplacer, molette ou pincement pour zoomer (bornés, la page ne défile pas) ;
  petites icônes d'aide sous le paquet (version tactile sur écran tactile) ; 2) glisser le long de
  la ligne pointillée (85 % de la largeur) le découpe : un clic sur le ciseau fige le paquet tel
  qu'il est (rotation, zoom, déplacement, face visible devant ou au dos), et la position sur la
  ligne vient d'un rayon de la caméra jusqu'au plan de cette face ; lâchée avant la fin, la
  découpe est abandonnée, sa trace recule et le paquet se déverrouille. Une fois découpé, le
  paquet rejoint en douceur la pose de départ de l'animation (0,45 s), puis la caméra s'approche
  du haut du paquet jusqu'au plan exact de la vidéo de découpe à 1,40 s (caméra du script Blender
  `construire_ouverture.py`, hors dépôt), où la vidéo prend le relais (lecture × 1,25). Avant la
  découpe, la vidéo, calée sur ce plan serré, reste cachée (`data-waiting`) : sinon on la voyait
  « zoomée » tant que le paquet 3D n'était pas dessiné ; elle est calée au moment où elle apparaît
  dans la page (pas seulement quand `src` change). 3) quand les cartes de la vidéo sont posées,
  les 5 vraies cartes, de dos, se rangent côte à côte ; chacune est une vraie carte recto-verso
  (dos et `GameCard` montés l'un sur l'autre) ; un clic la retourne sans 3D réelle : le dos pivote
  jusqu'à la tranche (`tcg-flip-out`), puis la face part de la tranche (`tcg-flip-in`), un seul
  côté visible à la fois (avec `preserve-3d` et `backface-visibility`, Firefox montrait les deux :
  retournement « doublé ») ; le halo de rareté s'allume à mi-parcours, l'inclinaison et les
  reflets reviennent une fois la carte posée, le dos est alors caché. Aucune carte n'utilise
  `preserve-3d` ni `backface-visibility` (inclinaison `Tilt` à plat : perspective dans la
  transformation ; `CardFlip` cache le côté de dos par `data-back`) : la 3D réelle faisait
  disparaître cadre, nom et pastilles au survol dans Firefox. Test : `flat-3d.test.ts`. Chaque nouveau paquet repart de la vue d'origine
  (composant remonté). Le paquet 3D repasse aux couleurs du rendu Blender pendant l'approche, pour
  un relais sans saut. Safari joue la vidéo MP4 (le WebM transparent n'y marche pas) ; animations
  réduites (`prefers-reduced-motion`) : l'ouverture se joue quand même en entier (paquet, découpe,
  relais vidéo), seuls les mouvements secondaires sont adoucis (`openingPlan` de `ui/opening.ts` :
  pas de flottement du paquet ; cartes rangées et retournées sans transition).
- Aura des cartes (`ui/CardAura.tsx`, validée par l'utilisateur), réservée à l'ouverture des
  boosters : derrière chaque carte révélée, jamais ailleurs. Rendu WebGL : bruit simplex (vrilles
  qui tournent en sens contraire et s'éloignent en s'effaçant, lueur contre le bord) et étincelles
  indépendantes qui tourbillonnent (points WebGL au même dégradé radial que le canevas 2D d'avant,
  additionnés puis posés par-dessus ; l'écart de Chrome sur ce dégradé est mesuré une fois,
  `measureGradientGrowth`). Fluidité (17/11) : un seul contexte WebGL hors de la page
  (`OffscreenCanvas`) pour toutes les auras, compilé au chargement de la page des boosters
  (`warmUpAuras`, appelé par `preloadBoosterOpening`) ; chaque aura reçoit son image sans copie
  (`transferToImageBitmap`, canevas `bitmaprenderer`). Avant, un dégradé 2D par étincelle et par
  image (Firefox sous 20 im/s) et une compilation par aura (page figée 0,5 à 1,5 s à chaque
  retournement). Repli : étincelles au canevas 2D si les points WebGL ne suffisent pas ; contexte
  perdu : auras recréées à son retour ; sans WebGL ni `OffscreenCanvas` : pas d'aura animée,
  comme avant. Gradation par rareté (`PALETTES`) : rare = halo
  doux seul (CSS `tcg-aura-rare`), épique discrète, légendaire, SR bien plus fournie, SSR
  débordante (arc-en-ciel) ; commune et peu commune : rien. Une Alt Art prend l'aura de sa
  rareté. Toutes les auras tournent en continu, sans survol (tampon à 0,75 px par pixel CSS,
  30 im/s au plus), arrêt hors écran ; « réduire les animations » : aura présente mais immobile.
  La lueur remplit aussi l'arrière de la carte (inclinée, la carte ne laisse voir aucun vide) et
  s'éteint tout à fait avant le bord du canevas et avant celui de l'écran d'ouverture, qui la
  découpe (`outerFade`, `data-aura-bounds` ; lueur et étincelles : aucun bord droit visible). À l'ouverture, les lumières des cartes (clignotements, arcs, rayons) tournent
  aussi sans survol (`.tcg-opening-face` exclu des règles « au calme »). Partout ailleurs (planches, Potodex,
  carte agrandie, fiche), `GameCard` n'a qu'un halo doux de la couleur de la rareté au survol
  (`hoverHalo`, `.tcg-hover-halo`, plus fort pour les hautes raretés, sans particules, rien sans
  survol) ; l'ouverture le coupe (`hoverHalo={false}`).
- Carte ouverte en grand (`ui/CardZoom.tsx`, Potodex et ouverture des boosters) : la carte est
  mise en page directement à sa grande taille (`zoom` CSS, `zoomToFit`) et non grossie après coup
  par `transform: scale`, qui gardait la netteté de la petite carte (titre et illustration flous,
  surtout pendant l'inclinaison 3D). L'illustration est l'image d'origine (URL présignée, pas de
  miniature). Dialogue modal (`showModal`, au-dessus de toute la page sans portail) ; fermeture
  par clic à côté, Échap ou le bouton ; pas d'aura. À l'ouverture d'un booster, un clic sur une
  carte déjà retournée l'ouvre en grand (avant, le clic la retourne).
- Préchargement : en arrivant sur la page, `preloadBoosterOpening` télécharge le code 3D, le
  modèle et la vidéo (gardés un jour par le navigateur, `headers()` de `next.config.ts`) ; les
  illustrations des 5 cartes se chargent dès le tirage. Fichiers : `public/tcg/ouverture/`
  (`paquet.glb`, `ouverture.webm` avec transparence, `ouverture.mp4` sur fond `#0b0b2a`).
- Préchauffage (17/11) : Chrome (Skia Graphite) compile un programme GPU la première fois qu'il
  dessine chaque sorte de calque ; sans rien de plus, la 1re ouverture se figeait 0,3 à 1,2 s à
  l'arrivée des cartes et aux retournements. Dès la page affichée, `BoosterOpener` monte
  `BoosterWarmUp`, par étapes (`warmUpSteps`) : la vidéo, les cartes de dos qui en sortent, puis des
  cartes fictives par paquets de 5 (une par place, comme un vrai paquet), une par allure du set
  (`warmUpLooks` : rareté × mise en page, chaque effet visuel et chaque sorte de lumière ; aucun
  contenu de carte), qui se retournent et se posent avec leur aura, au format et à la place de
  l'écran d'ouverture. Chaque étape est dessinée (2 images), annoncée, et la suivante attend une
  image : la page repeint entre deux compilations. Rendu `filter: opacity(0.0019)` : dessiné et
  composé en entier, mais chaque pixel bouge de moins d'un demi-niveau et garde sa valeur (0 pixel
  changé, Chrome et Firefox). Le film du paquet compile aussi d'avance sa variante sans vernis (fin
  de l'approche) ; les faces des cartes se montent une par image.
  Le rebond de la boule de l'en-tête (`SpinOrb`, reflet `.orb-glint`) a le même souci (~0,5 s à
  sa 1re compilation) : la page occupée par ce préchauffage la repoussait au rebond qui suit le
  clic, pendant le paquet. `BoosterOpener` monte donc aussi `OrbWarmUp` (même voile,
  `.orb-warm-up`) : les effets du rebond, à sa cadence, jusqu'à deux rebonds de suite sans image
  de plus de 50 ms (au plus 10, `components/orbWarmUp.ts`). Rien sur les autres pages.
  Barre (18/11) : pendant le préchauffage, le bouton « Ouvrir un paquet » est désactivé
  (`aria-busy`), affiche « Préparation… » (même largeur) et une barre au bas du bouton, couleur du
  texte du thème, qui avance d'un cran par étape, plus un pour la boule (`warmUpProgress`). Il
  redevient cliquable à la fin, ou après `WARM_UP_GUARD_MS` (12 s) ou un préchauffage planté
  (le rebond continue alors seul). Set déjà préchauffé dans l'onglet (retour sur la page,
  rechargement : `sessionStorage`), « Ouvrir un autre paquet » : pas de barre. Au rechargement
  complet, le HTML du serveur ne sait pas que le set est chaud : un script en ligne
  (`prewarmScript`, `components/boosterWarmMemory.ts`) lit `sessionStorage` avant la 1re image et
  pose `data-prewarmed` sur le bloc du bouton ; `globals.css` garde alors l'allure normale jusqu'à
  l'hydratation (même principe qu'un anti-flash de thème). Arrivée à froid : barre dès la 1re image.
- Bruitages : vrais sons de Pokémon TCG Pocket (`public/audio/tcg/`, liste dans
  `ui/booster-sound-files.ts`, sources dans `TCG assets/sons/sources.csv` hors dépôt), joués par
  `ui/booster-sounds.ts` (Web Audio) : prise en main du paquet, déchirure jouée par petits grains
  du vrai son tant que la découpe avance (plus fort si plus vite), ouverture, cartes qui se posent,
  retournement puis révélation selon la rareté, de plus en plus forte (1, 2, 4 losanges ; 1 et 3
  étoiles ; couronne pour la SR ; révélation « immersive » pour la SSR). Toute Alt Art se révèle
  avec le son de la SSR, quelle que soit sa rareté (`revealRarity`), son halo restant celui de sa
  rareté (carte full art seule comprise). Téléchargés et décodés
  dès l'arrivée sur la page (`preloadBoosterSounds`, à côté de `preloadBoosterOpening`) ; volume
  du site appliqué en fin de chaîne, même pendant un son long.
  modèle et la vidéo (gardés un jour par le navigateur, `headers()` de `next.config.ts`) ; le
  modèle, libéré au relais vidéo, est rechargé quand les cartes arrivent (« Ouvrir un autre
  paquet » immédiat) ; les illustrations des 5 cartes se chargent dès le tirage. Fichiers : `public/tcg/ouverture/`
  (`paquet.glb`, `ouverture.webm` avec transparence, `ouverture.mp4` sur fond `#0b0b2a`), tous
  trois produits par la version v5 du script Blender (hors dépôt, dossier
  `Animation paquet de cartes/v5/`, textures refaites par `construire_textures_v5.py`) : couleurs
  proches de l'original mais franches, sans voile (noirs plus profonds, peu de reflets du studio,
  irisation et vernis limités aux soudures et légers, halo de la vidéo seulement sur les zones
  très claires), paquet plat (bombé 0,12) de
  2 × 3,27 m, soudures du haut et du bas identiques, courtes et nettes (stries répétées à leur
  résolution d'origine, jamais étirées), partie centrale allongée de 8 %, soudures légèrement
  ondulées d'avant en arrière seulement (vue de face, la silhouette reste droite). La ligne
  pointillée est à y = 1,39238 (`CUT_Y`) et le plan serré du relais (`VIEW_CUT`) la suit ; la
  vue de départ ne change pas. Modèle et vidéo doivent toujours venir du même
  rendu, sinon le relais saute : leurs URL portent `?v=` (`ASSETS_VERSION` de `BoosterOpening`),
  à augmenter à chaque nouveau rendu pour que le cache d'un jour ne garde pas l'ancien modèle.
  Encodage de `ouverture.webm` (depuis la séquence PNG du rendu) : une image clé toutes les
  6 images (0,2 s), donc une à 1,4 s (`VIDEO_START`). Avec des images clés à 0 et 3,7 s
  seulement, Firefox sautait directement à 3,7 s (cartes posées) : plus d'animation entre la
  découpe et les cartes. Commande : `ffmpeg -framerate 30 -i img_%04d.png -c:v libvpx-vp9
-pix_fmt yuva420p -crf 28 -b:v 0 -g 6 -keyint_min 6 -auto-alt-ref 0 -row-mt 1
-metadata:s:v:0 alpha_mode=1 ouverture.webm`.
- Bruitages synthétisés dans le navigateur (`ui/booster-sounds.ts`, Web Audio, aucun fichier) :
  froissement en saisissant le paquet, déchirure qui suit la souris, souffle de lumière à
  l'ouverture, cartes qui se posent, retournement suivi d'une note ou d'un arpège selon la rareté.
  Chaque son varie un peu à chaque fois ; volume du site respecté.
- Sons de victoire (`src/victory-sounds.ts`, tables `tcg.victory_sounds` et
  `tcg.heard_victory_sounds`, migration `tcg_victory_sounds`, ajout seul) : au retournement d'une SR
  ou d'une SSR, un son de victoire part EN MÊME TEMPS que les bruitages de rareté (même geste ; la SR
  prend le favori « Affinage SR 2 », `reveal-sr-affinage.mp3`), 25 s au plus avec fondu sur les 3
  dernières (`VICTORY_MAX_S`, `cappedGain` de `ui/booster-sounds.ts`) ; le son propre d'une carte
  passe avant et joue seul. Tiré côté serveur à l'ouverture du paquet (`withVictorySounds` de
  `admin/boosters/pack.ts`, jamais pour le paquet tiré d'avance) : par joueur, un son jamais entendu
  au hasard jusqu'à les avoir tous découverts, puis vrai hasard (`pickVictorySound`,
  `drawVictorySounds`). Lu par `<audio>` comme le son propre (fondu quand une autre carte se
  retourne ou qu'on quitte l'ouverture). Potodex `?onglet=sons` : sons découverts et « N / total »,
  onglet absent tant qu'aucun n'est découvert (`showVictorySoundsTab`) ; mode complet : tous. La
  liste n'est pas dans le dépôt : `/admin/sons-victoire` synchronise un dossier (`liste.json` de
  Poto-Son + mp3 ; `planVictorySync` garde les `ecarte: false`, n'envoie que les nouveaux ou
  changés ; `syncVictorySounds` désactive les retirés sans les supprimer). Clés
  `sounds/victory/<uuid>.mp3`, 6 Mo au plus. La remise à zéro de la collection de test les vide.
- Musique du Traîneau express (event de Noël) : clé fixe `event/noel-2026/musique.mp3` (MP3, 10 Mo
  au plus), envoyée par un admin depuis `/traineau` (`POST /api/admin/traineau/musique`, PUT
  présigné), jamais dans le dépôt ; absente : jeu muet.
- `/admin/banc-cartes` : banc d'essai du rendu des cartes (`CardBench` de `@app/tcg/ui`), en
  lecture seule. Les 80 premières cartes du jeu (hors corbeille, celles à son propre en tête),
  en une carte, en rangée de 5
  comme à l'ouverture d'un booster (même balisage `.tcg-opening-*`, auras, taille par `zoom` ou
  par `transform`, bouton « Rejouer le retournement », avec le son propre de la première carte
  dans la version affichée) ou en planche figée de 40. Rareté, version et effets
  forçables. Strates à couper une à une (attribut `data-sans` du banc, règles `.tcg-bench` de
  `tcg.css`) : 3D, inclinaison, holo, effets, cadre, filets, bandeau, encadrés, pied, pastilles,
  halo, fusions, filtres, masques, animations ; la carte porte pour cela des repères
  `tcg-strate-*` (v5). Compteur d'images par seconde, d'images longues (> 50 ms) et de la pire
  image. Sert à trouver dans le vrai navigateur de l'admin ce qui fait disparaître une partie
  d'une carte ou ce qui ralentit (`test/card-bench.test.ts` vérifie que chaque strate a sa règle).
- `/admin/potodex` : toutes les cartes du set, chaque version à part (case « AA » pour l'Alt
  Art), celles trouvées avec leur nombre d'exemplaires, les autres en noir avec seulement leur
  numéro (et « AA » pour une Alt Art) ; compteur « versions trouvées/total », paquets ouverts,
  bouton « Remettre à zéro ». Bouton de publication du set affiché (`PublishButton`,
  `setSetPublished`, après confirmation) : « Publié (visible des membres) · retirer » ou « Non
  publié (admins seulement) · publier » ; les brouillons portent « (brouillon) » dans les onglets. Paginé : 12 cases par page (`POTODEX_PAGE_SIZE`, 24 avant le 27/11 ; `?page=`, `paginate`,
  barre `Pagination` de l'admin des cartes avec `prefetchNeighbours` : pages voisines préchargées en
  entier, le clic n'attend plus le serveur), et seules les illustrations de la page affichée sont signées ; cases de
  220 px. Miniatures et grande carte passent par `Scaled` : boîte à la
  taille finale (`CARD_WIDTH`/`CARD_HEIGHT` de `@app/tcg/ui`), carte mise à l'échelle par
  `transform`. Pas de `zoom` : sous Firefox, il décale les calques 3D d'une carte vivante
  (survol, grande carte) ; et une boîte zoomée qui reçoit une largeur rapetisse elle aussi, la
  carte déborde et `content-visibility` la rogne (l'ancien bug des cartes coupées). La case
  garde `overflow-clip-margin: 40px` : inclinée au survol, la carte dépasse un peu (Firefox avance
  ses calques en perspective) et ses pastilles de mana et de puissance restent entières. Une carte
  trouvée est un bouton (`PotodexCard.tsx`) : clic, toucher ou Entrée l'ouvre en grand, vivante,
  dans un `<dialog>` modal (taille adaptée à l'écran par `zoomToFit`, fermeture par clic à côté,
  Échap ou bouton, focus rendu à la miniature) ; la grande carte n'est rendue qu'à l'ouverture. Le Potodex passera dans le menu de
  gauche, sous l'inventaire, quand les boosters ouvriront aux membres.

## Avatars et place

Chaque membre a un avatar pixel art composé à partir des sprites du projet LPC (Universal LPC
Spritesheet Character Generator). Seules ses données sont reprises (PNG, définitions JSON,
palettes), jamais son code (GPL) : le compositeur est fait maison.

**Import des assets** (`pnpm assets:import`, script `scripts/import-lpc.ts`, relançable).

- Clone partiel du repo LPC, épinglé sur un commit (`--ref` pour en changer), dans `.cache/lpc/`
  (gitignoré) : définitions, palettes et uniquement les PNG de base des 5 animations retenues
  (`idle`, `walk`, `sit`, `jump`, `emote`). Les variantes de couleur précalculées, rangées dans des
  sous-dossiers `<animation>/`, ne sont pas prises.
- La catégorie vient du `type_name` de chaque définition, traduit par `TYPE_TO_CATEGORY`
  (`packages/avatar-assets/import/lpc.ts`). Armes, boucliers, carquois, outils, bijoux, épaules,
  bras et les pièces secondaires (liserés, surcouches, accessoires de chapeau) sont écartés. Seules
  les têtes humaines masculine et féminine et 6 expressions de visage sont gardées
  (`ALLOWED_ITEMS`), avec nez et sourcils ; ni oreilles, ni têtes non humaines.
- Un élément n'est proposé pour une morphologie que si chacun de ses calques y existe avec les 5
  animations, au même nombre de frames que le corps de référence. Le script affiche chaque élément
  écarté avec sa raison.
- Sortie versionnée dans `packages/avatar-assets` : `sprites/` (les PNG retenus, à leur chemin LPC)
  et `data/` (`catalog.json`, `palettes.json`, `credits.json`, ignorés par Prettier).
- Les capes n'ont ni `sit`, ni `jump`, ni `emote` : elles sont admises par `ANIMATION_FALLBACKS`
  (`emote` reprend les frames d'`idle`, `sit` et `jump` ne les dessinent pas, comme le générateur
  LPC). Aucune robe ni aucun sac à dos ne remplit la règle des 5 animations.
- Morphologies : homme et femme seulement (`MORPHS`) ; les autres morphologies LPC (ado, enfant,
  musclé, enceinte) ne sont pas importées.

**Compositeur** (`packages/avatar`, même code dans le navigateur et sur le serveur).

- Config : `{ v: 1, morph, skin, eyes, items: { <catégorie>: { id, colors? } } }`. La peau et les
  yeux se choisissent une fois : tout emplacement de couleur du matériau `body` (corps, tête,
  visage) prend `skin`, tout emplacement `eye` prend `eyes`.
- Règles : un élément par catégorie, corps et tête obligatoires, une robe retire le pantalon,
  élément compatible avec la morphologie (et avec la tête pour les visages, dont le chemin contient
  `${head}`).
- Tous les calques des éléments choisis sont triés par zPos (tri stable), puis dessinés avec un
  palette swap : chaque teinte du dégradé de base du matériau est remplacée par la teinte de même
  rang de la couleur choisie.
- Sortie : une planche unique de 5 animations × 4 directions (haut, gauche, bas, droite), frames de
  64 px (`sheetLayout`).
- Lecture et écriture des PNG : `createImageBitmap` et canvas côté navigateur, sharp côté serveur
  (`@app/avatar/server`, déjà présent avec Next et compatible Vercel).
- `configHash` : SHA-256 du JSON canonique de la config, de la version du rendu et du commit LPC.

**Données** (module core) :

- `Avatar` : userId (PK), config (Json), configHash, sheetKey (`avatars/<userId>-<hash>.png`),
  phrase (facultative), updatedAt.
- `UserAvatarItem` : userId, itemId, acquiredAt. Vide pour l'instant : tous les éléments sont
  `unlock: "free"`, la validation exige déjà la possession des autres.

**Cycle de vie.**

- Première visite : `ensureAvatar` crée un avatar aléatoire mais cohérent (tête humaine assortie à
  la silhouette, couleurs naturelles), sans événement d'activité. Il recompose aussi la planche si
  le catalogue a été réimporté (empreinte différente) et supprime alors l'ancienne planche. Les
  membres pas encore revenus reçoivent le leur via `ensureMissingAvatars` : 5 à la fois, tirés au
  hasard et en parallèle (un échec n'empêche pas les autres), après la réponse du dashboard.
- Éditeur (`/avatar`) : aperçu composé dans le navigateur à partir de `public/avatar-assets`
  (copie des sprites faite par la tâche `generate` d'`apps/web`, gitignorée).
- Enregistrement (server action) : validation zod puis catalogue (`checkConfig`), composition,
  envoi dans R2 (`putObject`, `Cache-Control: immutable`), upsert, événement `avatar/updated`, puis
  suppression de l'ancienne planche. Même config : rien ne se passe.
- Phrase (`/avatar`, carte « Ma phrase », server action séparée) : `setAvatarPhrase` la ramène sur
  une ligne (retours à la ligne et caractères de contrôle → espaces, espaces réduits), refuse plus
  de `AVATAR_PHRASE_MAX` (60) caractères ; vide = pas de phrase. Pas d'événement d'activité : elle
  n'apparaît que sur la place. Changer d'avatar la garde.
- Lecture : `GET /api/avatars/[userId]/[hash]` (requireMember) vérifie que l'empreinte est la
  courante puis redirige (302) vers une URL GET présignée de 15 min. La redirection est gardée
  10 min (`private, max-age=600`), moins longtemps que la validité de l'URL ; une nouvelle planche a
  toujours une nouvelle URL, grâce à l'empreinte.
- Vercel : `outputFileTracingIncludes` embarque `public/avatar-assets` dans les fonctions, qui
  composent les planches. Les sprites décodés sont gardés en mémoire dans un cache LRU borné à
  64 Mio (`DEFAULT_SPRITE_CACHE_BYTES`, `packages/avatar/src/server.ts`) : décodé, le catalogue
  entier pèserait ~450 Mo par instance.

**La place** (sous la grille des apps).

- Scène canvas qui remplit la hauteur restante de l'écran (280 px au moins), vue de dessus, décor dessiné en code (arbres, fontaine, bancs,
  chemin). Simulation 100 % locale (`ui/place/sim.ts`) : chaque navigateur a sa propre scène.
- Errance : marcher vers un point (horizontale puis verticale, donc 4 directions), pause, repartir.
  Tri d'affichage par position verticale, décor compris.
- Membres inactifs depuis plus de 3 jours (dernier événement ou dernière session) : assis, « zzz ».
- Survol : pseudo. Clic : saut et bulle (sa phrase s'il en a une, sinon une réplique au hasard).
- Phrase du membre : son personnage la dit 5 s, une première fois dans les 25 s après l'affichage,
  puis toutes les 30 à 75 s (pas quand il dort, sans couper une autre bulle), et tout de suite
  quand elle change. Bulle trop large pour la scène : tronquée par « … ».
- `GET /api/place?since=` (requireMember) renvoie les membres (URL de leur planche, phrase,
  dernière activité) et les événements depuis `since` (10 min au plus). Le client l'appelle toutes les 30 s :
  un avatar modifié change de planche sans recharger la page, et chaque événement déclenche une
  réaction (`REACTIONS` : `avatar/updated` → émotion, 3 sur 3 à TROIS → confettis, « Douze. » à DOUZE…).
  - `listEventsSince` reprend 10 s avant `since` (`EVENT_COMMIT_GRACE_MS`) : un événement validé
    après coup n'est pas perdu. Le prochain `since` est la date du dernier événement livré, et la
    place ne joue chaque événement qu'une fois (dédoublonnage par id).
  - Seuls les champs utiles aux réactions sont relayés (`PLACE_PAYLOAD_FIELDS`), jamais le payload
    brut des événements.
- Pause quand l'onglet est caché (requestAnimationFrame, et pas d'appel réseau). Si l'appareil
  demande moins d'animations : personnages immobiles, ni saut ni confettis. Scène `aria-hidden` :
  les mêmes informations sont dans le fil d'activité.

**Crédits.** `/credits` liste chaque élément importé (auteurs, licences, liens) depuis
`credits.json`, avec le lien vers le repo LPC et le commit importé. Lien depuis la place.

## Tests (Vitest)

- **economy** (sur un vrai Postgres) :
  - même clé d'idempotence = un seul crédit ;
  - débits concurrents sans solde négatif ;
  - le solde est égal à la somme du ledger ;
  - le trigger bloque bien UPDATE et DELETE.
- **ideas** :
  - un non-admin reçoit 403 sur la lecture d'une idée ou d'une image ;
  - validation des entrées ;
  - plafond de 30 demandes d'envoi d'image par heure, purge des uploads abandonnés ;
  - image dont le type ne correspond pas à celui annoncé refusée ;
  - idée exemple (`SHOWCASE_IDEA_ID`) lisible sans être admin, aucune autre ;
  - clé R2 générée côté serveur, et refus d'une clé fournie par le client ou émise pour un autre
    utilisateur.
- **avatars** :
  - import : un élément sans l'une des 5 animations, sans la morphologie ou au mauvais nombre de
    frames est écarté ; les calques multiples gardent leur zPos ;
  - compositeur : ordre des calques par zPos, éléments multi-calques, robe qui retire le
    pantalon, peau appliquée au corps et à la tête ;
  - validation : élément inexistant, incompatible ou non possédé, couleur hors palette refusés ;
  - empreinte : même config, même hash ; config modifiée, nouveau hash ;
  - enregistrement : planche dans R2, événement, ancienne planche supprimée.
- **accès** :
  - un non-membre du serveur Discord est refusé partout ;
  - la session est révoquée après la revérification ; une panne Discord ne révoque qu'après 24 h ;
  - un membre ne peut pas changer son pseudo ou son image par l'API Better Auth ;
  - chaque route et chaque page est bien protégée (`apps/web/test/access.test.ts`).
  - connexion de développement : fermée en production et sur Vercel, compte de l'admin s'il
    existe sinon « Dev local », cookie mal signé refusé (`packages/core/test/dev-login.test.ts`).
- **db** : contrôle des frontières (SQL brut, toute méthode Prisma, destructuration, types,
  imports dynamiques) et faux positifs écartés.
- **storage** : clés, présignatures, objets (sur le stockage S3 local).
- **jeux** : voir les README de TROIS, d'Agents Doubles, de Pose JoJo et de DOUZE ; **tcg** : vote ouvert aux membres,
  numéros stables, mots-clés et négations.
- **cartes, filet de sécurité** (refonte du rendu, étape 2) :
  - `games/tcg/test/card-budget.test.tsx` (avec `pnpm test`) : plafond d'éléments par carte, aucune 3D
    réelle (`preserve-3d`, `backface-visibility`), strates repérées (`tcg-strate-*`) présentes, fusions
    de couleurs (`mix-blend-mode`) plafonnées par fichier, animations de `tcg.css` limitées à
    transform/opacity (exceptions listées). Cliquet : une étape peut baisser ces plafonds, pas les monter.
  - banc de rendu `games/tcg/test/rendu` (Vitest navigateur, Firefox + Chrome invisibles, job CI
    « Rendu des cartes » dans l'image Playwright) : chaque rareté, normale sans effet et full art à
    3 effets, au repos et inclinée au survol, animations figées ; capture comparée à la référence
    (tolérance 1 % de pixels) et strates toutes visibles dans la carte au survol. Références prises
    sous Linux : `pnpm test:rendu:docker` (Docker) compare en local, `pnpm test:rendu:docker --update`
    les renouvelle après un changement voulu (à regarder avant de les versionner) ; un échec dépose
    captures et écarts dans `games/tcg/test/rendu/.echecs` (local) ou dans les artefacts du CI.

## Étapes de réalisation

- [x] 1. Init : monorepo, `packages/config`, Turbo, Prettier, `.env.example`, `docker-compose.yml`.
- [x] 2. `packages/db` : assemblage des schémas, Prisma, migration initiale (triggers, CHECK), seed
      fictif.
- [x] 3. `packages/core` : Better Auth + Discord + contrôle d'appartenance au serveur, users, guards,
      registre, activité, notifications, et leurs tests.
- [x] 4. `packages/economy` : ledger, wallets, et leurs tests.
- [x] 5. `packages/storage` et `packages/ui` : client R2, presign, thème sombre, primitives.
- [x] 6. `apps/web` : login, `/refused`, header avec cloche, dashboard façon Odoo responsive, page
      admin de la monnaie.
- [x] 7. `packages/ideas` : formulaire, upload, pages admin, et leurs tests.
- [x] 7b. `games/trois` : intégration du jeu TROIS (identité Discord, classement, activité).
- [x] 8. Finitions : `check:boundaries`, CI GitHub Actions, README complet.
- [x] 9. Avatars pixel art (assets LPC, compositeur, éditeur) et place du dashboard.
- [x] 10. `games/agents` : Agents Doubles, jeu coopératif à deux, tour par tour, classement des
      duos.
- [x] 11. `games/tcg` : vote du design des cartes ouvert aux membres (`/cartes`), Ma monnaie
      (`/wallet`), exports JSON admin.
- [x] 12. Audit du 2026-10-25 : sécurité (profil, panne Discord), déploiement, pages d'erreur,
      fuseau horaire, limites d'envoi, corrections des jeux.
- [ ] 13. `games/tcg` : cartes du jeu (sets, cartes, catalogue d'effets, admin `/admin/cartes`,
      import), puis boosters, collection, decks et parties.
- [ ] 15. `games/pose` : Pose JoJo, pantin articulé à mettre dans une pose célèbre, 3 poses par jour,
      classement (base `pose`) ; la récompense en monnaie reste à faire.
- [ ] 16. `games/douze` : DOUZE, douze épreuves par jour (base `douze`), classement ; ouvert
      dès sa mise en ligne.

## Hors périmètre (pour l'instant)

L’intégration native de GOTY Party est définie dans le
[plan d’intégration](PLAN_INTEGRATION_GOTY_PARTY.md) et le
[contrat fonctionnel](CONTRAT_FONCTIONNEL_GOTY_PARTY.md). Le serveur couvre préparation,
pronostics, cérémonie et snapshots ; l’interface, la synchronisation navigateur et les routes
HTTP sont intégrées, ainsi que les notifications et la documentation d’exploitation.
La recette finale et la mise en service restent à réaliser.

Côté cartes : boosters, collection, decks et parties (étape 13, à venir). Pas de récompense en
monnaie dans TROIS pour l'instant.

## Environnement de dev

- Le projet doit être sur un **disque local**. Un partage réseau SMB refuse les liens symboliques
  dont pnpm a besoin.
- Docker Desktop doit être lancé pour les services locaux (`pnpm db:up`) : Postgres et un stockage
  compatible S3 (RustFS) qui remplace R2. `R2_ENDPOINT` pointe dessus ; en prod il reste vide et
  l'endpoint R2 du compte est utilisé. Le bucket local se crée avec `pnpm storage:init`. MinIO n'est
  plus publié en image Docker, d'où RustFS.
- `pnpm dev` lance l'app sur `http://localhost:3000`. `next.config.ts` charge le `.env` de la
  racine (Next ne lit sinon que celui de `apps/web`).
- Tailwind n'analyse pas `node_modules` : `app/globals.css` déclare chaque dossier de composants des
  packages avec `@source`, un par un (un glob du type `packages/*/ui` n'est pas pris en compte).
  Ajouter une ligne pour tout nouveau package qui a un dossier `ui/`.
- Après l'ajout d'un package au monorepo : `pnpm install`, puis redémarrer `pnpm dev`. Si Next ne
  trouve toujours pas le package, vider son cache de dev (`apps/web/.next/dev`), qui garde les échecs
  de résolution d'un lancement à l'autre.
