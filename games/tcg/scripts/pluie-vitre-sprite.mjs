// Images pré-calculées de l'effet « Pluie sur vitre » (ui/visual-effects.tsx, `pluievitre`),
// d'après une vraie vidéo de gouttes sur une vitre : « Raindrops against the window in the night
// city, Las Palmas » (CC0, Wikimedia Commons), images extraites et regardées le 28/11. Aucune image
// de la vidéo n'est reprise : seules les gouttes sont redessinées.
// Ce qu'on y voit, et ce que dessine ce script :
// - des perles rondes immobiles, petites (0,5 à 1,5 % de la largeur ; grossies au double ici, sinon invisibles à la taille d'une carte), nombreuses, sombres au centre
//   avec un liseré clair et un croissant de lumière en bas (la lumière du décor réfractée) ;
// - de loin en loin une coulée : une grosse goutte qui descend vite en zigzag (moins d'une seconde
//   pour traverser), avale les perles sur son passage et laisse une traînée mouillée qui s'efface.
// Usage (depuis games/tcg) : node scripts/pluie-vitre-sprite.mjs
// Écrit apps/web/public/tcg/pluie-vitre-perles.png (perles fixes) et apps/web/public/tcg/pluie-vitre.webp
// (planche de 30 vues côte à côte des coulées, fond transparent), dessinées au double de la carte.
/* global document */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = join(ici, "../../../apps/web/public/tcg");
const VUES = 30;
const [W, H] = [360, 504];

const navigateur = await chromium.launch();
const page = await navigateur.newPage();
const { perles, planche } = await page.evaluate(
  ({ VUES, W, H }) => {
    let s = 2024;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    // Une goutte vue sur la vitre : corps sombre, liseré clair en haut, croissant lumineux en bas.
    const goutte = (g, x, y, rx, ry, a = 1) => {
      g.save();
      g.globalAlpha = a;
      const corps = g.createRadialGradient(x, y - ry * 0.2, 0, x, y, Math.max(rx, ry));
      corps.addColorStop(0, "rgb(8 12 20 / 0.38)");
      corps.addColorStop(0.75, "rgb(5 8 14 / 0.55)");
      corps.addColorStop(1, "rgb(0 0 0 / 0.7)");
      g.fillStyle = corps;
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = Math.max(0.8, rx * 0.2);
      g.strokeStyle = "rgb(240 245 255 / 0.85)";
      g.beginPath();
      g.ellipse(x, y, rx * 0.86, ry * 0.86, 0, Math.PI * 1.15, Math.PI * 1.45);
      g.stroke();
      g.strokeStyle = "rgb(255 230 180 / 0.6)";
      g.lineWidth = Math.max(1, rx * 0.22);
      g.beginPath();
      g.ellipse(x, y, rx * 0.7, ry * 0.7, 0, Math.PI * 0.3, Math.PI * 0.7);
      g.stroke();
      g.restore();
    };
    // Perles fixes.
    const p = document.createElement("canvas");
    p.width = W;
    p.height = H;
    const pg = p.getContext("2d");
    const libres = [];
    for (let i = 0; i < 140; i++) {
      const r = 3 + rnd() * rnd() * 10;
      const x = rnd() * W;
      const y = rnd() * H;
      libres.push([x, y]);
      goutte(pg, x, y, r, r * (1 + rnd() * 0.15));
    }
    // Coulées : 2 par boucle, décalées ; chacune descend en ~0,9 s en zigzag, la traînée s'efface.
    const c = document.createElement("canvas");
    c.width = W * VUES;
    c.height = H;
    const g = c.getContext("2d");
    const coulees = [0, 1].map((k) => {
      const x0 = W * (0.2 + 0.6 * rnd());
      const chemin = [];
      let x = x0;
      for (let y = -10; y <= H + 10; y += 4) {
        x += (rnd() - 0.5) * 7;
        chemin.push([x, y]);
      }
      return { debut: k * 15, duree: 13, chemin, r: 9 + rnd() * 3 };
    });
    for (let v = 0; v < VUES; v++) {
      g.save();
      g.beginPath();
      g.rect(v * W, 0, W, H);
      g.clip();
      for (const cl of coulees) {
        const age = (v - cl.debut + VUES) % VUES;
        const avance = Math.min(1, age / cl.duree);
        const t = avance * avance;
        const n = Math.floor(t * (cl.chemin.length - 1));
        const efface = age > cl.duree ? 1 - (age - cl.duree) / (VUES - cl.duree) : 1;
        // traînée mouillée : bande étroite au liseré clair, qui s'efface
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        cl.chemin
          .slice(0, n + 1)
          .forEach(([x, y], i) => (i ? g.lineTo(v * W + x, y) : g.moveTo(v * W + x, y)));
        g.strokeStyle = `rgb(0 0 0 / ${0.32 * efface})`;
        g.lineWidth = cl.r * 0.9;
        g.stroke();
        g.strokeStyle = `rgb(235 240 255 / ${0.35 * efface})`;
        g.lineWidth = 0.9;
        g.stroke();
        if (age <= cl.duree) {
          const [x, y] = cl.chemin[n];
          goutte(g, v * W + x, y, cl.r, cl.r * 1.35);
        }
      }
      g.restore();
    }
    return { perles: p.toDataURL("image/png"), planche: c.toDataURL("image/webp", 0.82) };
  },
  { VUES, W, H },
);
await navigateur.close();
const ecrire = (nom, url) =>
  writeFileSync(join(sortie, nom), Buffer.from(url.split(",")[1], "base64"));
ecrire("pluie-vitre-perles.png", perles);
ecrire("pluie-vitre.webp", planche);
console.log(`perles et ${VUES} vues de coulées écrites`);
