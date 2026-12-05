// @vitest-environment happy-dom
/* eslint-disable @next/next/no-html-link-for-pages -- le test clique de vrais liens <a> */
// Perf « chargement » (05/12) : écran de chargement dès le clic (P5), cache des fichiers publics
// oubliés (P2), rien de préchargé sur la page de connexion (P9).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/app/(platform)/loading", () => ({
  default: () => <div data-testid="chargement">Chargement</div>,
}));

const { NavPending } = await import("@/app/(platform)/NavPending");

let host: HTMLDivElement;
let root: Root;

function draw() {
  act(() =>
    root.render(
      <NavPending>
        <a href="/potodex">Potodex</a>
        {/* comme le <Link> de Next : le clic est annulé, la navigation se fait par le routeur */}
        <a href="/jeux" onClick={(e) => e.preventDefault()}>
          Lien Next
        </a>
        <a href="/?page=2">Même page</a>
        <a href="https://example.com/">Ailleurs</a>
      </NavPending>,
    ),
  );
}
const link = (text: string) =>
  [...host.querySelectorAll("a")].find((a) => a.textContent === text) as HTMLAnchorElement;
const click = (a: HTMLAnchorElement, init: MouseEventInit = {}) =>
  act(() => {
    // le test empêche la vraie navigation de happy-dom, après le passage de NavPending
    const stop = (e: Event) => e.preventDefault();
    window.addEventListener("click", stop, { once: true });
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  });
const loading = () => host.querySelector("[data-testid=chargement]") !== null;

beforeEach(() => {
  vi.useFakeTimers();
  pathname = "/";
  history.replaceState(null, "", "/");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  draw();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

it("montre l'écran de chargement dès le clic sur une autre page, puis la nouvelle page", () => {
  click(link("Potodex"));
  act(() => void vi.advanceTimersByTime(150));
  expect(loading()).toBe(true);
  expect((host.querySelector(".page-stagger") as HTMLElement).hidden).toBe(true);
  pathname = "/potodex";
  draw();
  expect(loading()).toBe(false);
  expect((host.querySelector(".page-stagger") as HTMLElement).hidden).toBe(false);
});

it("montre aussi l'écran pour un lien qui annule le clic, comme le <Link> de Next", () => {
  click(link("Lien Next"));
  act(() => void vi.advanceTimersByTime(150));
  expect(loading()).toBe(true);
});

it("rien pour un lien de la même page, externe, ou ouvert à part (Ctrl)", () => {
  click(link("Même page"));
  click(link("Ailleurs"));
  click(link("Potodex"), { ctrlKey: true });
  act(() => void vi.advanceTimersByTime(500));
  expect(loading()).toBe(false);
});

it("une navigation qui n'aboutit pas ne laisse pas l'écran affiché", () => {
  click(link("Potodex"));
  act(() => void vi.advanceTimersByTime(16000));
  expect(loading()).toBe(false);
});

it("les fichiers publics des cartes, auras, poses, Spyro et avatars ont un cache", async () => {
  const { default: config } = await import("../next.config");
  const sources = ((await config.headers?.()) ?? []).map((h) => h.source).join(" ");
  for (const dir of ["tcg", "spyro", "avatar-assets", "brand", "audio", "jojo"]) {
    expect(sources).toMatch(new RegExp(`[(|/]${dir}[|)/]`));
  }
  expect(sources).toContain("/pose/:file(");
});

it("les fichiers publics mis en cache ne passent pas par le proxy (pas de redirection gardée en cache)", async () => {
  const { config } = await import("../proxy");
  const matched = (path: string) => config.matcher.some((m) => new RegExp(`^${m}$`).test(path));
  for (const f of [
    "/pose/akira-guitar.webp",
    "/tcg/aura/epic.webm",
    "/spyro/a.png",
    "/audio/spin2.mp3",
  ]) {
    expect(matched(f)).toBe(false);
  }
  for (const page of ["/pose", "/admin", "/"]) expect(matched(page)).toBe(true);
});

it("aucun préchargement d'effet sur la page de connexion", async () => {
  const { guestPage } = await import("@app/ui");
  history.replaceState(null, "", "/login");
  expect(guestPage()).toBe(true);
  history.replaceState(null, "", "/potodex");
  expect(guestPage()).toBe(false);
});
