"use client";

import { Card } from "@app/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FinishResult, TraineauState } from "../src/runs";
import { draw, type Scene } from "./draw";
import { Course, newRun, step, type RunState } from "./engine";
import { MusicUpload, useLoopMusic } from "./Music";
import { loadSprites } from "./sprites";

/*
 * HO! HO! HOP! (event de Noël) : runner à un bouton. Espace, flèche du haut, clic ou tap pour
 * sauter ; le traîneau avance seul, de plus en plus vite ; on perd au premier obstacle touché.
 * Le serveur démarre la partie (graine des obstacles, heure de départ) puis contrôle la distance.
 */

type Phase = "ready" | "starting" | "playing" | "over";
type Outcome = { result?: FinishResult; error?: string };

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Erreur");
  return data;
}

const MAX_DT = 1 / 30;

export function TraineauGame({
  initial,
  musicUrl = null,
  canUploadMusic = false,
}: {
  initial: TraineauState;
  /** Musique en boucle (URL présignée), null : jeu muet. */
  musicUrl?: string | null;
  /** Admin : formulaire d'envoi de la musique. */
  canUploadMusic?: boolean;
}) {
  const music = useLoopMusic(musicUrl);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState(initial);
  const [phase, setPhase] = useState<Phase>("ready");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scene = useRef<Scene>({
    run: newRun(),
    course: new Course(1),
    phase: "ready",
    time: 0,
    sprites: {},
  });
  const jumpQueued = useRef(false);
  const runId = useRef<string | null>(null);
  const phaseRef = useRef<Phase>("ready");

  const setBoth = useCallback((p: Phase) => {
    phaseRef.current = p;
    scene.current.phase = p;
    setPhase(p);
  }, []);

  const finish = useCallback(
    async (run: RunState) => {
      const id = runId.current;
      runId.current = null;
      setBoth("over");
      if (!id) return;
      const distance = Math.floor(run.d);
      try {
        const data = await post<{ result: FinishResult; state: TraineauState }>(
          "/api/traineau/finish",
          { runId: id, distance },
        );
        setOutcome({ result: data.result });
        setState(data.state);
        // le bloc des boosters (colonne de gauche) relit l'inventaire sans recharger la page
        window.dispatchEvent(new Event("potopia:partie-jouee"));
      } catch (e) {
        setOutcome({ error: e instanceof Error ? e.message : "Erreur" });
      }
    },
    [setBoth],
  );

  const start = useCallback(async () => {
    if (phaseRef.current === "starting" || phaseRef.current === "playing") return;
    setBoth("starting");
    setOutcome(null);
    setError(null);
    try {
      const { runId: id, seed } = await post<{ runId: string; seed: number }>(
        "/api/traineau/start",
        {},
      );
      runId.current = id;
      scene.current.run = newRun();
      scene.current.course = new Course(seed);
      jumpQueued.current = false;
      setBoth("playing");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
      setBoth("ready");
    }
  }, [setBoth]);

  const press = useCallback(() => {
    if (phaseRef.current === "playing") jumpQueued.current = true;
    else void start();
  }, [start]);

  // images de l'illustrateur : chacune remplace ses formes simples dès qu'elle est chargée ;
  // versions 2× seulement pour un canvas très large en pixels réels (largeur × devicePixelRatio)
  useEffect(() => {
    const width = (canvasRef.current?.clientWidth ?? 0) * (globalThis.devicePixelRatio || 1);
    scene.current.sprites = loadSprites(width);
  }, []);

  // boucle d'animation : 60 i/s, pas de temps plafonné (onglet en arrière-plan)
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, MAX_DT);
      last = now;
      const s = scene.current;
      s.time += dt;
      if (s.phase === "playing") {
        s.run = step(s.run, s.course, dt, jumpQueued.current);
        jumpQueued.current = false;
        if (s.run.over) void finish(s.run);
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) draw(ctx, canvas, s);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [finish]);

  // espace / flèche du haut, sauf dans un champ de saisie
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.code !== "ArrowUp") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      if (!e.repeat) press();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const r = outcome?.result;
  return (
    <div className="flex flex-col gap-4">
      <Card
        title="HO! HO! HOP!"
        action={
          musicUrl ? (
            <button
              type="button"
              onClick={music.toggle}
              aria-pressed={!music.on}
              className="text-muted hover:text-text text-sm"
            >
              {music.on ? "🔊 Couper la musique" : "🔇 Remettre la musique"}
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3">
          <canvas
            ref={canvasRef}
            className="traineau-canvas"
            aria-label="HO! HO! HOP! : appuie pour sauter"
            onPointerDown={(e) => {
              e.preventDefault();
              press();
            }}
          />
          <p className="text-muted text-sm">
            Espace, clic ou tap pour sauter. Évite les sapins, bonshommes de neige, cadeaux,
            boosters, trophées et autres surprises du site : le traîneau va de plus en plus vite.
          </p>
          {error && <p className="text-sm text-red-400">{error}</p>}
          {phase === "over" && outcome && (
            <div className="traineau-result rounded-lg p-3 text-sm" role="status">
              {outcome.error ? (
                <p>{outcome.error}</p>
              ) : r ? (
                <>
                  <p className="font-semibold">
                    {r.distance} m{r.record ? " : nouveau record !" : ""}
                  </p>
                  {r.boostersWon > 0 && (
                    <p>
                      🎁 {r.boostersWon === 1 ? "1 booster gagné" : "2 boosters gagnés"} : il
                      t&apos;attend dans tes boosters à ouvrir.
                    </p>
                  )}
                </>
              ) : (
                <p>…</p>
              )}
              <p className="text-muted mt-1">Appuie pour rejouer.</p>
            </div>
          )}
        </div>
      </Card>
      <Card title="Event de Noël">
        {state.eventActive ? (
          <p className="text-sm">
            Jusqu&apos;au 02/01 inclus : 1 booster pour ta première partie finie, 1 de plus en
            atteignant {state.rewardDistance} m. Boosters reçus : {state.boosters}/
            {state.maxBoosters}.
          </p>
        ) : (
          <p className="text-sm">
            L&apos;event est terminé : le jeu reste ouvert pour le score, sans booster. Boosters
            reçus : {state.boosters}/{state.maxBoosters}.
          </p>
        )}
        {state.best !== null && (
          <p className="text-muted mt-1 text-sm">Ton record : {state.best} m</p>
        )}
      </Card>
      <Card title="Meilleurs scores">
        {state.leaderboard.length === 0 ? (
          <p className="text-muted text-sm">Personne n&apos;a encore fini de partie.</p>
        ) : (
          <ol className="flex flex-col gap-1 text-sm">
            {state.leaderboard.map((row, i) => (
              <li
                key={row.userId}
                className={`flex justify-between gap-2 ${row.me ? "text-accent font-semibold" : ""}`}
              >
                <span>
                  {i + 1}. {row.name}
                </span>
                <span>{row.distance} m</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      {canUploadMusic && <MusicUpload present={musicUrl !== null} />}
    </div>
  );
}
