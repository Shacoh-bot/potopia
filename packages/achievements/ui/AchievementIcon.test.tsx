import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AchievementIcon } from "./AchievementIcon";
import { ICON_SCENES, MYSTERY_SCENE, sceneIdPrefix } from "./icon-scenes.generated";

describe("scènes des icônes (généré)", () => {
  const entries = Object.entries(ICON_SCENES);

  it("contient les 169 scènes validées", () => {
    expect(entries).toHaveLength(169);
  });

  it("n'embarque aucune image en data: (les images sont les fichiers de apps/web/public)", () => {
    for (const [id, svg] of entries) {
      expect(svg, id).not.toContain("data:");
      for (const [, href] of svg.matchAll(/<image href="([^"]+)"/g))
        expect(href, id).toMatch(/^\/[\w./-]+$/);
    }
    expect(MYSTERY_SCENE).not.toContain("data:");
  });

  it("préfixe chaque id SVG interne par l'id du haut-fait", () => {
    for (const [id, svg] of entries) {
      for (const [, name = ""] of svg.matchAll(/\sid="([^"]+)"/g))
        expect(name.startsWith(sceneIdPrefix(id)), `${id} : ${name}`).toBe(true);
      for (const [, ref = ""] of svg.matchAll(/url\(#([^)]+)\)/g))
        expect(ref.startsWith(sceneIdPrefix(id)), `${id} : ${ref}`).toBe(true);
    }
  });
});

describe("AchievementIcon", () => {
  const id = "douze-parfait";

  it("rend l'anneau, la scène et la pastille de palier", () => {
    const html = renderToStaticMarkup(
      <AchievementIcon achievementId={id} rank="or" tier={1} tierCount={3} title="Douze" />,
    );
    expect(html).toContain('viewBox="0 0 64 64"');
    expect(html).toContain("<title>Douze</title>");
    expect(html).toContain('data-tier="2"');
    // Ids de la scène remplacés par l'id d'instance : plus de préfixe générique.
    expect(html).not.toContain(sceneIdPrefix(id));
  });

  it("sans paliers, pas de pastille", () => {
    const html = renderToStaticMarkup(<AchievementIcon achievementId={id} rank="bronze" />);
    expect(html).not.toContain("data-tier");
  });

  it("caché non débloqué : icône mystère, sans la scène", () => {
    const html = renderToStaticMarkup(
      <AchievementIcon achievementId={id} rank="platine" tier={2} tierCount={3} hiddenLocked />,
    );
    expect(html).toContain(MYSTERY_SCENE);
    expect(html).not.toContain(String(ICON_SCENES[id]).slice(0, 60));
    expect(html).toContain('data-rank="mystere"');
  });

  it("deux icônes identiques dans la page ont des ids distincts", () => {
    const html = renderToStaticMarkup(
      <div>
        <AchievementIcon achievementId="anim-sonic" rank="argent" />
        <AchievementIcon achievementId="anim-sonic" rank="argent" />
      </div>,
    );
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("verrouillé : grisé", () => {
    const html = renderToStaticMarkup(<AchievementIcon achievementId={id} rank="argent" locked />);
    expect(html).toContain("grayscale(1)");
  });
});
