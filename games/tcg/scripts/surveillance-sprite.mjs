// Images pré-calculées de l'effet « Caméra de surveillance » (ui/visual-effects.tsx, `surveillance`),
// d'après une vraie vidéo de caméra de surveillance : « CCTV footage of wallet theft at Ezymart in
// Newtown, Sydney, NSW » (domaine public, Wikimedia Commons), images extraites et regardées le 28/11.
// Aucune image de la vidéo n'est reprise. Ce qu'on y voit, et ce que dessine ce script : en haut à
// gauche l'horodatage « AAAA-MM-JJ Jour HH:MM:SS » en caractères blancs carrés cernés de noir, qui
// avance d'une seconde à chaque seconde ; en bas à droite le nom de la caméra (« HDIPCAM »), même
// écriture. Usage (depuis games/tcg) : node scripts/surveillance-sprite.mjs
// Écrit apps/web/public/tcg/surveillance-heure.png (planche de 60 vues : une par seconde) et
// apps/web/public/tcg/surveillance-camera.png.
/* global document */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = join(ici, "../../../apps/web/public/tcg");
const VUES = 60;
const [W, H] = [320, 24];

const navigateur = await chromium.launch();
const page = await navigateur.newPage();
const { heure, camera } = await page.evaluate(
  ({ VUES, W, H }) => {
    const ecrire = (g, texte, x, y) => {
      g.font = `bold ${H * 0.72}px "Courier New", monospace`;
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = H * 0.13;
      g.strokeStyle = "#000";
      g.strokeText(texte, x, y);
      g.fillStyle = "#f4f4f4";
      g.fillText(texte, x, y);
    };
    const c = document.createElement("canvas");
    c.width = W * VUES;
    c.height = H;
    const g = c.getContext("2d");
    for (let v = 0; v < VUES; v++) {
      ecrire(g, `2026-11-28 Saturday 20:49:${String(v).padStart(2, "0")}`, v * W + 4, H / 2);
    }
    const k = document.createElement("canvas");
    k.width = 100;
    k.height = H;
    ecrire(k.getContext("2d"), "HDIPCAM", 4, H / 2);
    return { heure: c.toDataURL("image/png"), camera: k.toDataURL("image/png") };
  },
  { VUES, W, H },
);
await navigateur.close();
const ecrire = (nom, url) =>
  writeFileSync(join(sortie, nom), Buffer.from(url.split(",")[1], "base64"));
ecrire("surveillance-heure.png", heure);
ecrire("surveillance-camera.png", camera);
console.log(`${VUES} vues d'horodatage et le nom de la caméra écrits`);
