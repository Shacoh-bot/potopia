import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  present: true,
  fail: false,
  puts: [] as unknown[],
}));

vi.mock("@app/storage", () => ({
  headObject: async () => {
    if (mocks.fail) throw new Error("stockage non configuré");
    return mocks.present ? { contentType: "audio/mpeg", contentLength: 1 } : null;
  },
  presignGetStable: async (key: string) => `signe:${key}`,
  presignPut: async (input: unknown) => {
    mocks.puts.push(input);
    return "https://stockage.example/put";
  },
}));

const { createTraineauMusicUpload, getTraineauMusicUrl, TRAINEAU_MUSIC_KEY } =
  await import("../lib/traineau-music");

beforeEach(() => {
  mocks.present = true;
  mocks.fail = false;
  mocks.puts = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("musique du Traîneau express", () => {
  it("URL présignée de la clé fixe quand la musique est envoyée", async () => {
    expect(TRAINEAU_MUSIC_KEY).toBe("event/noel-2026/musique.mp3");
    expect(await getTraineauMusicUrl()).toBe("signe:event/noel-2026/musique.mp3");
  });

  it("sans fichier ou sans stockage : null (jeu muet), sans erreur", async () => {
    mocks.present = false;
    expect(await getTraineauMusicUrl()).toBeNull();
    mocks.fail = true;
    expect(await getTraineauMusicUrl()).toBeNull();
  });

  it("envoi : MP3 seulement, 10 Mo au plus, à la clé fixe", async () => {
    await expect(
      createTraineauMusicUpload({ contentType: "audio/wav", size: 10 }),
    ).rejects.toThrow();
    await expect(
      createTraineauMusicUpload({ contentType: "audio/mpeg", size: 11 * 1024 * 1024 }),
    ).rejects.toThrow();
    await expect(
      createTraineauMusicUpload({ contentType: "audio/mpeg", size: 0 }),
    ).rejects.toThrow();
    expect(mocks.puts).toHaveLength(0);
    const { url } = await createTraineauMusicUpload({ contentType: "audio/mpeg", size: 1_700_000 });
    expect(url).toBe("https://stockage.example/put");
    expect(mocks.puts).toEqual([
      {
        key: "event/noel-2026/musique.mp3",
        contentType: "audio/mpeg",
        contentLength: 1_700_000,
        expiresIn: 300,
      },
    ]);
  });
});
