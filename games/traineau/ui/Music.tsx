"use client";

import { Card, onVolumeChange } from "@app/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { musicVolume } from "./music-volume";

/*
 * Musique de HO! HO! HOP! : jouée en boucle dès l'ouverture de la page, ou au premier geste
 * (clic, tap, touche) si le navigateur bloque la lecture automatique. Bouton pour la couper ; le
 * choix est gardé dans le navigateur (localStorage). Le volume suit celui du site (bouton du
 * header), en direct ; son du site coupé ou à 0 = musique muette. Sans musique (`url` null) : rien.
 */

const STORAGE_KEY = "traineau:musique";

function savedOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

function save(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // stockage du navigateur indisponible : le choix vaut pour cette page seulement
  }
}

/** Musique en boucle : `on` (pas coupée) et `toggle` pour le bouton. */
export function useLoopMusic(url: string | null): { on: boolean; toggle: () => void } {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(true);

  useEffect(() => {
    setOn(savedOn());
    if (!url) return;
    const a = new Audio(url);
    a.loop = true;
    a.preload = "auto";
    a.volume = musicVolume();
    const stopVolume = onVolumeChange(() => {
      a.volume = musicVolume();
    });
    audio.current = a;
    const tryPlay = () => {
      if (savedOn() && a.paused) a.play().catch(() => {});
    };
    tryPlay();
    window.addEventListener("pointerdown", tryPlay);
    window.addEventListener("keydown", tryPlay);
    return () => {
      stopVolume();
      window.removeEventListener("pointerdown", tryPlay);
      window.removeEventListener("keydown", tryPlay);
      a.pause();
      a.removeAttribute("src");
      audio.current = null;
    };
  }, [url]);

  const toggle = useCallback(() => {
    const next = !savedOn();
    save(next);
    setOn(next);
    const a = audio.current;
    if (!a) return;
    if (next) a.play().catch(() => {});
    else a.pause();
  }, []);

  return { on, toggle };
}

/** Envoi de la musique (admins) : MP3, 10 Mo au plus, à la clé fixe du stockage. */
export function MusicUpload({ present }: { present: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function send(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const isMp3 = file.type === "audio/mpeg" || /\.mp3$/i.test(file.name);
      const contentType = isMp3 ? "audio/mpeg" : file.type || "inconnu";
      const res = await fetch("/api/admin/traineau/music", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contentType, size: file.size }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Envoi refusé.");
      const put = await fetch(data.url, {
        method: "PUT",
        headers: { "content-type": contentType },
        body: file,
      });
      if (!put.ok) throw new Error("Le stockage a refusé le fichier.");
      setMessage("Musique envoyée : recharge la page pour l'entendre.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Musique du jeu (admin)">
      <p className="text-sm">
        {present
          ? "Musique en place. Un nouvel envoi la remplace (jusqu'à ~10 min pour tout le monde)."
          : "Pas encore de musique : le jeu est muet."}{" "}
        MP3, 10 Mo au plus.
      </p>
      <input
        type="file"
        accept="audio/mpeg,.mp3"
        disabled={busy}
        className="mt-2 text-sm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void send(file);
          e.target.value = "";
        }}
      />
      {message && <p className="mt-1 text-sm">{message}</p>}
    </Card>
  );
}
