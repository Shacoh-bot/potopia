// Images pré-calculées de l'effet « Vieux film » (ui/visual-effects.tsx, `vieuxfilm` et
// `vieuxfilmsepia`), d'après une vraie projection de film muet : The Phantom of the Opera (1925),
// copie du domaine public d'archive.org (identifiant ThePhantomoftheOpera), images extraites et
// regardées le 28/11. Aucune image du film n'est reprise : seuls ses défauts sont redessinés.
// Ce qu'on y voit, et ce que dessine ce script :
// - poussières : 0 à 3 par image, taches de 0,5 à 1 % de la largeur, noires surtout, quelques
//   claires, chacune une seule image, à un endroit au hasard ; de loin en loin une plus grosse ;
// - poils et fibres : une courbe fine d'environ 5 à 10 % de la largeur, une ou deux images ;
// - rayures verticales fines sur toute la hauteur, claires ou sombres, coupées par endroits,
//   qui apparaissent, dérivent un peu et disparaissent après quelques images ;
// - grain fin partout (tuile à part, qui saute d'une position à l'autre à chaque image).
// Le papillotement et la vignette sont en CSS (tcg.css). Cadence d'époque : 18 i/s.
// Usage (depuis games/tcg) : node scripts/vieux-film-sprite.mjs
// Écrit apps/web/public/tcg/vieux-film.png (planche de 40 vues côte à côte, fond transparent) et
// apps/web/public/tcg/vieux-film-grain.webp (tuile de grain de 192 px).
/* global document */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = join(ici, "../../../apps/web/public/tcg");
const VUES = 40;
const [LARGEUR, HAUTEUR] = [180, 252];

const navigateur = await chromium.launch();
const page = await navigateur.newPage();
const { planche, grain } = await page.evaluate(
  ({ VUES, W, H }) => {
    let s = 1925;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const c = document.createElement("canvas");
    c.width = W * VUES;
    c.height = H;
    const g = c.getContext("2d");

    // Rayures : quelques pistes, chacune visible quelques images par tour (la boucle se referme).
    const pistes = Array.from({ length: 9 }, () => ({
      x: 10 + rnd() * (W - 20),
      debut: Math.floor(rnd() * VUES),
      vie: 5 + Math.floor(rnd() * 14),
      claire: rnd() < 0.35,
      epaisseur: 0.6 + rnd() * 0.8,
      derive: (rnd() - 0.5) * 0.5,
    }));
    // Poils : dessinés sur leur image et la suivante une fois sur deux.
    const poils = [];
    for (let k = 0; k < VUES; k++) {
      if (rnd() < 0.14) {
        const x = rnd() * W;
        const y = rnd() * H;
        const l = 9 + rnd() * 12;
        const a = rnd() * Math.PI * 2;
        const courbe = (rnd() - 0.5) * l;
        const deux = rnd() < 0.5;
        poils.push({ k, x, y, l, a, courbe });
        if (deux) poils.push({ k: (k + 1) % VUES, x, y, l, a, courbe });
      }
    }

    for (let k = 0; k < VUES; k++) {
      const ox = k * W;
      g.save();
      g.beginPath();
      g.rect(ox, 0, W, H);
      g.clip();

      for (const p of pistes) {
        const age = (k - p.debut + VUES) % VUES;
        if (age >= p.vie) continue;
        const fondu = Math.min(1, (age + 1) / 2, (p.vie - age) / 2);
        const a = (0.3 + rnd() * 0.45) * fondu;
        g.fillStyle = p.claire ? `rgba(240,234,218,${a})` : `rgba(18,14,10,${a})`;
        const x = ox + p.x + p.derive * age + (rnd() - 0.5) * 0.5;
        for (let y = -rnd() * 20; y < H;) {
          const long = 25 + rnd() * H;
          g.fillRect(x, y, p.epaisseur, long);
          y += long + (rnd() < 0.35 ? 3 + rnd() * 18 : 0);
        }
      }

      const n = rnd() < 0.15 ? 0 : 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const x = ox + rnd() * W;
        const y = rnd() * H;
        const grosse = rnd() < 0.07;
        const r = grosse ? 2.5 + rnd() * 2 : 0.8 + rnd() * 1.3;
        const claire = rnd() < 0.3;
        const teinte = claire ? "240,234,218" : "14,10,6";
        const opacite = 0.7 + rnd() * 0.25;
        for (let b = 0; b < 3; b++) {
          const bx = x + (rnd() - 0.5) * r;
          const by = y + (rnd() - 0.5) * r;
          const br = r * (0.5 + rnd() * 0.6);
          const d = g.createRadialGradient(bx, by, 0, bx, by, br);
          d.addColorStop(0, `rgba(${teinte},${opacite})`);
          d.addColorStop(0.7, `rgba(${teinte},${opacite * 0.8})`);
          d.addColorStop(1, `rgba(${teinte},0)`);
          g.fillStyle = d;
          g.beginPath();
          g.arc(bx, by, br, 0, Math.PI * 2);
          g.fill();
        }
      }

      for (const p of poils.filter((p) => p.k === k)) {
        const [dx, dy] = [Math.cos(p.a) * p.l, Math.sin(p.a) * p.l];
        g.strokeStyle = "rgba(14,10,6,0.8)";
        g.lineWidth = 0.6;
        g.beginPath();
        g.moveTo(ox + p.x, p.y);
        g.quadraticCurveTo(
          ox + p.x + dx / 2 - (dy / p.l) * p.courbe,
          p.y + dy / 2 + (dx / p.l) * p.courbe,
          ox + p.x + dx,
          p.y + dy,
        );
        g.stroke();
      }
      g.restore();
    }

    // Grain : points clairs et sombres, transparents, tuile qui se répète sans couture.
    const t = document.createElement("canvas");
    t.width = t.height = 192;
    const tg = t.getContext("2d");
    const img = tg.createImageData(192, 192);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rnd();
      const clair = v > 0.5;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = clair ? 235 : 20;
      img.data[i + 3] = Math.round(Math.abs(v - 0.5) * 2 * 70 * rnd());
    }
    tg.putImageData(img, 0, 0);
    return { planche: c.toDataURL("image/png"), grain: t.toDataURL("image/webp", 0.85) };
  },
  { VUES, W: LARGEUR, H: HAUTEUR },
);
await navigateur.close();

const ecrire = (nom, url) =>
  writeFileSync(join(sortie, nom), Buffer.from(url.split(",")[1], "base64"));
ecrire("vieux-film.png", planche);
ecrire("vieux-film-grain.webp", grain);
console.log(`${VUES} vues de ${LARGEUR} × ${HAUTEUR} et une tuile de grain écrites`);
