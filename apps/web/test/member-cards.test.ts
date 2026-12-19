import type { Card } from "@app/tcg";
import { beforeEach, describe, expect, it, vi } from "vitest";

// stockage et idées simulés : on vérifie quelle image le membre reçoit, sans base ni R2
const mocks = vi.hoisted(() => ({
  ideaImages: new Map<string, string>(),
  asked: [] as string[][],
}));
vi.mock("@app/storage", () => ({ presignGetStable: async (key: string) => `signe:${key}` }));
vi.mock("@app/ideas", () => ({
  listCardIdeaAuthorNames: async (ids: string[]) =>
    new Map(ids.filter((id) => id === "idee-1").map((id) => [id, "Vargas"])),
  listCardIdeaImageUrls: async (ids: string[]) => {
    mocks.asked.push(ids);
    return new Map(
      ids.flatMap((id) => (mocks.ideaImages.has(id) ? [[id, mocks.ideaImages.get(id)]] : [])),
    );
  },
}));

import { memberCardFaces } from "@/lib/member-cards";

const card = (over: Partial<Card>) =>
  ({
    id: "c1",
    layout: "normal",
    imageKey: null,
    imageKeyFull: null,
    imageKeySmall: null,
    imageKeyFullSmall: null,
    revealSoundKey: null,
    revealSoundKeyFull: null,
    ideaId: null,
    adminNote: "note",
    ...over,
  }) as unknown as Card;

describe("illustrations des cartes pour un membre", () => {
  beforeEach(() => {
    mocks.ideaImages.clear();
    mocks.asked.length = 0;
  });

  it("une carte sans illustration propre montre l'image de son idée (Creepy IRL)", async () => {
    mocks.ideaImages.set("idee-1", "signe:ideas/idee-1.webp");
    const [face] = await memberCardFaces([card({ ideaId: "idee-1" })], 64);
    expect(face?.imageUrl).toBe("signe:ideas/idee-1.webp");
    // l'idée reste une boîte noire : ni lien vers elle, ni auteur, ni note d'admin
    expect(face?.card.ideaId).toBeNull();
    // « Idée de … » : seulement le nom affiché de l'auteur (nom choisi par un admin)
    expect(face?.card.author).toBe("Vargas");
    expect(face?.card.adminNote).toBeNull();
  });

  it("une carte avec son illustration garde la sienne et ne lit pas son idée", async () => {
    const [face] = await memberCardFaces(
      [card({ ideaId: "idee-1", imageKey: "cards/c1.webp", imageKeySmall: "cards/c1-s.webp" })],
      64,
    );
    expect(face?.imageUrl).toBe("signe:cards/c1-s.webp");
    expect(face?.card.imageUrlLarge).toBe("signe:cards/c1.webp");
    expect(mocks.asked).toEqual([[]]);
  });

  it("sans illustration ni image d'idée : « Illustration à venir »", async () => {
    const [face] = await memberCardFaces([card({ ideaId: "idee-2" })], 64);
    expect(face?.imageUrl).toBeNull();
  });
});
