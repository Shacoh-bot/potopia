// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/(platform)/admin/boosters/actions", () => ({ openBoosterAction: vi.fn() }));
vi.mock("@/app/(platform)/boosters/actions", () => ({}));
vi.mock("@/components/SpinOrb", () => ({ OrbWarmUp: () => null }));
vi.mock("@/components/boosterWarmMemory", () => ({
  isBoosterWarm: () => true,
  prewarmScript: () => "",
  rememberBoosterWarm: () => undefined,
}));
// Écran d'ouverture remplacé par un témoin : ses cartes, « retourner » (1er retournement), fermer,
// rouvrir.
vi.mock("@app/tcg/ui", () => ({
  BoosterOpening: (p: {
    cards: { id: string; isNew?: boolean }[] | null;
    onFirstReveal?: () => void;
    onClose: () => void;
    onAgain?: () => void;
  }) => (
    <div data-testid="opening">
      <span data-cards="">{p.cards ? p.cards.map((c) => c.id).join(",") : "de-dos"}</span>
      <button type="button" data-flip="" disabled={!p.cards} onClick={p.onFirstReveal}>
        retourner
      </button>
      <button type="button" data-close="" onClick={p.onClose}>
        fermer
      </button>
      <button type="button" data-again="" onClick={p.onAgain}>
        encore
      </button>
    </div>
  ),
  BoosterWarmUp: () => null,
  decodeCardImages: () => Promise.resolve(),
  fetchCardImages: () => undefined,
  preloadBoosterOpening: () => undefined,
  preloadBoosterSounds: () => Promise.resolve(),
  WARM_UP_GUARD_MS: 1000,
  warmUpProgress: () => 0,
}));

import {
  BoosterOpener,
  type DeferredOpen,
  VALIDATE_FAILED,
} from "@/app/(platform)/admin/boosters/BoosterOpener";
import type { Pack } from "@/app/(platform)/admin/boosters/pack";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const pack = (ids: string[]): Pack => ({
  setSize: 44,
  token: ids.map((id) => `${id}:normal`).join(","),
  soundIds: ["son-1"],
  cards: ids.map((id) => ({
    id,
    card: { id, layout: "normal" } as never,
    imageUrl: null,
    isNew: true,
  })),
});
const P1 = pack(["a", "b", "c", "d", "e"]);
const P2 = pack(["f", "g", "h", "i", "j"]);

function render(flow: DeferredOpen, next: Pack | null = P1) {
  act(() =>
    root.render(
      <BoosterOpener setCode="S1" fonts="" looks={[]} next={next} remaining={3} deferred={flow} />,
    ),
  );
}
const q = (sel: string) => container.querySelector<HTMLElement>(sel);
const click = (sel: string) => act(() => q(sel)?.click());
const openButton = () =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Ouvrir"));
const flush = () => act(async () => {});
const shownCards = () => q("[data-cards]")?.textContent;

describe("booster de membre : ouverture validée au premier retournement", () => {
  it("« Ouvrir » : cartes aussitôt là et cliquables, sans attendre le serveur (bug du clic)", async () => {
    // serveur muet : ni préparation ni validation ne répondent jamais
    const flow = {
      prepare: vi.fn(() => new Promise<never>(() => {})),
      validate: vi.fn(() => new Promise<never>(() => {})),
    };
    render(flow);
    act(() => openButton()?.click());
    await flush();
    expect(shownCards()).toBe("a,b,c,d,e");
    expect((q("[data-flip]") as HTMLButtonElement).disabled).toBe(false);
    expect(flow.prepare).not.toHaveBeenCalled();
    click("[data-flip]");
    // validation partie, toujours sans réponse : les cartes restent, rien ne se ferme
    expect(flow.validate).toHaveBeenCalledWith("S1", P1.token, ["son-1"]);
    expect(shownCards()).toBe("a,b,c,d,e");
  });

  it("fermer sans retourner : rien n'est validé, rouvrir montre le même paquet", async () => {
    const flow = { prepare: vi.fn(), validate: vi.fn() };
    render(flow);
    act(() => openButton()?.click());
    await flush();
    click("[data-close]");
    act(() => openButton()?.click());
    await flush();
    expect(shownCards()).toBe("a,b,c,d,e");
    expect(flow.validate).not.toHaveBeenCalled();
    expect(flow.prepare).not.toHaveBeenCalled();
  });

  it("validation réussie (une fois) : le paquet suivant est celui renvoyé", async () => {
    const flow = {
      prepare: vi.fn(),
      validate: vi.fn(() => Promise.resolve({ ok: true as const, next: P2, toOpen: 2 })),
    };
    render(flow);
    act(() => openButton()?.click());
    await flush();
    click("[data-flip]");
    click("[data-flip]");
    await flush();
    expect(flow.validate).toHaveBeenCalledTimes(1);
    click("[data-again]");
    await flush();
    expect(shownCards()).toBe("f,g,h,i,j");
  });

  it("« encore » pendant la validation : attend son paquet suivant", async () => {
    let answer: (r: { ok: true; next: Pack; toOpen: number }) => void = () => {};
    const flow = {
      prepare: vi.fn(),
      validate: vi.fn(
        () => new Promise<{ ok: true; next: Pack; toOpen: number }>((r) => (answer = r)),
      ),
    };
    render(flow);
    act(() => openButton()?.click());
    await flush();
    click("[data-flip]");
    click("[data-again]");
    await flush();
    expect(shownCards()).toBe("de-dos");
    await act(async () => answer({ ok: true, next: P2, toOpen: 2 }));
    await flush();
    expect(shownCards()).toBe("f,g,h,i,j");
  });

  it("validation en échec : message clair, et la réouverture relit le paquet (rejouable)", async () => {
    const flow = {
      prepare: vi.fn(() => Promise.resolve({ ok: true as const, pack: P1, toOpen: 3 })),
      validate: vi.fn(() => Promise.reject(new Error("réseau"))),
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(flow);
    act(() => openButton()?.click());
    await flush();
    click("[data-flip]");
    await flush();
    expect(container.textContent).toContain(VALIDATE_FAILED);
    click("[data-close]");
    act(() => openButton()?.click());
    await flush();
    expect(flow.prepare).toHaveBeenCalledWith("S1");
    expect(shownCards()).toBe("a,b,c,d,e");
  });
});
