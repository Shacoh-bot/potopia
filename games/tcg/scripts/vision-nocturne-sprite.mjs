// Images pré-calculées de l'effet « Vision nocturne » (ui/visual-effects.tsx, `visionnocturne`),
// d'après une vraie vue à travers des jumelles de vision nocturne : « Hostage Rescue Team of the FBI
// piloting an air boat at night with night vision goggles » (FBI, domaine public, Wikimedia
// Commons), images extraites et regardées le 28/11. Aucune image de la vidéo n'est reprise.
// Ce qu'on y voit, et ce que dessine ce script : des scintillements, points clairs de 1 à 2 px qui
// s'allument une seule image à un endroit au hasard (une dizaine par image, plus dans les zones
// claires du ciel) ; le bruit fin du tube (tuile de grain du vieux film, réutilisée) ; la teinte
// verte, le flou de lumière et l'oculaire rond sont en CSS (tcg.css).
// Usage (depuis games/tcg) : node scripts/vision-nocturne-sprite.mjs
// Écrit apps/web/public/tcg/vision-nocturne.png (planche de 12 vues côte à côte, fond transparent).
/* global document */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ici = dirname(fileURLToPath(import.meta.url));
const VUES = 12;
const [LARGEUR, HAUTEUR] = [180, 252];

const navigateur = await chromium.launch();
const page = await navigateur.newPage();
const planche = await page.evaluate(
  ({ VUES, W, H }) => {
    let s = 2009;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const c = document.createElement("canvas");
    c.width = W * VUES;
    c.height = H;
    const g = c.getContext("2d");
    for (let v = 0; v < VUES; v++) {
      const n = 8 + Math.floor(rnd() * 8);
      for (let i = 0; i < n; i++) {
        const x = v * W + rnd() * W;
        const y = rnd() * H;
        const r = rnd() < 0.2 ? 1.6 : 0.9;
        const halo = g.createRadialGradient(x, y, 0, x, y, r * 2.5);
        halo.addColorStop(0, "rgb(230 255 240 / 0.95)");
        halo.addColorStop(0.4, "rgb(190 255 215 / 0.5)");
        halo.addColorStop(1, "rgb(190 255 215 / 0)");
        g.fillStyle = halo;
        g.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
      }
    }
    return c.toDataURL("image/png");
  },
  { VUES, W: LARGEUR, H: HAUTEUR },
);
await navigateur.close();
writeFileSync(
  join(ici, "../../../apps/web/public/tcg/vision-nocturne.png"),
  Buffer.from(planche.split(",")[1], "base64"),
);
console.log(`${VUES} vues de ${LARGEUR} × ${HAUTEUR} écrites`);
