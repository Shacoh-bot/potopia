# Plateforme de mini-jeux pour un serveur Discord

Un portail web réservé aux membres d'un serveur Discord : connexion avec Discord, monnaie interne
(« Ma monnaie »), fil d'activité, notifications, avatars pixel art qui se promènent sur une place
commune (et y disent la phrase choisie par leur membre), boîte à idées, vote du design des futures cartes, et des jeux : **TROIS** (un Wordle
français à 3 mots par jour), **Agents Doubles** (jeu d'espions coopératif à deux), **Pose JoJo**
(mettre un pantin articulé dans une pose célèbre de JoJo), **Morpion** (duels entre membres) et
**DOUZE** (douze épreuves par jour autour du nombre 12). Le nom affiché
et celui de la monnaie viennent de `packages/config/brand.ts`.

- Choix techniques et règles d'architecture : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Étapes de réalisation : [docs/ROADMAP.md](docs/ROADMAP.md)
- Intégration de GOTY Party (lots 1 à 6 réalisés) :
  [plan d’action](docs/PLAN_INTEGRATION_GOTY_PARTY.md) et
  [contrat fonctionnel](docs/CONTRAT_FONCTIONNEL_GOTY_PARTY.md).
  Le [module GOTY](games/goty/README.md) propose l’interface `/goty`, la préparation,
  les imports CSV/XLSX, IGDB facultatif, les pronostics, la télécommande et l’écran TV.
  Les notifications internes sont intégrées et le [guide d’exploitation](docs/EXPLOITATION_GOTY_PARTY.md)
  décrit configuration, médias, sauvegarde/restauration et diagnostic. Recette finale et mise
  en service sont suivies dans le [bilan de recette](docs/RECETTE_GOTY_PARTY.md) : contrôles locaux
  et restauration fictive réalisés, validation terrain et autorisation de publication restantes.

**Stack** : monorepo pnpm + Turborepo, TypeScript strict, Next.js 16 (App Router), Tailwind v4,
PostgreSQL + Prisma 7, Better Auth (Discord), stockage S3 (Cloudflare R2 en prod, RustFS en
local), Vitest. Hébergement prévu : Vercel + Neon + R2.

---

## Lancer le projet en local

### Prérequis

- **Node.js 22 ou plus** (24 recommandé) et **pnpm 10** : `corepack enable` installe la bonne
  version de pnpm (déclarée dans `package.json`).
- **Docker Desktop**, lancé : il fait tourner Postgres et le stockage S3 local.
- Une **application Discord** (gratuite), voir [Configurer Discord](#configurer-discord).
- Sous Windows : le projet doit être sur un **disque local**. Un partage réseau refuse les liens
  symboliques dont pnpm a besoin.

### Étapes

```sh
pnpm install
cp .env.example .env        # puis remplir les variables Discord et BETTER_AUTH_SECRET (voir plus bas)
pnpm db:up                  # Postgres (port 5433) + stockage S3 local (port 9000)
pnpm storage:init           # crée le bucket local et son CORS (une seule fois)
pnpm db:migrate             # crée les tables
pnpm dev                    # http://localhost:3000
```

La console du stockage local est sur http://localhost:9001 (identifiants dans `.env.example`).

**Connexion locale sans Discord.** En local, `/login` ouvre directement une session, sans passer
par Discord : sur ton propre compte (le premier ID de `ADMIN_DISCORD_IDS`, avec ses droits d'admin)
s'il s'est déjà connecté une fois avec Discord sur cette base, sinon sur un compte fictif « Dev
local » (simple membre). `/login?discord` affiche la vraie page de connexion. Fermé en production
et sur Vercel (route `/api/auth/dev-login` en 404). Les variables Discord doivent quand même être
remplies (Better Auth les lit au démarrage).

**Plusieurs serveurs locaux en même temps.** Chaque serveur a son port (`pnpm exec next dev -p
3001` dans `apps/web`) et son `BETTER_AUTH_URL` (`http://localhost:3001`) dans le `.env` de son
dossier. En développement, le cookie de session porte le port dans son nom
(`better-auth-3001.session_token`) : une connexion sur un port n'écrase plus celle des autres
(sans cela, la page restait connectée mais l'enregistrement suivant répondait « Connexion
requise »). En production, le nom ne change pas.

### Variables d'environnement

Toutes sont décrites dans [.env.example](.env.example). En local, seules celles marquées « à
remplir » demandent une action.

| Variable                                    | Rôle                                                                     | En local                         |
| ------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| `DATABASE_URL`                              | Base de l'application (URL poolée en prod)                               | déjà rempli (Docker)             |
| `DIRECT_URL`                                | Base pour les migrations (URL directe en prod)                           | déjà rempli (Docker)             |
| `TEST_DATABASE_URL`                         | Base des tests, **vidée** par les tests (son nom doit finir par `_test`) | déjà rempli (Docker)             |
| `BETTER_AUTH_SECRET`                        | Secret de session (32+ caractères aléatoires)                            | **à remplir** (commande fournie) |
| `BETTER_AUTH_URL`                           | URL publique de l'app                                                    | `http://localhost:3000`          |
| `DISCORD_CLIENT_ID` / `_SECRET`             | Identifiants de l'application Discord                                    | **à remplir**                    |
| `DISCORD_GUILD_ID`                          | ID du serveur : seuls ses membres peuvent se connecter                   | **à remplir**                    |
| `ADMIN_DISCORD_IDS`                         | IDs Discord des admins, séparés par des virgules                         | **à remplir** (le tien)          |
| `R2_ENDPOINT`                               | Endpoint S3 explicite ; vide en prod (endpoint R2 du compte)             | `http://localhost:9000`          |
| `R2_ACCOUNT_ID`                             | Compte Cloudflare (ignoré si `R2_ENDPOINT` est rempli)                   | vide                             |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | Clés d'accès au bucket                                                   | déjà rempli (local)              |
| `R2_BUCKET`                                 | Bucket privé des images                                                  | `app-local`                      |
| `VERCEL_ENV` / `DATABASE_URL_UNPOOLED`      | Fournies par Vercel (environnement, URL directe Neon) : rien à déclarer  | absentes                         |

Toute nouvelle variable va dans `.env.example` (documentée) et dans `globalPassThroughEnv` de
`turbo.json`. Le fichier `.env` n'est jamais versionné.

GOTY Party utilise facultativement `IGDB_CLIENT_ID` et `IGDB_CLIENT_SECRET` (application Twitch,
côté serveur uniquement). Sans ces clés, la saisie manuelle reste disponible. Le
[README du module](games/goty/README.md) décrit son catalogue, ses limites et les imports.
`GOTY_ENABLED=false` retire la tuile et ferme pages/API GOTY sans supprimer ses données ;
absent ou `true` active le module, toute autre valeur le désactive. Redémarrer/redéployer après
changement. Le [bilan du lot 7](docs/RECETTE_GOTY_PARTY.md) distingue recette locale et mise en service.

Hauts-faits : `ACHIEVEMENTS_OPEN=1` les ouvre à tous les membres ; vide ou absent, seuls les admins
les voient (les déblocages s'enregistrent pour tous, sans aucun crédit de monnaie). Voir le
[README du module](packages/achievements/README.md).

### Tests

Les tests utilisent une vraie base Postgres (`TEST_DATABASE_URL`, nom finissant par `_test`, vidée
par les tests) et le stockage S3 local. Avec le docker-compose : `pnpm db:up`, puis `pnpm test` ou
les tests d'un seul paquet (`pnpm --filter @app/tcg test`). Le démarrage génère le client Prisma
s'il manque (worktree neuf) et applique les migrations ;
base absente, il s'arrête avec « Migrations de la base de test impossibles… » et la cause.

Base isolée (plusieurs sessions en parallèle, sans toucher au docker-compose) : un Postgres et un
stockage par session, sur des ports libres, puis les variables à exporter avant les tests.

```bash
docker run -d --name app-test-db -p 5441:5432 -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app \
  -e POSTGRES_DB=app_test postgres:17-alpine
docker run -d --name app-test-s3 -p 5442:9000 -e RUSTFS_ACCESS_KEY=localaccess \
  -e RUSTFS_SECRET_KEY=localsecret rustfs/rustfs:1.0.3
export TEST_DATABASE_URL=postgresql://app:app@localhost:5441/app_test
export R2_ENDPOINT=http://localhost:5442 R2_ACCESS_KEY_ID=localaccess R2_SECRET_ACCESS_KEY=localsecret
pnpm --filter @app/tcg test
docker rm -f app-test-db app-test-s3   # à la fin
```

---

## Configurer Discord

Tout se fait sur une seule page du [Developer Portal](https://discord.com/developers/applications),
une fois pour toute l'équipe.

1. **New Application**, puis l'onglet **OAuth2**.
2. Section **Redirects** → **Add Redirect** :
   - en local : `http://localhost:3000/api/auth/callback/discord`
   - en prod : `https://<projet>.vercel.app/api/auth/callback/discord`

   Puis **Save Changes**. Les deux adresses peuvent coexister.

3. En haut de la page OAuth2 : **Client ID** → `DISCORD_CLIENT_ID`, **Reset Secret** →
   `DISCORD_CLIENT_SECRET`. Le secret n'est affiché qu'une fois ; il ne se partage pas (ni chat ni
   code).
4. Dans l'app Discord, activer le mode développeur (Paramètres → Avancés), puis :
   - clic droit sur le serveur → « Copier l'identifiant du serveur » → `DISCORD_GUILD_ID` ;
   - clic droit sur ton pseudo → « Copier l'identifiant de l'utilisateur » → `ADMIN_DISCORD_IDS`.

Pas de bot : la connexion demande les scopes `identify email guilds` et vérifie l'appartenance au
serveur à la connexion, puis toutes les 6 heures.

---

## Morpion en ligne

La tuile **Morpion** ouvre `/morpion` : choisir un univers (Mario, Star Wars, Les Simpson,
Game of Thrones ou Ghibli) et inviter un membre. Après son acceptation, chacun joue à son tour.
Les cinq thèmes reprennent les décors, pions, musiques et bruitages du projet « DM Morpion ».
Les sons sont activés par défaut et utilisent le volume global. Parties conservées au rechargement,
score du duo et revanche dans un autre univers aléatoire, commencée par le perdant (premier joueur
inversé après une égalité) ; aucun mode IA. Voir [le module](games/morpion/README.md).
La migration additive `20261104230000_morpion` crée le schéma du jeu (`pnpm db:deploy` en local).

## DOUZE

La tuile **DOUZE** ouvre `/douze` : douze épreuves express par jour (chrono à l'aveugle, compter
des canards, trouver le dodécagone…), les mêmes pour tout le monde, chacune notée sur 12 (144 au
plus), classement du jour, de la semaine et du mois. Voir
[le module](games/douze/README.md). La migration additive `20261113190000_douze` crée le schéma
du jeu (`pnpm db:deploy` en local).

## HO! HO! HOP! (event de Noël)

La tuile **HO! HO! HOP!** (du 25/12/2026 au 02/01/2027 inclus, heure de Paris) ouvre `/traineau` : un runner à un
bouton, sauter les obstacles, score = distance. Pendant l'event, 1 booster à la 1re partie finie et
1 de plus à 500 m (2 au plus). Voir [le module](games/traineau/README.md). La migration additive
`20261225120000_traineau_event_noel` crée le schéma du jeu (`pnpm db:deploy` en local).

## Commandes

| Commande                | Effet                                                                     |
| ----------------------- | ------------------------------------------------------------------------- |
| `pnpm dev`              | App web en développement sur http://localhost:3000                        |
| `pnpm build`            | Build de production                                                       |
| `pnpm lint`             | ESLint sur tout le monorepo                                               |
| `pnpm typecheck`        | TypeScript sur tout le monorepo                                           |
| `pnpm test`             | Tests (Docker lancé), un package après l'autre : ils partagent `app_test` |
| `pnpm check:boundaries` | Vérifie qu'aucun module n'accède aux tables d'un autre                    |
| `pnpm format`           | Prettier                                                                  |
| `pnpm db:up`            | Lance Postgres et le stockage S3 locaux (Docker)                          |
| `pnpm storage:init`     | Crée le bucket local et son CORS                                          |
| `pnpm db:migrate`       | Crée une migration à partir des `schema.prisma` et l'applique (dev)       |
| `pnpm db:deploy`        | Applique les migrations existantes (prod, fait par le build Vercel)       |
| `pnpm db:reset:test`    | Remet à zéro la base de test                                              |
| `pnpm assets:import`    | Réimporte les sprites LPC des avatars (`--ref <commit>` pour en changer)  |

La CI GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) lance format, lint,
typecheck, frontières, tests (avec Postgres et stockage réels) et build du site sur chaque pull
request vers `main`, qui est protégée. Jobs en parallèle : « Contrôles » (format, lint, typecheck,
frontières, build ; cache turbo gardé entre passages) et 3 groupes de tests, chacun avec sa base
(`tcg` ; `web` + `achievements` ; « reste », défini par exclusion pour qu'aucun paquet ne soit
oublié ; suite complète à chaque passage, sans cache). Le job final `ci`, statut requis pour
fusionner, n'est vert que si tous ces jobs le sont. Un nouveau commit annule le passage en cours
de la même PR, jamais celui d'une fusion sur `main`. Le déploiement est fait par Vercel : en production, il
applique les migrations après le build (voir « Déployer »).

---

## Organisation du code

```
apps/web/        app Next : pages, layouts, server actions, routes API (fines, sans logique métier)
packages/
  achievements/  hauts-faits : catalogue codé, évaluation serveur, déblocages (admins seulement)
  config/        tsconfig, ESLint, brand.ts (nom et monnaie)
  db/            client Prisma partagé, assemblage des schémas, migrations, contrôle des frontières
  core/          auth Discord, accès, utilisateurs, registre des apps, activité, notifications,
                 avatars (config, planche composée dans R2, place)
  avatar/        compositeur d'avatars LPC (client et serveur), éditeur, place du dashboard
  avatar-assets/ sprites LPC importés, catalogue, palettes et crédits (pnpm assets:import)
  economy/       monnaie : ledger en ajout seul, wallets
  ideas/         boîte à idées (lue par les admins seulement ; une idée exemple visible de tous
                 sur /cartes)
  inventory/     inventaire des membres : Émeraudes du Chaos cachées sur le site (puis hauts faits)
  storage/       client S3/R2 et URLs présignées
  ui/            thèmes et composants de base
games/
  agents/        Agents Doubles, le jeu d'espions coopératif à deux
  douze/         DOUZE, douze épreuves par jour autour du 12
  goty/          GOTY Party : préparation, pronostics, cérémonie, archives et interface React/TV
  pose/          Pose JoJo, le pantin à mettre dans une pose célèbre, 3 poses par jour
  traineau/      HO! HO! HOP!, le jeu de l'event de Noël 2026
  tcg/           jeu de cartes : vote du design (/cartes), cartes et effets (admin /admin/cartes),
                 boosters et Potodex des membres (/boosters, /potodex), en test pour les
                 admins (/admin/boosters, /admin/potodex, publication des sets)
  trois/         TROIS, le Wordle à 3 mots par jour
```

Chaque module (`core`, `economy`, `ideas`, chaque jeu) a son `schema.prisma` dans un schéma
Postgres à son nom, son code serveur dans `src/` et ses composants React dans `ui/`. Les règles qui
ne se négocient pas sont dans [CLAUDE.md](CLAUDE.md) et détaillées dans l'architecture, notamment :

- un module n'accède jamais aux tables d'un autre (`pnpm check:boundaries` le vérifie) ;
- toute fonction d'écriture accepte `{ tx }` pour se composer dans une transaction ;
- pas d'import de Next dans `packages/*` et `games/*` ;
- chaque page, server action et route vérifie les droits côté serveur.

---

## Patch notes (nouveautés du site)

Le bouton « Nouveautés » du header (à gauche du thème) montre les mises à jour du site, la plus
récente en haut, avec une pastille tant que la dernière n'a pas été lue. **Chaque PR qui change
quelque chose de visible pour les membres ajoute ses lignes** dans `apps/web/content/patch-notes.ts` :
dans l'entrée du jour si elle existe, sinon dans une nouvelle entrée en tête (une entrée par jour).
Français simple, ton du site, sans jargon, sans numéro de PR ni pseudo. **Une nouveauté réservée
aux admins** (cartes, boosters, Potodex, outils d'admin…) s'écrit `{ text: "…", admin: true }` :
seuls les admins la reçoivent (filtrée côté serveur). Pour les autres, au plus une ligne vague pour
tous, sans détail (« En coulisses, les admins préparent les cartes Potopia. ») ; un titre qui parle
d'une nouveauté admin a son `publicTitle`. Les tests (`apps/web/test/patch-notes.test.tsx`)
refusent une date mal écrite, une entrée vide ou deux entrées le même jour, et vérifient qu'aucun
détail admin ne part vers un non-admin.

---

## Ajouter un jeu ou une app

Exemple pour un jeu `games/monjeu` :

1. **Package** : `games/monjeu/package.json` nommé `@app/monjeu` (s'inspirer de
   `games/trois/package.json`), avec `tsconfig.json` et `eslint.config.js` copiés d'un autre module.
2. **Données** : `games/monjeu/schema.prisma`, modèles préfixés (`MonjeuPartie`) et
   `@@schema("monjeu")`. Ajouter `"monjeu"` à la liste `schemas` de `packages/db/prisma/base.prisma`,
   puis `pnpm db:migrate --name monjeu`. Les utilisateurs sont référencés par une simple colonne
   `user_id`, sans relation.
3. **Logique** dans `src/` : fonctions d'écriture de la forme `fn(input, opts?: { tx?: DbTx })`,
   validation zod des entrées, tests Vitest dans `test/`.
4. **Interface** dans `ui/` (React pur, `"use client"` si besoin d'état).
5. **Branchement dans `apps/web`** :
   - dépendance `"@app/monjeu": "workspace:*"` et entrée dans `transpilePackages` de
     `next.config.ts` ;
   - `@source "../../../games/monjeu/ui";` dans `app/globals.css`, et
     `@import "@app/monjeu/ui/monjeu.css";` si le jeu a sa propre feuille de style (exportée dans
     son `package.json`) ;
   - routes `app/api/monjeu/*` qui commencent par `requireMember(request.headers)` et répondent
     avec `json()` de `lib/route.ts` (jamais mises en cache), et page
     `app/(platform)/monjeu/page.tsx` avec `getCurrentMember()` ;
   - ces routes et la page ajoutées à `test/access.test.ts`.
6. **Tuile** : une entrée dans `packages/core/src/apps/registry.ts`. Son icône : un nom ajouté à
   l'union `AppIconName` du même fichier, et l'icône lucide correspondante dans `ICONS` de
   `packages/core/ui/AppGrid.tsx` et dans `ICONS` de `apps/web/components/Accueil.tsx` (tuiles
   de l'accueil). Sa place sur l'accueil : son id dans une catégorie de `APP_CATEGORIES` (même
   fichier ; sans catégorie, elle va à la fin du dernier groupe). Et une illustration carrée qui remplit la tuile :
   champ `art`, image de 480 px dans `apps/web/public/apps/<id>.webp` (pour la remplacer, un
   nouveau nom de fichier : le navigateur garde l'ancienne un jour). Le fil d'Ariane reprend le nom de la tuile tout seul.
7. `pnpm install`, puis redémarrer `pnpm dev`. Si Next ne trouve pas le package, vider
   `apps/web/.next/dev`.

### Utiliser la monnaie, l'activité et les notifications

Un jeu n'écrit jamais dans les tables des autres modules : il appelle leurs fonctions, dans sa
propre transaction s'il le faut.

```ts
import { notify, publishEvent } from "@app/core";
import { withTx } from "@app/db";
import { credit } from "@app/economy";

await withTx(async (tx) => {
  // … écritures du jeu avec tx …
  await credit(
    { userId, amount: 50, reason: "Victoire", idempotencyKey: `monjeu:${partieId}:gain` },
    { tx },
  );
  // Visible par tous : un score ou un compteur, jamais de contenu privé.
  await publishEvent({ userId, app: "monjeu", type: "victoire", payload: { score: 12 } }, { tx });
  await notify({ userId, title: "Tu as gagné 50 pièces !", link: "/monjeu" }, { tx });
});
```

- `idempotencyKey` : une clé stable par opération ; rejouer la même opération ne crédite qu'une
  fois. `debit` lève `InsufficientFundsError` si le solde ne suffit pas.
- La phrase affichée dans le fil d'activité se déclare dans `apps/web/lib/activity.ts`.
- La réaction des avatars de la place (saut, émotion, confettis, bulle) se déclare dans
  `REACTIONS` de `packages/avatar/ui/place/reactions.ts` ; par défaut, l'auteur saute.

### Jouer des sons

Le bouton volume du header règle tous les sons du site. Un son doit le respecter : `effectiveVolume()`
de `@app/ui` donne le volume à appliquer (0 à 1, 0 si coupé) et `onVolumeChange(fn)` prévient quand
il change. Pour un `<audio>` : `audio.volume = effectiveVolume()` (exemples : la boule musicale du
header, `apps/web/components/SpinOrb.tsx`, qui joue `public/audio/spin2.mp3`, Luffy,
`components/LuffyRun.tsx`, qui joue `public/audio/luffy.mp3`, Sonic, `components/SonicRun.tsx`,
et l'arrêt sur image « To Be Continued », `components/ToBeContinued.tsx`) ; avec Web Audio : un
`GainNode` en fin de chaîne (voir `games/trois/ui/sound.ts`). Des sons courts joués souvent ou
découpés (grains, variations de hauteur) : fichiers dans `public/audio/<sujet>/`, téléchargés et
décodés d'avance puis joués avec Web Audio (exemple : l'ouverture des boosters,
`games/tcg/ui/booster-sounds.ts`). On reprend de vrais sons (jeux, anime), pas de synthèse ; les
sources sont notées hors dépôt (`<Nom> assets/sons/sources.csv`).

### Ajouter un thème

Un bloc `[data-theme="montheme"]` de variables CSS dans `packages/ui/theme.css` (couleurs, dégradés,
police des titres, décors) et une entrée dans `packages/ui/src/themes.ts`. Le sélecteur du header le
propose aussitôt. Une police de titres vient de `next/font/google` dans `apps/web/app/layout.tsx`
(variable CSS, comme `--font-onepiece-face`). Une police variable chez Google (Cinzel, Orbitron…)
se déclare sans `weight` : avec une liste de graisses, Google renvoie le même fichier pour chacune
et le build Turbopack échoue (« next/font/google queries have exactly one entry ») ; un décor animé est un composant de `packages/ui`
monté dans ce layout et affiché par une variable du thème (exemples : `JojoDecor` et `--jojo`,
`OnePieceDecor` et `--onepiece`, `ApothicaireDecor` et `--apothicaire`). Le cadre du compte peut
devenir une carte propre au thème (`StandCard`, `WantedPoster`, `PalaceRecord`), rendue par
`apps/web/app/(platform)/layout.tsx` et masquée hors de son thème ; un effet au choix du thème
passe par un événement de `@app/ui` écouté par un composant de `apps/web/components`
(`zaWarudo()`, `don()`, `apothicaire()`).

### Ajouter ou modifier des cartes

Les cartes se gèrent dans **Administration › Cartes** (`/admin/cartes`, 24 cartes par page, avec
une recherche par nom, famille ou effet qui se met à jour pendant la frappe). Les cartes attendent
dans la réserve (la page s'ouvre dessus) ; une carte rangée dans un set y prend un numéro et ira en
prod avec lui. Depuis la page
d'une idée (Administration › Boîte à idées), « Créer une carte » pré-remplit une carte. On y règle : nom, type, famille,
mana, puissance, rareté, effet (choisi dans le catalogue `games/tcg/src/effects.ts`, puis réglé),
description, une note admin (texte libre, visible dans la liste et la corbeille, jamais montrée
aux joueurs ; « Doublon » se choisit dans le menu de place, avec la carte d'origine prise dans une liste) et illustration (fichier ou image collée avec Ctrl+V, convertie en WebP avant l'envoi,
puis à cadrer en la faisant glisser et en zoomant). Pour en créer beaucoup d'un coup, `/admin/cartes/import` prend un
fichier JSON (format affiché sur la page ; un fichier `updates` y change en masse le coût, la
puissance et l'effet de cartes existantes), et `/admin/cartes/illustrations` plusieurs images d'un
coup (chaque fichier porte le numéro de sa carte : `12.jpg` ; converties en WebP elles aussi). Les cartes générées à partir des
idées restent hors du dépôt, puisqu'elles reprennent le contenu des membres. Le catalogue d'effets
couvre **toutes les cartes de collection de Marvel Snap** (507 : séries 1 à 5, cartes de départ,
niveaux de collection ; ni jetons, ni cartes de modes de jeu), chacune avec son coût et sa
puissance actuels et un texte en français : dans la fiche, on cherche l'effet par nom de carte Snap
ou par mot du texte, avec des filtres par moment et par coût. Coût, puissance et page snap.fan de
chaque carte sont dans `games/tcg/src/snap-cards.ts`, généré par `pnpm snap:catalog` (télécharge
les données une fois, le site n'appelle jamais le réseau ; `--check-urls` vérifie les pages
snap.fan). Après un équilibrage ou une nouvelle saison : relancer `pnpm snap:catalog`, puis écrire
dans `games/tcg/src/snap-effects.ts` le texte français des cartes que le script liste comme sans
effet (reformulé, nombres et jetons réglables entre accolades : `{amount:2}`, `{name:Écureuil}`). Une carte qui prend un effet prend
aussi ces stats : dans la fiche, mana et puissance se remplissent avec ceux de la carte Snap et
suivent l'effet ; la case « Stats manuelles » les rend libres (règle appliquée aussi par le
serveur, à la création, à la modification, à l'import et à la mise à jour en masse).

Boosters des membres : le bloc **Boosters** du cadre avatar (dos de carte et nombre à ouvrir, à
côté du solde) mène à `/boosters` : achat en haut (10 000, 2 par semaine), ouverture dessous ; 1
booster gratuit par jour et 1 bonus en finissant TROIS, rappelés sous le compte sur l'accueil.
**Potodex** (menu de gauche, `/potodex`) : sets publiés seulement, étoile des favorites (3 au
plus), « Acheter » sous une carte pas encore eue en normale, « Désenchanter » sous un doublon. Un
admin publie ou retire un set depuis **Administration › Potodex**.

Pour tester les boosters (admins) : **Administration › Boosters** (chances et garanties affichées
sous le paquet : SR ou mieux au 20e paquet, SSR au 90e ; réglage dans `BOOSTER_ODDS`,
`games/tcg/src/boosters.ts`, calibrage par `pnpm booster:rates`) ouvre des paquets gratuits du
set choisi, **Administration › Potodex** montre les cartes trouvées (un clic en ouvre une en grand)
et remet la collection de test à zéro. Seules les cartes rangées dans le set sont tirées : un set vide ne donne rien.
Le prochain paquet est tiré d'avance (recharger la page ne le change pas) : ses illustrations sont
préchargées avant le clic.

Chaque carte a deux versions, chacune activable dans sa fiche (boutons sous l'aperçu, case « active », illustration et cadrage propres) : la normale et l'**Alt Art** (« AA », en full art). Quand une carte tirée a les deux, elle sort en Alt Art à 10 % (`ALT_ART_CHANCE`, `games/tcg/src/card-rules.ts`), avec le son de révélation de la SSR. Une carte qui n'existe qu'en full art sort moins souvent que les autres cartes de sa rareté : elle pèse `ALT_ART_CHANCE` (10 %) au lieu de 1, donc sa full art est aussi rare que l'Alt Art d'une carte à deux versions ; changer `ALT_ART_CHANCE` change les deux (taux et garanties de rareté inchangés) ; le Potodex compte les deux versions à part. Toute carte en full art est une Alt Art (badge AA, son de la SSR), même une carte qui n'existe qu'en full art.

### Mettre à jour la mascotte

La mascotte a le visage d'un membre : ses images ne sont pas dans le dépôt. Elles s'envoient dans
**Administration › Mascotte** (`/admin/mascotte`) : le corps (512 × 673 px, fond transparent, sans
la couronne) et la couronne (102 × 92 px environ), en PNG ou WebP. Tant que rien n'est envoyé, le
site affiche les icônes habituelles à sa place. Un dessin aux proportions différentes demande de
recaler les paupières et la couronne dans `apps/web/app/globals.css` (bloc « Mascotte »).

---

## Déployer (Vercel + Neon + R2)

1. **Base Neon** : créer un projet, récupérer l'URL **poolée** (`DATABASE_URL`) et l'URL **directe**
   (`DIRECT_URL`, ou `DATABASE_URL_UNPOOLED` fourni par l'intégration Neon de Vercel).
   **Migrations automatiques** : à chaque déploiement de **production**, le build de `apps/web`
   enchaîne `next build` puis la tâche `deploy:production` de `@app/db`
   ([scripts/deploy-production.ts](packages/db/scripts/deploy-production.ts)), qui lance
   `prisma migrate deploy`. Fusionner une PR qui contient une migration l'applique donc en prod, y
   compris les changements de tables existantes (colonne ajoutée, renommée, supprimée…). L'ordre
   compte : si le build du site échoue, la base n'a pas bougé ; si une migration échoue, le build
   échoue et la version en ligne reste en place. Les previews Vercel, la CI et le local
   n'appliquent rien. À la main si besoin, depuis un poste avec `DIRECT_URL` pointant sur Neon :
   `pnpm db:deploy`.
   **Migration en échec** : Prisma la note comme échouée et refuse tout déploiement suivant
   (erreur `P3009`). Corriger la migration (ou la base) à la main, puis, depuis un poste avec
   `DIRECT_URL` sur Neon, `pnpm --filter @app/db exec prisma migrate resolve --rolled-back <nom>`
   (ou `--applied` si elle avait en fait abouti), et relancer le déploiement depuis Vercel.
2. **Bucket R2 privé** : créer le bucket, puis un token API avec les droits « Object Read & Write »
   sur ce bucket (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `R2_BUCKET`). Laisser
   `R2_ENDPOINT` vide. Dans les réglages CORS du bucket :

   ```json
   [
     {
       "AllowedOrigins": ["https://<projet>.vercel.app"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

3. **Vercel** : importer le repo, **Root Directory** `apps/web`, Node.js 24. Garder la **Build
   Command** proposée par Vercel, `turbo run build` : lancée depuis `apps/web`, elle construit l'app
   et ses dépendances, génération du client Prisma comprise.
   Déclarer toutes les variables de `.env.example` (sauf `TEST_DATABASE_URL`), avec
   `BETTER_AUTH_URL=https://<projet>.vercel.app` et un `BETTER_AUTH_SECRET` propre à la prod.
4. **Discord** : ajouter la redirect URI de prod (voir plus haut).

---

## Sécurité et repo public

- Aucun secret dans le repo : `.env` est ignoré, `.env.example` ne contient que des valeurs
  locales fictives.
- Pas d'ID Discord réel, de domaine de prod ni de contenu de membre dans le code, la doc, les tests
  ou les messages de commit : placeholders uniquement (`<projet>.vercel.app`, `123456789012345678`).
- Les images de la boîte à idées sont dans un bucket privé, servies aux admins par des URLs
  présignées de 5 minutes (et, pour la seule idée exemple `SHOWCASE_IDEA_ID`, à tout membre via
  `/api/cartes/exemple`) ; la base ne stocke que leur clé. Les images envoyées puis abandonnées
  sont purgées au bout de 24 h.
- Les images de la mascotte (visage d'un membre) sont dans le même bucket privé, servies aux
  seuls membres connectés par `/api/mascotte/<partie>`.
- Pseudo, image et e-mail viennent de Discord : les endpoints de Better Auth qui permettraient de
  les changer depuis le site sont désactivés.
