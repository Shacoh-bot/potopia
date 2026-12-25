import { formatCurrency } from "@app/config/brand";
import { z } from "zod";

/*
 * Patch notes du site : ce qui change, une entrée par jour de mise à jour, la plus récente en haut.
 * Chaque PR qui change quelque chose de visible ajoute ses lignes ici (dans l'entrée du jour, ou
 * une nouvelle entrée en tête), en français simple, sans jargon, sans numéro de PR ni pseudo.
 *
 * Visibilité : une ligne écrite en simple texte est pour tout le monde ; une nouveauté réservée
 * aux admins (cartes, boosters, Potodex, outils d'admin…) s'écrit `{ text, admin: true }`. Les
 * lignes admin ne partent jamais vers le navigateur d'un non-admin (`notesFor`, côté serveur) :
 * pour les autres, au plus une ligne vague, sans détail (« En coulisses, les admins préparent… »).
 */

const line = z.union([
  z.string().trim().min(1).max(300),
  z.object({ text: z.string().trim().min(1).max(300), admin: z.literal(true) }),
]);

const patchNote = z.object({
  /** Jour de la mise à jour (AAAA-MM-JJ), qui sert aussi d'identifiant. */
  date: z.iso.date("Date au format AAAA-MM-JJ."),
  title: z.string().trim().min(1).max(80),
  /** Titre montré aux non-admins quand le titre parle d'une nouveauté admin ; absent : `title`. */
  publicTitle: z.string().trim().min(1).max(80).optional(),
  items: z.array(line).min(1),
});

export type PatchNoteEntry = z.infer<typeof patchNote>;

/** Une entrée telle que l'envoie le serveur : seulement les lignes que ce compte peut voir. */
export type PatchNote = { date: string; title: string; items: string[] };

/**
 * Valide les entrées et les range de la plus récente à la plus ancienne. Refuse deux entrées du
 * même jour (une seule entrée par jour : on complète celle qui existe).
 */
export function parsePatchNotes(input: unknown): PatchNoteEntry[] {
  const notes = z.array(patchNote).min(1).parse(input);
  const dates = notes.map((n) => n.date);
  const twice = dates.find((d, i) => dates.indexOf(d) !== i);
  if (twice) throw new Error(`Deux entrées le ${twice} : regroupe-les en une seule.`);
  return [...notes].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Patch notes d'un compte, à appeler côté serveur : un admin voit tout ; un non-admin ne reçoit
 * aucune ligne admin, et une entrée sans ligne pour lui disparaît (ni titre, ni date, ni pastille).
 */
export function notesFor(notes: PatchNoteEntry[], isAdmin: boolean): PatchNote[] {
  return notes.flatMap((note) => {
    const items = note.items.flatMap((item) =>
      typeof item === "string" ? [item] : isAdmin ? [item.text] : [],
    );
    if (items.length === 0) return [];
    const title = isAdmin ? note.title : (note.publicTitle ?? note.title);
    return [{ date: note.date, title, items }];
  });
}

/** Date de la dernière entrée visible : la pastille « nouveau » reste tant qu'elle n'est pas lue. */
export function latestPatchNote(notes: PatchNote[]): string {
  return notes[0]?.date ?? "";
}

export const PATCH_NOTES = parsePatchNotes([
  {
    date: "2026-12-25",
    title: "Event de Noël : HO! HO! HOP!",
    items: [
      "Joyeux Noël ! Nouveau petit jeu « HO! HO! HOP! » (sa tuile est sur l'accueil) : le traîneau file tout seul, de plus en plus vite ; espace, clic ou tap pour sauter les sapins, bonshommes de neige et cadeaux.",
      "Jusqu'au 2 janvier inclus : 1 booster pour ta première partie finie, 1 de plus en atteignant 500 m (2 au plus).",
      "Le jeu a sa musique de Noël, avec un bouton pour la couper (ton choix est retenu).",
      "La musique de HO! HO! HOP! est plus douce et suit maintenant le volume du site (bouton en haut) : son coupé ou à 0, plus de musique.",
      "Les meilleurs scores des membres sont sur la page du jeu, qui reste ouverte après l'event (sans booster).",
      "Une bannière de Noël en haut du site rappelle les 2 boosters à gagner sur HO! HO! HOP! jusqu'au 2 janvier (bouton « Jouer » ; une croix la ferme, ton choix est retenu). Elle disparaît d'elle-même après l'event.",
      "HO! HO! HOP! : le traîneau a un nouveau pilote, Garnet en Père Noël ! Personnages et obstacles plus gros et bien plus nets (fini l'effet pixelisé), zone de jeu plus grande (plus haute sur ordinateur, toute la largeur sur téléphone).",
      "HO! HO! HOP! : plus de cheminées, mais 8 obstacles aux couleurs du site (booster POTOMON, carte POTODEX, trophée, jeton DOUZE, canard de Noël…), de toutes les tailles et au rythme varié (parfois deux petits collés, à sauter d'un coup). Toujours franchissable, même à fond.",
      "HO! HO! HOP! est plus net, surtout sur grand écran : décors moins compressés, images en haute définition chargées dès qu'il le faut, et zone de jeu moins haute sur ordinateur (moins de ciel, même distance de vue).",
      "Nouvelle bannière de Noël, plus festive : elle est maintenant sous l'en-tête, dans un cadre comme les autres blocs, avec une vraie neige qui virevolte et des guirlandes qui scintillent. Un clic n'importe où dessus lance HO! HO! HOP! ; la croix la ferme toujours.",
    ],
  },
  {
    date: "2026-12-22",
    title: "Tout désenchanter, Douze clics réparé, boosters sûrs et « NEW »",
    items: [
      "Potodex : nouveau bouton « Tout désenchanter ». Il désenchante d'un coup tous tes doublons (tous les sets), en gardant toujours un exemplaire de chaque carte et de chaque version (normale et Alt Art). Une confirmation annonce avant le nombre de doublons et les PotoCoins gagnés.",
      "DOUZE, épreuve « Douze clics » : chaque clic compte enfin. Le bouton sautait sous la souris ou le doigt quand on appuyait, et beaucoup de clics étaient perdus.",
      {
        text: "Paquet d'essai (admin) : le son de victoire joue toujours sur les SR/SSR, mais n'est plus « découvert » dans ton Potodex et ne fait plus avancer « Disque rayé ».",
        admin: true,
      },
      "Boosters : les cartes se retournent dès qu'elles sont à l'écran, sans attendre le serveur (certains ne pouvaient plus les retourner).",
      "Boosters : le paquet n'est compté qu'au premier retournement d'une carte. « Fermer » avant d'en retourner une : rien n'est ouvert, le booster reste et se rouvre (le même paquet).",
      "Boosters : un petit « NEW » apparaît au-dessus de chaque carte retournée que tu n'avais jamais eue (Alt Art comprise).",
    ],
  },
  {
    date: "2026-12-21",
    title: "Hauts-faits sans spoil et vrais chiffres",
    items: [
      "Boosters : un haut-fait débloqué par le contenu d'un paquet (Alt Art, SR, SSR, Potodex…) ne s'affiche plus au clic sur « Ouvrir » : il apparaît en quittant l'écran d'ouverture, et le solde ne monte de sa récompense qu'à ce moment-là. Les hauts-faits des jeux restent immédiats.",
      "Hauts-faits : la description donne maintenant le chiffre exact du palier (« Finir 15 journées complètes de DOUZE ») au lieu d'un « N ».",
      "Historique des hauts-faits : chaque ligne dit le palier obtenu et les pièces gagnées.",
    ],
  },
  {
    date: "2026-12-20",
    title: "Ouverture des boosters sans spoil",
    items: [
      "Boosters : si le tirage d'un paquet n'arrive pas (réseau, serveur lent), l'écran d'ouverture se ferme et dit de recharger la page, au lieu de laisser les cartes de dos sans pouvoir les retourner. Les cartes arrivent aussi quand la vidéo d'ouverture ne se charge pas.",
      "Activité récente : une carte rare sortie d'un booster n'y apparaît plus qu'une fois l'ouverture terminée (fini le spoil pendant qu'un ami ouvre ses paquets).",
    ],
  },
  {
    date: "2026-12-19",
    title: "Booster bonus et illustrations des cartes",
    items: [
      "Cartes : ce que règlent les admins (image, effets, points lumineux, rareté, textes, « Idée de … », son) est préparé par une seule règle pour l'aperçu admin, l'ouverture des boosters et le Potodex. Le numéro « S1 n/N » compte partout les mêmes cartes.",
      "Boosters : les cartes Alt Art sortent plus souvent : 5 % par carte et 10 % sur la 5e, soit environ un paquet sur 4 avec une Alt Art.",
      "Jeux du jour : finir la partie du jour de DOUZE, de TROIS ou de Pose JoJo rapporte +100 PotoCoins, une fois par jeu et par jour (jusqu'à +300). Rejouer ou finir la partie de la veille ne rapporte rien.",
      "Hauts-faits rééquilibrés : paliers plus longs à atteindre, pièces revues pour suivre le prix des boosters, et les hauts-faits de pièces (Tirelire, Chasseur de primes) ne comptent plus les pièces des hauts-faits ; le trop-perçu est repris (ligne « Rééquilibrage des hauts-faits » dans « Ma monnaie »).",
      "Cadre avatar : ton solde de PotoCoins bouge à l'instant où il change (haut-fait débloqué, partie du jour finie, booster, craft, désenchantement, don), sans recharger la page ni en changer. La notification de haut-fait s'affiche aussi tout de suite, même en pleine partie de DOUZE, TROIS ou Pose JoJo.",
      "Hauts-faits : rattrapage fait. Le Triathlon compte les parties du jour à l'heure de Paris, et les hauts-faits Cartes, Collection et Potodex comptent ta vraie collection : les paliers déjà atteints sont débloqués, avec leurs pièces.",
      "Hauts-faits : Cartes et Potodex se vérifient aussi après une fabrication ou un désenchantement. Plus de mention « À revoir à la fin du set » : le set est sorti.",
      "TROIS : les règles s'affichent maintenant à gauche de la grille (sur téléphone : au-dessus du jeu, à déplier), avec la règle d'or : jamais deux fois la même lettre dans un mot.",
      "TROIS, grand écran : les règles ont leur propre colonne tout à gauche, à côté du podium du jour ; sur un écran moins large elles restent au-dessus du podium.",
      {
        text: "Admin, page « Dons aux membres » : tableau des boosters de chaque membre, à ouvrir et déjà ouverts (hors essais). Il se met à jour après chaque don.",
        admin: true,
      },
      "Accueil : les titres « Daily », « Versus » et « Apps » sont de retour au-dessus de leurs groupes de jeux, sur tous les thèmes.",
      "Boosters du jour renommés « Boosters gratuits » : « Daily » (offert chaque jour) et « Défi » (finis DOUZE, TROIS ou Pose JoJo pour le débloquer).",
      "Boosters gratuits : un petit « ? » à côté du titre explique comment ils marchent (au survol, au toucher ou au clavier) : « Daily » offert chaque jour, « Défi » en finissant DOUZE, TROIS ou Pose JoJo, tous deux de retour à minuit (heure de Paris).",
      "Cadre avatar : le nombre de boosters à ouvrir s'affiche en grand au milieu du petit paquet, plus lisible.",
      "Ma monnaie : l'historique dit en clair d'où vient chaque gain ou dépense (« Haut-fait : nom — palier », achat d'un booster, fabrication, désenchantement, cadeau ou reprise d'un admin). Un clic sur un haut-fait ouvre la page des hauts-faits, placée sur lui.",
      "Thème JoJo : les six notes de la fiche de Stand sont tirées au hasard (de A à E). Un clic sur la fiche relance toutes les notes et le nom du Stand.",
      "Activité récente : une SR, une SSR ou une Full art sortie ressort nettement : ligne plus haute dans un cadre arc-en-ciel qui tourne doucement, petit dos de carte lumineux et gros badge de rareté (violet pour SR, irisé pour SSR, or pour Full art). Toujours sans le nom ni l'image de la carte.",
      "Activité récente : on y voit seulement qui a sorti une SR, une SSR ou une Full art, sans le nom ni l'image de la carte. Celles tirées avant l'arrivée de ces lignes (dont la SSR du 18/12 au soir) y apparaissent aussi, à l'heure de l'ouverture du booster.",
      "Accueil : les tuiles des jeux retrouvent leurs effets au survol (lettres de TROIS, cadre de couleurs qui tourne, lueur). Thème JoJo : plus de cadre jaune autour des jeux, et la fiche de Stand montre le nom du Stand en entier.",
      "Le booster bonus du jour ne se débloque plus tout seul : il faut finir la partie du jour de DOUZE, de TROIS ou de Pose JoJo. Un seul bonus par jour, même si tu finis les trois.",
      "Boosters du jour : un clic sur « Du jour » ou « Bonus » ajoute le paquet à tes boosters à ouvrir, sans l'ouvrir ; la tuile se grise (« Déjà pris ») jusqu'au lendemain.",
      "Boosters du jour : le bloc reste visible sur toutes les pages, sous ton cadre avatar. Le Bonus se débloque dès la fin de ta partie du jour, sans recharger la page.",
      {
        text: "Tirage des boosters vérifié par le vrai chemin d'ouverture (10 000 paquets, set de base réel) : raretés de chaque carte, répétitions et doublons conformes aux réglages du 13/12, aucun défaut trouvé.",
        admin: true,
      },
      "Booster bonus : une partie de la veille finie après minuit ne débloque plus le bonus du nouveau jour ; seule la partie du jour compte.",
      "Dans le Potodex et les boosters, les cartes dont l'image vient de leur idée (comme Creepy IRL) montrent de nouveau leur illustration au lieu de « Illustration à venir ».",
      {
        text: "Hauts-faits : la notification arrive tout de suite, sur la page où tu es (dans un jeu, le Potodex, les boosters…), sans revenir à l'accueil. Chaque haut-fait débloqué verse ses PotoCoins, et ceux déjà débloqués depuis le démarrage ont été rattrapés.",
        admin: true,
      },
      "Activité récente : une SR, une SSR ou une Full art tirée dans un booster s'affiche (qui et quelle rareté, sans le nom de la carte), avec un lien vers le Potodex.",
      {
        text: "Administration : page « Dons aux membres » pour donner des boosters (hors limite d'achat) ou donner et reprendre des PotoCoins, avec le journal des dons. Potodex des admins vidés des cartes d'essai.",
        admin: true,
      },
      "À l'ouverture d'un booster, les effets des cartes (reflets, holo, vitrail…) bougent tout seuls, sans passer la souris, aussi sur mobile.",
      "Les petites cartes (ouverture des boosters, Potodex) ont leur texte aligné à gauche, comme la carte agrandie.",
      "« Idée de … » revient en bas des cartes pour tout le monde (avec le nom choisi par les admins).",
      "Potodex : une barre de recherche (nom, type ou texte d'effet des cartes que tu as trouvées) et un tri par numéro, par rareté (SSR d'abord ou commune d'abord) ou par ordre alphabétique. Ton tri reste choisi pendant toute ta visite.",
      "Page Boosters : le nombre de boosters que tu as ouverts au total, à côté de « À ouvrir », et en petit le nombre de paquets avant ta SR garantie dans ce set.",
      "Potodex : les cartes s'affichent 16 par 16, avec les flèches et les numéros de page en haut et en bas. La recherche et le tri portent sur tout le set, puis la page 1 revient.",
      "Fabriquer une carte manquante coûte plus cher : commune 2 000, peu commune 4 000, rare 6 000, épique 10 000, légendaire 20 000, SR 40 000 et SSR 80 000 PotoCoins.",
      "Boosters : jamais deux fois la même carte dans un paquet ; tes cartes déjà eues ou vues dans tes 2 derniers paquets sortent moins. Cartes 4 et 5 : plus de rares, moins d'épiques et de légendaires. Doublons désenchantés : 25 % de PotoCoins en plus.",
    ],
  },
  {
    date: "2026-12-18",
    title: "Boosters pour tous, nouvel accueil et Potodex",
    items: [
      `Les boosters sont ouverts à tous : 1 gratuit par jour, 1 de plus en finissant TROIS, et 2 à acheter par semaine (${formatCurrency(10_000)}). Nouvel accueil. Potodex pour tout le monde, avec 3 cartes favorites, l'achat des cartes manquantes et le désenchantement des doublons.`,
    ],
  },
  {
    date: "2026-12-14",
    title: "Hauts-faits remis à zéro, recherche et filtre (admins)",
    items: [
      {
        text: "Hauts-faits remis à zéro et en attente : rien n'est compté tant qu'un admin ne les démarre pas (prévu avec les cartes). Recherche et filtre par catégorie, et clic sur un dernier déblocage pour voir son détail.",
        admin: true,
      },
    ],
  },
  {
    date: "2026-12-13",
    title: "Hauts-faits : premiers déblocages (admins)",
    items: [
      {
        text: "Hauts-faits (admins) : 169 hauts-faits au catalogue, déblocages comptés à partir de maintenant (rien de rétroactif), 7 hauts-faits en pause activés eux aussi, toast « Le coffre » avec son Steam discret, page Mes hauts-faits et page admin. Pas encore de monnaie gagnée.",
        admin: true,
      },
    ],
  },
  {
    date: "2026-12-12",
    title: "Effet Lumière de vitrail net loin de la souris",
    publicTitle: "Effets des cartes plus nets",
    items: [
      {
        text: "Effet « Lumière de vitrail » : le halo lumineux reste autour du soleil au lieu de voiler toute la carte. Au survol, l'illustration n'est plus floue loin de la souris.",
        admin: true,
      },
      {
        text: "Cartes : même netteté au repos et au survol, plus de saut de qualité quand la souris arrive (écrans 100 % et 125-150 %, Firefox et Chrome).",
        admin: true,
      },
      {
        text: "Effet « Givre » refait : la buée gèle sur les bords de la carte, un front de gel en fait le tour et la souris essuie la vitre au survol. Il remplace les flocons des coins ; les cartes qui l'ont déjà changent toutes seules.",
        admin: true,
      },
    ],
  },
  {
    date: "2026-12-06",
    title: "Effets Eau et Distorsion de chaleur sans raccord, trois effets argent et or",
    publicTitle: "Effets des cartes plus fluides",
    items: [
      {
        text: "Effets « Eau » et « Distorsion de chaleur » : l'ondulation défile en continu, sans retour en arrière ni saut visible quand l'animation repart, au même rendu.",
        admin: true,
      },
      {
        text: "Trois nouveaux effets de cartes : « Paillettes d'or » (paillettes qui scintillent en tombant), « Pluie de billets » (vrais billets en euros de 5 à 500 €, marqués SPECIMEN) et « Jetons de casino » (jetons épais de six valeurs, chacun à sa vitesse). Superposables.",
        admin: true,
      },
    ],
  },
  {
    date: "2026-12-05",
    title: "Site plus rapide, effets plus fluides",
    items: [
      "Site plus rapide : plus d'attente à la 1re visite du jour, pages préchargées au survol d'un lien, écran de chargement dès le clic, images et vidéos gardées en cache, musiques deux fois plus légères (même son, même volume).",
      "Thème RGB plus fluide (jusqu'à un tiers d'images en plus par seconde, beaucoup moins d'à-coups) et halo de la boule de musique plus léger, au même rendu.",
      "Onde de « ZA WARUDO » et éclairs du Haki plus fluides, au même rendu.",
      "Nouveau réglage « Effets visuels » (Paramètres) : Auto allège les décors si l'appareil peine, ou Allégés / Complets au choix.",
      {
        text: "Effets des cartes : ceux qui se posent sur l'illustration (nuages de nuit, faisceaux, brume, étoiles filantes, confettis…) se superposent au lieu de se cacher, dans n'importe quel ordre de coche. Deux effets qui changent l'image elle-même (VHS, vieux film, or…) : le dernier coché l'emporte.",
        admin: true,
      },
      {
        text: "Effet « Nuage de pet » plus fluide : le gaz avance en 30 images par seconde au lieu de 12, au même rendu.",
        admin: true,
      },
      {
        text: "Effet « Lumière de vitrail » : la carte ne tremble plus par moments (surtout dans Firefox), au même rendu.",
        admin: true,
      },
      {
        text: "Cartes : l'illustration reste nette quand on survole une carte pour l'incliner (elle devenait floue sur les écrans à 125-150 %).",
        admin: true,
      },
      {
        text: "Boosters : une carte qui n'existe qu'en full art sort 10 fois moins souvent que les autres cartes de sa rareté, comme l'Alt Art d'une carte à deux versions. Les chances de rareté ne changent pas.",
        admin: true,
      },
      {
        text: "Fiche carte : les réglages des effets (force, vitesse, quantité, placement) se règlent maintenant à part pour la normale et pour l'Alt Art. Au départ, chaque version garde ses réglages actuels.",
        admin: true,
      },
      {
        text: "Fiche carte : les effets qui se posent (gerbe d'étincelles, rayon de poussière, vapeur, fumées, pet, cascade, chenillard) se placent dans « Points lumineux » : plusieurs exemplaires, chacun avec sa longueur, sa largeur et son intensité. Les cartes déjà réglées ne changent pas.",
        admin: true,
      },
      {
        text: "Fiche carte : 12 effets de plus se placent dans « Points lumineux » (faisceaux, gyrophare, phare, lampe, lueur de feu, braises, feux d'artifice, bulles, mouches, boum, halo, néon). Deux effets placés cochés sur la même carte se voient maintenant tous les deux (avant, le dernier cachait l'autre).",
        admin: true,
      },
      {
        text: "Admin > Cartes : la liste des cartes s'affiche de nouveau (elle plantait depuis l'ajout des 12 effets plaçables).",
        admin: true,
      },
    ],
  },
  {
    date: "2026-11-29",
    title: "Cartes : effets d'ambiance réglables, 80 sons de victoire",
    publicTitle: "Petites retouches",
    items: [
      {
        admin: true,
        text: "Cartes : avec la parallaxe et un autre effet qui redessine l'illustration (cosmos, mirage…), toute l'image glisse désormais avec la parallaxe. Les traits lumineux restent collés à l'image au lieu de glisser seuls.",
      },
      {
        admin: true,
        text: "Boîte à idées : nouvelle page « Auteurs ». Pour chaque auteur d'idées, un nom affiché à choisir, qui remplace son nom dans « idée de … » sur toutes les cartes. Champ vide : son nom d'origine revient. Rien n'est effacé.",
      },
      {
        admin: true,
        text: "Effet « Étoiles qui scintillent » refait : des étoiles apparaissent, scintillent et disparaissent, puis renaissent ailleurs, partout sur l'illustration (ou toute la carte en full art et avec Reverse). Les cartes qui ont déjà cet effet changent d'aspect.",
      },
      {
        admin: true,
        text: "Fiche d'une carte : cocher ou décocher un effet ne décale plus rien sur la page. Les réglages des effets cochés sont dans un cadre de taille fixe, qui défile tout seul jusqu'à l'effet qu'on vient de cocher.",
      },
      {
        admin: true,
        text: "9 nouveaux effets d'ambiance au choix : Neige, Nuages de nuit, Gerbe d'étincelles, Confettis, Mouches, Cascade en pixels, Chenillard (placé, plusieurs), Étoiles filantes (quantité réglable) et Averse (toute la carte). Aucune carte ne reçoit d'effet d'office. 37 sons de victoire en plus (115).",
      },
      {
        admin: true,
        text: "23 nouveaux effets d'ambiance au choix dans la fiche d'une carte, dont Vieux film, Film noir, VHS, Orage, Phare, Feux d'artifice, Néon en panne, Brume au sol et Lumière sous l'eau. La carte ne bouge pas ; aucune carte ne reçoit d'effet d'office.",
      },
      {
        admin: true,
        text: "Réglages des effets cochés : force de 0 à 200 % et vitesse. Fumées, vapeur, poussière et nuage de pet se placent sur la carte (1 à 6 sources).",
      },
      {
        admin: true,
        text: "Cartes normales : les effets couvrent maintenant l'illustration seule ; une coche « Reverse » les étend à toute la carte. Glitch : les tranches sautent aussi sur la carte en petit.",
      },
      {
        admin: true,
        text: "Booster : 43 nouveaux sons de victoire au retournement d'une SR ou SSR (5 Sonic, des fanfares de jeux vidéo et des thèmes épiques). Aucun ancien son retiré.",
      },
    ],
  },
  {
    date: "2026-11-27",
    title: "Cartes : effets plus légers à afficher",
    publicTitle: "Petites retouches",
    items: [
      {
        admin: true,
        text: "Booster : une SR ou une SSR retournée joue en même temps un son de victoire tiré au hasard et son son de rareté (le favori « Affinage SR 2 » pour la SR). Son de victoire : 25 s au plus, fondu à la fin. L'aura est là dès la fin du retournement.",
      },
      {
        admin: true,
        text: "Effet Énergie (ex. Spinning spinning) : les zones vives de l'illustration sont calculées une seule fois, seule leur teinte tourne ensuite (carte graphique). Même aspect, moins de calcul à chaque image.",
      },
      {
        admin: true,
        text: "Cartes SSR : la lueur autour du cadre s'arrête net au coin arrondi, en s'amincissant ; plus de fin croissant de lumière qui dépassait du coin.",
      },
      {
        admin: true,
        text: "Booster : l'aura derrière les cartes (épique, légendaire, SR, SSR) devient une vidéo en boucle pré-calculée, même aspect, au lieu d'un calcul à chaque image. Banc des cartes : case « Aura en rendu direct » pour comparer.",
      },
      {
        admin: true,
        text: "Admin des cartes : sur la fiche d'une carte, « Déplacer vers… » propose aussi les étapes de la réserve (1. À traiter, 2. Illustration ok, 3. Description et effet ok, 4. À intégrer à un set) : la carte quitte son set ou la corbeille et prend l'étape choisie.",
      },
      {
        admin: true,
        text: "Cartes SR et SSR : plus de petit carré de lumière aux coins du cadre (en haut à gauche et en bas à droite).",
      },
      {
        admin: true,
        text: "Booster : le son d'une carte (victoire SR/SSR, son propre) part dès l'appui sur la carte, avec le retournement.",
      },
      {
        admin: true,
        text: "Cartes SR : les 14 éclats dorés deviennent une seule image animée pré-calculée, partout. Banc des cartes : plus de choix d'éclats, et le son de « Rejouer le retournement » part dès le clic.",
      },
      {
        admin: true,
        text: "Potodex et planches de cartes : au repos, chaque carte devient une image fixe (cadre et effets arrêtés sur un instant) ; elle s'anime au survol, en grand et à l'ouverture d'un booster. Beaucoup moins de travail pour le navigateur quand il y a des dizaines de cartes.",
      },
      {
        admin: true,
        text: "Banc des cartes : la planche montre autant de cartes qu'une page du Potodex (ou plus, au choix), un clic ouvre la carte en grand comme au Potodex, et on peut glisser une carte pour la changer de place ; ses effets se mettent en pause pendant le geste, pour qu'il reste fluide.",
      },
      {
        admin: true,
        text: "Cartes : cadres SR et SSR, orbite, éclat, holo, lampe, métal et vitrail bougent sans redessiner la carte à chaque image (glissements et rotations seulement). Même rendu, moins de travail pour le navigateur, surtout Firefox.",
      },
      {
        admin: true,
        text: "Cartes : cadres SR et SSR et filets dorés des encadrés dessinés une fois en image (un élément au lieu de ~220 traits), bandes lumineuses simplifiées : 50 à 75 éléments par carte au lieu de 146 à 295. Même rendu.",
      },
      {
        admin: true,
        text: "Cartes SSR : la lueur autour du cadre est portée par ses lumières (4 animations au lieu de 8, même rendu). Une carte hors de l'écran met ses animations en pause.",
      },
      {
        admin: true,
        text: "Potodex et planches : une carte non survolée met en pause ses effets lourds (mirage, énergie, vitrail, aquarelle, glitch), sans éclats dorés SR et avec un grain d'effet sur trois. Au survol, elle redevient complète.",
      },
      {
        admin: true,
        text: "Banc d'essai des cartes : variantes à choisir pour les éclats dorés des SR (6 éclats, 3 groupes, image pré-calculée) et mirage/énergie par paliers, avec la variante active affichée. Le reste du site ne change pas.",
      },
      {
        admin: true,
        text: "Cartes : reflets du cadre cuits dans son image, halo du nom sans filtre, effets de l'illustration dans un calque à part. Plus aucune fusion sur une carte sans effet. Firefox : cadre un peu plus coloré, comme dans Chrome.",
      },
      {
        admin: true,
        text: "Potodex : l'aura des cartes épiques, légendaires, SR et SSR ne respire plus, elle reste fixe (bien plus léger). 12 cartes par page au lieu de 24, et la page suivante est préparée à l'avance : le changement de page est presque immédiat.",
      },
    ],
  },
  {
    date: "2026-11-26",
    title: "Cartes : plus rien ne s'efface au survol dans Firefox",
    publicTitle: "Petites retouches",
    items: [
      {
        admin: true,
        text: "Potodex et fiches : une aura simple qui respire autour des cartes épiques (très légère), légendaires, SR et SSR, aux couleurs de leur rareté. Le gros halo reste réservé à l'ouverture des boosters.",
      },
      {
        admin: true,
        text: "Booster : retourner une SR ou une SSR joue un son de victoire, un nouveau à chaque fois jusqu'à les avoir tous découverts. Le Potodex gagne un onglet « Sons » pour réécouter ceux déjà entendus (caché tant qu'on n'en a aucun).",
      },
      {
        admin: true,
        text: "Cartes : le cadre, le nom, le coût et la puissance ne s'effacent plus quand on survole une carte dans Firefox (booster, Potodex, fiches) : inclinaison sans 3D réelle, même rendu.",
      },
      {
        admin: true,
        text: "Booster : le retournement d'une carte ne montre plus les deux côtés à la fois (retournement « doublé »).",
      },
      {
        admin: true,
        text: "Cartes : nouvel effet « Vent » dans l'éditeur, des traînées d'air et des grains qui tourbillonnent autour de l'illustration.",
      },
      {
        admin: true,
        text: "Effet « Vent » : il tourne maintenant dans l'autre sens, plus fort et plus vite, par rafales irrégulières, comme du vrai vent.",
      },
      {
        admin: true,
        text: "Effet « Vent » refait : des bourrasques de lumière aux couleurs de l'illustration glissent vite le long des tourbillons peints, vers la droite en haut et vers la gauche en bas, avec étincelles et confettis.",
      },
      {
        admin: true,
        text: "Cartes : une carte peut avoir son propre son (normale et full art, à envoyer dans l'éditeur). Il remplace les bruitages quand elle se retourne dans un booster et s'éteint en fondu à la carte suivante ; le banc d'essai le fait réécouter avec « Rejouer le retournement ».",
      },
      {
        admin: true,
        text: "Cartes : filet de sécurité automatique. Avant chaque mise en ligne, les cartes de chaque rareté sont photographiées dans Firefox et Chrome, au repos et au survol : un changement de rendu ou une partie qui disparaît bloque la mise en ligne.",
      },
      {
        admin: true,
        text: "Booster : le son d'une carte (et sa révélation) part dès le début du retournement, sans attendre que la face apparaisse.",
      },
    ],
  },
  {
    date: "2026-11-25",
    title: "Cartes : plus d'aplat rouge ou doré, cadres SR/SSR toujours animés",
    publicTitle: "Petites retouches",
    items: [
      {
        admin: true,
        text: "Cartes : cadre de rareté et filets dorés dessinés sans découpe, plus d'aplat rouge ou doré sur la carte (booster, Potodex). Lumières des cadres SR/SSR : plus de carrés aux coins, animées aussi sans survol dans le Potodex.",
      },
      {
        admin: true,
        text: "Effets « cadre prismatique » et « liseré d'énergie » retirés (ils cachaient le cadre) : plus proposés ni affichés, réglage gardé. Éditeur : cocher un effet ne décale plus la liste (lien « Reprendre ceux de la version… » à place fixe).",
      },
      {
        admin: true,
        text: "Fluidité (booster, Potodex) : l'inclinaison d'une carte suit le pointeur avec un seul calcul par image, les lumières des cadres SR/SSR coûtent moins, et les lueurs d'ambiance du fond s'arrêtent sur ces écrans.",
      },
      {
        admin: true,
        text: "Nouveau « Banc d'essai des cartes » (admin) : une carte, une rangée de booster ou une planche, rareté et effets au choix, strates à couper une à une (3D, holo, cadre…) et compteur d'images par seconde. Pour trouver ce qui fait disparaître une partie des cartes. Lecture seule.",
      },
    ],
  },
  {
    date: "2026-11-24",
    title: "Booster de test : toutes les cartes, même set vide",
    publicTitle: "Petites retouches",
    items: [
      {
        admin: true,
        text: "Cartes : au survol, une carte pouvait se couvrir un instant de la couleur de sa rareté (image et texte cachés). Corrigé : le cadre ne peut plus recouvrir la carte.",
      },
      {
        admin: true,
        text: "Booster de test de l'admin : il pioche dans toutes les cartes du jeu, hors set, sans image et Doublon compris ; seule la corbeille reste exclue. Le bouton d'ouverture apparaît aussi quand le set est vide. Le booster des joueurs ne change pas.",
      },
      {
        admin: true,
        text: "Potodex complet : nouvel onglet « Toutes les cartes », ouvert par défaut, avec chaque carte du jeu (tous sets et réserve) hors corbeille et doublons, Normale et Full art. Lecture seule : ta collection ne change pas.",
      },
    ],
  },
  {
    date: "2026-11-22",
    title: "Nouveaux effets et lumières de cartes",
    publicTitle: "Petites retouches",
    items: [
      "Accueil : les tuiles des apps remplissent toute la largeur du bloc, quelle que soit la taille de la fenêtre. Elles sont plus grandes et réparties en lignes équilibrées (plus de tuile seule sur sa ligne ni de grand vide à droite).",
      {
        admin: true,
        text: "Booster de test de l'admin : il pioche maintenant dans toutes les cartes (réserve « S? » et tous les sets), sauf la corbeille, les cartes marquées Doublon et celles sans image. Le booster des joueurs reste limité au set.",
      },
      {
        admin: true,
        text: "Cartes SSR : deux comètes d'énergie à cœur blanc font sans cesse le tour du cadre arc-en-ciel et débordent un peu en lueur autour de la carte, fluides dans Firefox.",
      },
      {
        admin: true,
        text: "Cartes SR : nouveau cadre carmin étoilé d'or : un carmin vif tourne autour de la carte, de petits éclats dorés scintillent sur le cadre et un halo carmin respire autour. À l'ouverture d'un booster, l'aura de la SR passe aussi au carmin et à l'or.",
      },
      {
        admin: true,
        text: "Cartes : bas de carte revu : set et numéro (« S1 1/100 », « S? » hors set), rareté et étoiles toujours côte à côte, AA juste après dans un cadre plus petit, puis « idée de … » toujours en entier. Textes plus petits et plus serrés ; le texte d'effet trop long rapetisse au lieu d'être coupé.",
      },
      {
        admin: true,
        text: "Cartes : le coût et la puissance restent collés au cadre quand on incline une carte ; avant, sur les cartes non retournables, ils flottaient devant et glissaient tout seuls.",
      },
      {
        admin: true,
        text: "Cartes : les points lumineux se règlent à part pour la normale et la full art : en retirer ou en déplacer un sur une version ne touche plus l'autre. « Reprendre ceux de la version… » recopie effets et points lumineux, seulement quand on clique.",
      },
      {
        admin: true,
        text: "Cartes : deux nouveaux effets visuels, « Lumière de vitrail » (la lumière traverse une illustration en vitrail) et « Énergie vivante » (les zones vives changent de teinte et pulsent).",
      },
      {
        admin: true,
        text: "Cartes : trois nouvelles lumières à placer, avec leur taille : « Eau » (l'image ondule, ronds dans l'eau), « Onde de fusion » (une onde de choc déforme l'image) et « Tourbillon » (l'image s'enroule en spirale).",
      },
      {
        admin: true,
        text: "Cartes : point lumineux plus doux, sans cercle net, et plus de halo blanc qui suit la souris au survol.",
      },
      {
        admin: true,
        text: "Admin cartes : bouton « Retour aux cartes » en haut à droite de la fiche.",
      },
    ],
  },
  {
    date: "2026-11-21",
    title: "Cartes plus lisibles, doublons plus simples",
    items: [
      { admin: true, text: "Cartes : effet visuel Glitch adouci, la carte reste lisible." },
      {
        admin: true,
        text: "Cartes : effets visuels réglables à part pour la normale et la full art.",
      },
      {
        admin: true,
        text: "Admin cartes : « Doublon de » se choisit dans une liste de cartes ; le retour de la fiche garde l'onglet et la vue.",
      },
      {
        admin: true,
        text: "Boîte à idées : « Doublon de » une autre idée, et onglet « Carte à créer ».",
      },
    ],
  },
  {
    date: "2026-11-20",
    title: "Préparation des cartes en 4 étapes",
    items: [
      {
        admin: true,
        text: "Admin cartes : 4 étapes de préparation (de « À traiter » à « À intégrer à un set »), coches de version côte à côte dans la fiche.",
      },
      {
        admin: true,
        text: "Admin cartes : espace de travail hors set, onglet Doublon, l'idée suit sa carte (« Lié à l'idée »).",
      },
    ],
  },
  {
    date: "2026-11-19",
    title: "Boosters plus rapides, étapes de préparation",
    items: [
      {
        admin: true,
        text: "Boosters : le prochain paquet est tiré d'avance et ses illustrations chargées avant le clic.",
      },
      {
        admin: true,
        text: "Admin cartes : étapes de préparation (onglets filtres, classement en un clic), boutons Normale / Full art sous chaque carte, « Tout cocher ».",
      },
    ],
  },
  {
    date: "2026-11-18",
    title: "Boosters fluides dès la première ouverture",
    items: [
      {
        admin: true,
        text: "Boosters : la première ouverture ne saccade plus.",
      },
      {
        admin: true,
        text: "Potodex : sous Firefox, les pastilles de mana et de puissance s'affichent entières sur la petite carte inclinée.",
      },
      {
        admin: true,
        text: "Admin : aperçu « Potodex complet », tout débloqué, en lecture seule.",
      },
    ],
  },
  {
    date: "2026-11-17",
    title: "Auras fluides, carte agrandie sous Firefox",
    items: [
      {
        admin: true,
        text: "Boosters : auras des cartes plus fluides, même rendu.",
      },
      {
        admin: true,
        text: "Cartes : sous Firefox, la carte agrandie s'affiche entière et centrée.",
      },
    ],
  },
  {
    date: "2026-11-16",
    title: "Ouverture des boosters plus vivante",
    items: [
      {
        admin: true,
        text: "Boosters : les auras de toutes les cartes révélées tournent en continu, un peu moins étendues, sans bord visible et toujours présentes derrière la carte quand elle bouge.",
      },
      {
        admin: true,
        text: "Boosters : sous Firefox, l'animation entre la découpe et les cartes s'affiche enfin. Échap sur une carte ouverte en grand ne ferme plus que la carte.",
      },
      {
        admin: true,
        text: "Cartes : l'avertissement « image trop petite » n'apparaît plus qu'en dessous de 1 500 px.",
      },
    ],
  },
  {
    date: "2026-11-15",
    title: "Des cartes qui brillent à l'ouverture",
    items: [
      {
        admin: true,
        text: "Cartes : à l'ouverture d'un booster, chaque carte révélée s'entoure d'une aura qui monte en puissance avec sa rareté. Ailleurs, un simple halo doux au survol, et une carte cliquée s'ouvre en grand, bien nette, même pendant l'ouverture.",
      },
    ],
  },
  {
    date: "2026-11-14",
    title: "Des vrais sons un peu partout",
    items: [
      "TROIS a de vrais bruitages, plus sobres.",
      "Thème JoJo : ORA, MUDA et le thème de Jotaro suivent le volume en direct, même en plein morceau.",
      "Les effets de thème ont leurs vrais sons : le « ドン!! » de One Piece, Mao Mao, et le « tink » des émeraudes.",
      "Morpion Simpson : M. Burns et l'égalité passent en vraie qualité, en VF.",
      {
        admin: true,
        text: "Cartes : nouveau look (plus de coins dorés ni de gemmes, filet doré collé au cadre, full art plus lisible).",
      },
      {
        admin: true,
        text: "Boosters : ouverture plus belle, avec de vrais bruitages, et une carte SR ou mieux garantie au plus tard au 20e paquet.",
      },
      { admin: true, text: "Potodex : cartes plus grandes, rangées en pages." },
    ],
  },
  {
    date: "2026-11-13",
    title: "DOUZE débarque",
    items: [
      "Nouveau jeu : DOUZE, douze épreuves par jour autour du nombre 12. Jouable tout de suite, avec une intro courte et des épreuves qui changent bien d'un jour à l'autre.",
      "En coulisses, les admins préparent les cartes Potopia.",
      {
        admin: true,
        text: "Boosters de cartes en test (le paquet s'ouvre en 3D) et Potodex, l'album où l'on range les cartes trouvées.",
      },
    ],
  },
]);
