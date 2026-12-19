// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ usePathname: () => "/games/douze" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@app/ui", () => ({ PalaceRecord: () => null, WantedPoster: () => null }));
vi.mock("@app/achievements/ui", () => ({
  AchievementToaster: () => null,
  pushAchievementToasts: push,
}));
vi.mock("@/app/actions/achievements", () => ({ markAchievementsSeen: vi.fn() }));

const { AchievementToasterHost } = await import("@/components/AchievementToasterHost");
const { SOLDE_EVENT, SoldeLien, SoldeProvider } = await import("@/components/Solde");
const { onSiteWrite } = await import("@/lib/site-writes");

const UNLOCK = { unlockId: "unlock-1", achievementId: "douze-premiere" };

let root: Root;
let host: HTMLDivElement;
let solde: number;
let unseen: unknown[];
const native = window.fetch;

/** Serveur simulé : fin de la partie du jour de DOUZE (+100) qui débloque un haut-fait (+50). */
const serveur = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === "/api/douze/play" && init?.method === "POST") {
    solde += 100 + 50;
    unseen = [UNLOCK];
    return Response.json({ finished: true });
  }
  if (url === "/api/economy/balance") return Response.json({ balance: solde });
  if (url === "/api/achievements/unseen") {
    const lus = unseen;
    unseen = [];
    return Response.json(lus);
  }
  return new Response(null, { status: 404 });
});

const lectures = (url: string) => serveur.mock.calls.filter(([input]) => String(input) === url);
const attendre = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const montant = () => host.querySelector("a")?.getAttribute("aria-label");

beforeEach(async () => {
  solde = 1000;
  unseen = [];
  serveur.mockClear();
  push.mockClear();
  window.fetch = serveur as typeof window.fetch;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <SoldeProvider initial={1000}>
        <AchievementToasterHost />
        <SoldeLien />
      </SoldeProvider>,
    );
  });
  await attendre(10);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.fetch = native;
});

describe("solde et hauts-faits en temps réel", () => {
  it("fin du jeu du jour : notification de haut-fait et solde à jour, sans rechargement", async () => {
    expect(montant()).toMatch(/1\s?000/);
    // le jeu envoie son coup comme dans games/douze/ui/api.ts
    await act(async () => {
      await window.fetch("/api/douze/play", { method: "POST", body: "{}" });
    });
    await attendre(400);
    expect(montant()).toMatch(/1\s?150/);
    expect(push).toHaveBeenLastCalledWith([UNLOCK]);
    // une seule relecture de chaque : les lectures (GET) ne relancent rien
    expect(lectures("/api/economy/balance")).toHaveLength(1);
    expect(lectures("/api/achievements/unseen").length).toBeGreaterThanOrEqual(1);
  });

  it("toute écriture du site relit le solde (server action, don admin…), pas les lectures", async () => {
    solde = 1234;
    await act(async () => {
      await window.fetch("/boosters", { method: "POST", headers: { "Next-Action": "x" } });
      await window.fetch("/api/economy/balance");
    });
    await attendre(400);
    expect(montant()).toMatch(/1\s?234/);
    expect(lectures("/api/economy/balance")).toHaveLength(2);
  });

  it("potopia:solde pousse un solde tout de suite", async () => {
    await act(async () => {
      window.dispatchEvent(new CustomEvent(SOLDE_EVENT, { detail: 4321 }));
    });
    expect(montant()).toMatch(/4\s?321/);
  });

  it("le dernier abonné rend fetch d'origine", () => {
    const off = onSiteWrite(() => undefined);
    expect(window.fetch).not.toBe(serveur);
    act(() => root.unmount());
    off();
    expect(window.fetch).toBe(serveur);
    root = createRoot(host);
  });
});
