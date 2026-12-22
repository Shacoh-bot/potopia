import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(platform)/boosters/actions", () => ({
  buyBoosterAction: vi.fn(),
  bonusDebloqueAction: vi.fn(),
  claimFreeBoosterAction: vi.fn(),
  prepareMemberBoosterAction: vi.fn(),
  validateMemberBoosterAction: vi.fn(),
}));
vi.mock("@/app/(platform)/admin/boosters/BoosterOpener", () => ({ BoosterOpener: () => null }));
vi.mock("@app/tcg/ui", () => ({ CardBack: () => null }));

import {
  AIDE_BOOSTERS_GRATUITS,
  BoostersDuJour,
  BulleAideBoosters,
  aideSuivante,
} from "@/components/Boosters";

const texte = (html: string) => html.replaceAll("&#x27;", "'");
const ferme = { ouvert: false, epingle: false };

/** « ? » des boosters gratuits (19/12) : bulle d'aide accessible, title des tuiles à jour. */
describe("boosters gratuits : aide « ? »", () => {
  it("la bulle est un role=tooltip avec les 3 explications", () => {
    const html = texte(renderToStaticMarkup(<BulleAideBoosters id="aide" />));
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("un booster offert chaque jour. Revient à minuit (heure de Paris).");
    expect(html).toContain(
      "finis un des 3 jeux du jour (DOUZE, TROIS ou Pose JoJo) pour le débloquer. Revient à minuit (heure de Paris).",
    );
    expect(html).toContain("Un clic sur un booster disponible l'ajoute à tes boosters.");
  });

  it("s'ouvre au focus, au survol et au toucher ; Échap ou un clic ailleurs la ferment", () => {
    expect(aideSuivante(ferme, "focus").ouvert).toBe(true);
    expect(aideSuivante(ferme, "survol").ouvert).toBe(true);
    const epinglee = aideSuivante(aideSuivante(ferme, "focus"), "clic");
    expect(epinglee).toEqual({ ouvert: true, epingle: true });
    expect(aideSuivante(epinglee, "sortie").ouvert).toBe(true);
    expect(aideSuivante(epinglee, "echap").ouvert).toBe(false);
    expect(aideSuivante(epinglee, "dehors").ouvert).toBe(false);
    expect(aideSuivante({ ouvert: true, epingle: false }, "sortie").ouvert).toBe(false);
  });

  it("le cadre a son bouton « ? » et les tuiles un title à jour", () => {
    const html = texte(
      renderToStaticMarkup(
        <BoostersDuJour etat={{ dailyTaken: false, bonusUnlocked: false, bonusTaken: false }} />,
      ),
    );
    expect(html).toContain('aria-label="Comment marchent les boosters gratuits ?"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(
      `title="Daily : ${AIDE_BOOSTERS_GRATUITS.daily} ${AIDE_BOOSTERS_GRATUITS.clic}"`,
    );
    expect(html).toContain(
      `title="Défi : ${AIDE_BOOSTERS_GRATUITS.defi} ${AIDE_BOOSTERS_GRATUITS.clic}"`,
    );
  });
});
