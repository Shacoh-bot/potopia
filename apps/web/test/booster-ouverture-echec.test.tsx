// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/(platform)/admin/boosters/actions", () => ({ openBoosterAction: vi.fn() }));
vi.mock("@/components/SpinOrb", () => ({ OrbWarmUp: () => null }));
vi.mock("@/components/boosterWarmMemory", () => ({
  isBoosterWarm: () => true,
  prewarmScript: () => "",
  rememberBoosterWarm: () => undefined,
}));
// L'écran d'ouverture réel (3D, vidéo) remplacé par un témoin : cartes reçues ou « de dos ».
vi.mock("@app/tcg/ui", () => ({
  BoosterOpening: ({ cards }: { cards: unknown[] | null }) => (
    <div data-testid="opening">{cards ? `cartes:${cards.length}` : "de-dos"}</div>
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
  OPEN_FAILED,
  OPEN_TIMEOUT_MS,
} from "@/app/(platform)/admin/boosters/BoosterOpener";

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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Action = Parameters<typeof BoosterOpener>[0]["openAction"];

function render(openAction: Action) {
  act(() =>
    root.render(
      <BoosterOpener
        setCode="S1"
        fonts=""
        looks={[]}
        next={null}
        remaining={2}
        openAction={openAction}
      />,
    ),
  );
}
const openButton = () =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Ouvrir"));
const flush = () => act(async () => {});

/** Bug du 20/12 : tirage de membre jamais arrivé, cartes de dos pour toujours, clic sans effet. */
describe("ouverture d'un booster : tirage en échec", () => {
  it("tirage reçu : l'écran d'ouverture a ses cartes (le clic peut les retourner)", async () => {
    render(() =>
      Promise.resolve({
        ok: true,
        cards: ["a", "b"].map((id) => ({ card: { id, layout: "normal" }, imageUrl: null })),
        next: null,
        setSize: 44,
        toOpen: 1,
      } as never),
    );
    act(() => openButton()?.click());
    await flush();
    expect(container.textContent).toContain("cartes:2");
  });

  it("action en échec (rejet) : l'écran se ferme et dit de recharger", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(() => Promise.reject(new Error("504")));
    act(() => openButton()?.click());
    expect(container.textContent).toContain("de-dos");
    await flush();
    expect(container.textContent).not.toContain("de-dos");
    expect(container.textContent).toContain(OPEN_FAILED);
    expect(openButton()).toBeDefined();
  });

  it("tirage qui n'arrive jamais : fermé après le délai", async () => {
    vi.useFakeTimers();
    render(() => new Promise(() => undefined));
    act(() => openButton()?.click());
    expect(container.textContent).toContain("de-dos");
    act(() => vi.advanceTimersByTime(OPEN_TIMEOUT_MS));
    expect(container.textContent).not.toContain("de-dos");
    expect(container.textContent).toContain(OPEN_FAILED);
  });
});
