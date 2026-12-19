// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rollStandGrades, StandCard, STAND_GRADES } from "../../../packages/ui/src/StandCard";

// Fiche de Stand (thème JoJo) : notes de A à E tirées au hasard, relancées (avec le nom) au clic.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const grades = () => [...host.querySelectorAll(".jojo-stand-grade")].map((g) => g.textContent);
const standName = () => host.querySelector(".jojo-stand-name")?.textContent;

it("le tirage ne donne que des notes de A à E, six à la fois", () => {
  for (let k = 0; k < 500; k++) {
    const notes = rollStandGrades();
    expect(notes).toHaveLength(6);
    for (const n of notes) expect(STAND_GRADES[n]).toMatch(/^[A-E]$/);
  }
  expect(rollStandGrades(() => 0)).toEqual([0, 0, 0, 0, 0, 0]);
  expect(rollStandGrades(() => 0.999999)).toEqual([4, 4, 4, 4, 4, 4]);
});

it("un clic sur la fiche relance toutes les notes et le nom ; pas le bouton STAND", () => {
  act(() =>
    root.render(<StandCard userId="u-1" name="Jotaro Kujo" image={null} requiem={false} />),
  );
  const before = grades();
  expect(before).toHaveLength(6);
  for (const g of before) expect(g).toMatch(/^[A-E]$/);
  const name0 = standName();

  // bouton STAND : rien ne change
  act(() => host.querySelector<HTMLElement>("[data-stand-toggle]")?.click());
  expect(grades()).toEqual(before);
  expect(standName()).toBe(name0);

  vi.spyOn(Math, "random").mockReturnValue(0);
  act(() => host.querySelector<HTMLElement>(".jojo-stand-user")?.click());
  expect(grades()).toEqual(["E", "E", "E", "E", "E", "E"]);
  expect(standName()).not.toBe(name0);

  vi.spyOn(Math, "random").mockReturnValue(0.99);
  act(() => host.querySelector<HTMLElement>(".jojo-stand-name")?.click());
  expect(grades()).toEqual(["A", "A", "A", "A", "A", "A"]);
});
