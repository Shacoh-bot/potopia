// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ usePathname: () => "/boosters" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@app/ui", async (orig) => ({
  ...(await orig<object>()),
  PalaceRecord: () => null,
  WantedPoster: () => null,
}));
vi.mock("@app/achievements/ui", () => ({
  AchievementToaster: () => null,
  pushAchievementToasts: push,
}));
vi.mock("@/app/actions/achievements", () => ({ markAchievementsSeen: vi.fn() }));
vi.mock("@/app/(platform)/admin/boosters/actions", () => ({ openBoosterAction: vi.fn() }));
vi.mock("@/components/SpinOrb", () => ({ OrbWarmUp: () => null }));
vi.mock("@/components/boosterWarmMemory", () => ({
  isBoosterWarm: () => true,
  prewarmScript: () => "",
  rememberBoosterWarm: () => undefined,
}));
// L'écran d'ouverture réel (3D, vidéo) remplacé par un témoin qui peut être refermé.
vi.mock("@app/tcg/ui", () => ({
  BoosterOpening: ({ onClose, onAgain }: { onClose: () => void; onAgain?: () => void }) => (
    <div>
      <button type="button" onClick={onClose}>
        Fermer
      </button>
      {onAgain && (
        <button type="button" onClick={onAgain}>
          Encore
        </button>
      )}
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

const { AchievementToasterHost } = await import("@/components/AchievementToasterHost");
const { SoldeLien, SoldeProvider } = await import("@/components/Solde");
const { BoosterOpener } = await import("@/app/(platform)/admin/boosters/BoosterOpener");
const { revealsHeld } = await import("@/lib/reveal-hold");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ALT_ART = { unlockId: "unlock-alt", achievementId: "premiere-alt-art" };
const DOUZE = { unlockId: "unlock-douze", achievementId: "douze-premiere" };

let root: Root;
let host: HTMLDivElement;
let solde: number;
/** Déblocages pas encore vus en base (jamais marqués vus ici : le toast est simulé). */
let unseen: unknown[];
const native = window.fetch;

/**
 * Serveur simulé. Ouverture d'un paquet (server action, POST) : prix -100, Alt Art tirée qui
 * débloque un haut-fait (+50). Partie du jour de DOUZE : +100 et un haut-fait (+50).
 */
const serveur = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === "/boosters" && init?.method === "POST") {
    solde += -100 + 50;
    unseen = [ALT_ART];
    return Response.json({});
  }
  if (url === "/api/douze/play" && init?.method === "POST") {
    solde += 100 + 50;
    unseen = [DOUZE];
    return Response.json({ finished: true });
  }
  if (url === "/api/economy/balance") return Response.json({ balance: solde });
  if (url === "/api/achievements/unseen") return Response.json(unseen);
  return new Response(null, { status: 404 });
});

/** L'action d'ouverture des membres : une écriture du site, puis le tirage. */
const ouvrir = async () => {
  await window.fetch("/boosters", { method: "POST", headers: { "Next-Action": "x" } });
  return {
    ok: true,
    cards: [{ card: { id: "alt", layout: "normal" }, imageUrl: null }],
    next: null,
    setSize: 44,
    toOpen: 1,
  } as never;
};

const attendre = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const montant = () => host.querySelector("a")?.getAttribute("aria-label") ?? "";
const bouton = (texte: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(texte));
const toasts = () => push.mock.calls.map(([lus]) => lus as unknown[]).filter((l) => l.length > 0);

function rendre(avecOuverture: boolean) {
  return act(async () => {
    root.render(
      <SoldeProvider initial={1000}>
        <AchievementToasterHost />
        <SoldeLien />
        {avecOuverture && (
          <BoosterOpener
            setCode="S1"
            fonts=""
            looks={[]}
            next={null}
            remaining={3}
            openAction={ouvrir}
            holdReveals
          />
        )}
      </SoldeProvider>,
    );
  });
}

beforeEach(() => {
  solde = 1000;
  unseen = [];
  serveur.mockClear();
  push.mockClear();
  window.fetch = serveur as typeof window.fetch;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.fetch = native;
});

/** Demande du 21/12 : un haut-fait débloqué par un paquet ne doit pas spoiler son contenu. */
describe("hauts-faits sans spoil à l'ouverture d'un paquet", () => {
  it("pendant l'ouverture : ni toast ni solde qui monte ; à la fermeture : toast et solde", async () => {
    await rendre(true);
    await attendre(10);
    act(() => bouton("Ouvrir")?.click());
    await attendre(400);
    expect(revealsHeld()).toBe(true);
    expect(toasts()).toEqual([]);
    expect(montant()).toMatch(/1\s?000/);

    act(() => bouton("Fermer")?.click());
    await attendre(400);
    expect(revealsHeld()).toBe(false);
    expect(toasts()).toEqual([[ALT_ART]]);
    expect(montant()).toMatch(/950/);
  });

  it("paquet suivant ouvert sans fermer : toujours retenu, tout arrive à la fermeture", async () => {
    await rendre(true);
    act(() => bouton("Ouvrir")?.click());
    await attendre(400);
    act(() => bouton("Encore")?.click());
    await attendre(400);
    expect(revealsHeld()).toBe(true);
    expect(toasts()).toEqual([]);
    expect(montant()).toMatch(/1\s?000/);
    act(() => bouton("Fermer")?.click());
    await attendre(400);
    expect(toasts()).toEqual([[ALT_ART]]);
    expect(montant()).toMatch(/900/);
  });

  it("page quittée pendant l'ouverture : retenue levée, toast affiché", async () => {
    await rendre(true);
    act(() => bouton("Ouvrir")?.click());
    await attendre(400);
    expect(toasts()).toEqual([]);
    await rendre(false);
    await attendre(400);
    expect(revealsHeld()).toBe(false);
    expect(toasts()).toEqual([[ALT_ART]]);
  });

  it("onglet fermé pendant l'ouverture : rien de marqué vu, toast à la visite suivante", async () => {
    await rendre(true);
    act(() => bouton("Ouvrir")?.click());
    await attendre(400);
    expect(toasts()).toEqual([]);
    act(() => root.unmount());
    push.mockClear();
    // nouvelle visite : le déblocage est toujours « pas vu » en base
    root = createRoot(host);
    await rendre(false);
    await attendre(10);
    expect(toasts()).toEqual([[ALT_ART]]);
  });

  it("haut-fait de jeu (hors paquet) : toast et solde immédiats", async () => {
    await rendre(false);
    await act(async () => {
      await window.fetch("/api/douze/play", { method: "POST", body: "{}" });
    });
    await attendre(400);
    expect(toasts()).toEqual([[DOUZE]]);
    expect(montant()).toMatch(/1\s?150/);
  });
});
