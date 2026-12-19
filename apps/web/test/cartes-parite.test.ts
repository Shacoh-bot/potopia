import { db } from "@app/db";
import { truncateTestDb } from "@app/db/testing";
import {
  type Card,
  type CardLayout,
  cardVersions,
  countSetCards,
  createCard,
  ensureSet,
  getCard,
  getPotodex,
  setSetPublished,
  trashCards,
} from "@app/tcg";
import { beforeEach, describe, expect, it } from "vitest";
import { cardFaces, imageId } from "@/app/(platform)/admin/cartes/images";
import { memberCardFaces, memberPackOf } from "@/lib/member-cards";

/*
 * Audit du 19/12 : ce qu'un admin règle en Admin > Cartes (référence : l'aperçu de la fiche) doit
 * être IDENTIQUE pour les joueurs, à l'ouverture des boosters et dans le Potodex (petite carte et
 * carte agrandie : les mêmes données, `GameCard`). Toutes les données ci-dessous sont inventées.
 */

const ADMIN = { id: "user-admin", discordId: "100000000000000001" };
const MEMBER = { id: "user-member", discordId: "100000000000000002" };
const BASE = { type: "Créature", cost: 2, power: 3 } as const;

/** Une carte de test, réglée directement en base comme après « Enregistrer » dans l'admin. */
async function card(
  name: string,
  rarity: "common" | "uncommon" | "rare" | "epic" | "sr" | "ssr",
  setId: string,
  data: Record<string, unknown>,
  effects: { normal?: string[]; fullart?: string[] } = {},
  ideaId?: string,
) {
  const created = await createCard(ADMIN, { ...BASE, name, rarity, setId, ideaId });
  await db.tcgCard.update({ where: { id: created.id }, data });
  for (const version of ["normal", "fullart"] as const)
    await db.tcgCardVisualEffect.createMany({
      data: (effects[version] ?? []).map((effectKey, position) => ({
        cardId: created.id,
        version,
        effectKey,
        position,
      })),
    });
  return created.id;
}

let ids: Record<string, string> = {};

beforeEach(async () => {
  await truncateTestDb();
  for (const u of [
    { id: ADMIN.id, name: "Admin" },
    { id: MEMBER.id, name: "Membre" },
    { id: "auteur-1", name: "Nom d'origine" },
  ])
    await db.user.create({ data: { ...u, email: `${u.id}@example.test` } });
  await db.ideaUpload.create({
    data: { key: "ideas/idee.webp", userId: "auteur-1", contentType: "image/webp", size: 1 },
  });
  await db.ideaAuthorAlias.create({ data: { userId: "auteur-1", displayName: "Nom choisi" } });
  const ideaId = (
    await db.idea.create({
      data: {
        authorId: "auteur-1",
        title: "Idée",
        description: "Texte",
        imageKey: "ideas/idee.webp",
      },
    })
  ).id;
  for (const key of ["vieux-film", "glitch", "neige"])
    await db.tcgVisualEffect.upsert({ where: { key }, create: { key, name: key }, update: {} });
  const setId = (await ensureSet(ADMIN, { code: "S1", name: "Set de test" })).id;

  ids = {
    // normale sans illustration propre : l'image de l'idée ; AA avec la sienne, effets empilés
    sansImage: await card(
      "Sans image",
      "uncommon",
      setId,
      {
        hasFullArt: true,
        imageKeyFull: "cards/aa.webp",
        imageKeyFullSmall: "cards/aa-small.webp",
        effectTuning: { "vieux-film": { strength: 1, speed: 1 } },
        effectTuningFull: { glitch: { strength: 0.5 } },
      },
      { normal: ["vieux-film"], fullart: ["neige", "glitch"] },
      ideaId,
    ),
    // AA désactivée : jamais tirée ni montrée
    aaOff: await card("AA désactivée", "rare", setId, {
      imageKey: "cards/a.webp",
      imageKeySmall: "cards/a-small.webp",
      hasFullArt: false,
      imageKeyFull: "cards/a-aa.webp",
    }),
    // full art seule (SSR) : points lumineux, son, cadrage de l'AA
    fullSeule: await card(
      "Full art seule",
      "ssr",
      setId,
      {
        hasNormal: false,
        hasFullArt: true,
        imageKeyFull: "cards/f.webp",
        glowPointsFull: [{ x: 40, y: 30, kind: "star" }],
        revealSoundKeyFull: "sounds/f.mp3",
        imageFrameFull: { x: 10, y: -5, zoom: 1.4 },
      },
      { fullart: ["glitch"] },
    ),
    // points lumineux et son de la normale, cadrage « image entière »
    lumiere: await card("Lumière", "sr", setId, {
      imageKey: "cards/l.webp",
      glowPoints: [{ x: 50, y: 50, kind: "flare" }],
      revealSoundKey: "sounds/l.mp3",
      imageFrame: { x: 0, y: 0, zoom: 1, whole: true },
    }),
  };
  // une carte du set partie à la corbeille ne compte plus dans « n/N »
  const trashed = await createCard(ADMIN, { ...BASE, name: "Corbeille", rarity: "common", setId });
  await trashCards(ADMIN, [trashed.id]);

  await setSetPublished(ADMIN, { setCode: "S1", published: true });
  for (const id of Object.values(ids)) {
    const c = await getCard(ADMIN, id);
    for (const version of c ? cardVersions(c) : [])
      await db.tcgOwnedCard.create({ data: { userId: MEMBER.id, cardId: id, version, count: 1 } });
  }
});

/** Ce que voit l'aperçu de Admin > Cartes > Carte : la carte de la fiche, dans chaque version active. */
async function adminFaces() {
  const faces = [];
  for (const id of Object.values(ids)) {
    const c = (await getCard(ADMIN, id)) as Card;
    for (const layout of cardVersions(c) as CardLayout[])
      faces.push(...(await cardFaces(ADMIN, [{ ...c, layout }])));
  }
  return new Map(faces.map((f) => [imageId(f.card), f]));
}

describe("cartes : l'aperçu admin et les joueurs voient la même chose", () => {
  it("Potodex (petite et agrandie) et ouverture de booster = aperçu admin, champ par champ", async () => {
    const admin = await adminFaces();
    const dex = await getPotodex(MEMBER, { setCode: "S1" });
    const found = dex.entries.flatMap((e) => (e.found ? [e.card] : []));
    const potodex = await memberCardFaces(found, dex.size);
    // l'ouverture reçoit la taille du set du Potodex (boosters/actions.ts)
    const pack = await memberPackOf(found, dex.size);

    // mêmes versions : une version désactivée n'existe pas pour les joueurs
    expect(potodex.map((f) => imageId(f.card)).sort()).toEqual([...admin.keys()].sort());
    for (const face of potodex) {
      const ref = admin.get(imageId(face.card));
      // seuls la note d'admin et le lien vers l'idée sont retirés aux joueurs
      expect(face).toEqual({ ...ref, card: { ...ref?.card, adminNote: null, ideaId: null } });
      const opened = pack.cards.find((c) => `${c.id}:${c.card.layout}` === imageId(face.card));
      expect(opened).toEqual({
        id: face.card.id,
        card: face.card,
        imageUrl: face.imageUrl,
        revealSoundUrl: face.revealSoundUrl,
      });
    }
    expect(pack.setSize).toBe(dex.size);
  });

  it("les règles de l'aperçu admin : image de l'idée, auteur renommé, effets dans l'ordre, n/N", async () => {
    const admin = await adminFaces();
    const normal = admin.get(`${ids.sansImage}:normal`);
    const full = admin.get(`${ids.sansImage}:fullart`);
    expect(normal?.imageUrl).toContain("ideas/idee.webp");
    expect(normal?.card.author).toBe("Nom choisi");
    expect(full?.imageUrl).toContain("cards/aa-small.webp");
    expect(full?.card.imageUrlLarge).toContain("cards/aa.webp");
    expect(full?.card.visualEffectKeysFull).toEqual(["neige", "glitch"]);
    expect(admin.has(`${ids.aaOff}:fullart`)).toBe(false);
    expect(admin.has(`${ids.fullSeule}:normal`)).toBe(false);
    expect(admin.get(`${ids.fullSeule}:fullart`)?.revealSoundUrl).toContain("sounds/f.mp3");
    // 4 cartes numérotées dans le set (la corbeille n'en est plus) : admin = Potodex
    const dex = await getPotodex(MEMBER, { setCode: "S1" });
    expect(normal?.setSize).toBe(4);
    expect(dex.size).toBe(4);
    const setId = normal?.card.setId ?? "";
    expect((await countSetCards(ADMIN, [setId])).get(setId)).toBe(dex.size);
  });
});
