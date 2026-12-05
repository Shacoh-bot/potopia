"use client";

import { Copy, Trash2 } from "lucide-react";
import { type PointerEvent, type RefObject, useEffect, useState } from "react";
import { EFFECT_SOURCE_LIMITS, type EffectSource, PLACED_EFFECTS } from "../src/card-rules";

/**
 * Placement des sources d'un effet placé (`PLACED_EFFECTS` : vapeur, nuage de pet, rayon de
 * poussière, gerbe d'étincelles…) dans la fiche admin, onglet « Points lumineux » : le calque posé sur l'aperçu de la carte (cliquer pour ajouter
 * une source, glisser son rond pour la déplacer, sa pastille pour l'orienter) et les réglages
 * de chaque source (taille, direction, longueur, largeur, intensité, copie, retrait). L'aperçu montre l'effet en direct.
 */

/** Longueur du trait de direction, en % de la largeur du calque. */
const ARM = 14;
const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Une source neuve au point donné (direction : celle de la première source par défaut). */
export function newSource(effectKey: string, x = 50, y = 50): EffectSource {
  const def = PLACED_EFFECTS[effectKey];
  const angle = def?.direction ? (def.defaults[0]?.angle ?? 0) : undefined;
  return angle === undefined ? { x, y } : { x, y, angle };
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * Calque de placement posé sur le calque de l'effet dans l'aperçu (`area` : le conteneur de
 * l'aperçu, en position relative). Mesuré sur le calque réel de l'effet.
 */
export function EffectSourcesOverlay({
  area,
  effectKey,
  sources,
  onChange,
}: {
  area: RefObject<HTMLElement | null>;
  effectKey: string;
  sources: readonly EffectSource[];
  onChange: (next: EffectSource[]) => void;
}) {
  const [box, setBox] = useState<Box | null>(null);
  const [drag, setDrag] = useState<{ i: number; part: "origine" | "direction" } | null>(null);
  const direction = PLACED_EFFECTS[effectKey]?.direction ?? false;

  useEffect(() => {
    const root = area.current;
    if (!root) return;
    const measure = () => {
      const layer = root.querySelector<HTMLElement>(
        `.tcg-vfx[data-effect="${effectKey}"]:not([data-boost])`,
      );
      if (!layer) return setBox(null);
      const r = layer.getBoundingClientRect();
      const o = root.getBoundingClientRect();
      const next = { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height };
      setBox((b) =>
        b &&
        Math.abs(b.left - next.left) < 0.5 &&
        Math.abs(b.top - next.top) < 0.5 &&
        Math.abs(b.width - next.width) < 0.5 &&
        Math.abs(b.height - next.height) < 0.5
          ? b
          : next,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    // la carte de l'aperçu peut bouger (retournement, changement de version) : remesure
    const timer = window.setInterval(measure, 400);
    return () => {
      ro.disconnect();
      window.clearInterval(timer);
    };
  }, [area, effectKey]);

  if (!box) return null;

  function at(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - r.left) / r.width) * 100, 0, 100),
      y: clamp(((e.clientY - r.top) / r.height) * 100, 0, 100),
    };
  }

  function update(i: number, patch: Partial<EffectSource>) {
    onChange(sources.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  }

  const ratio = box.width / box.height;
  return (
    <div
      data-effect-sources={effectKey}
      aria-label="Placement des sources de l'effet : cliquer pour en ajouter une"
      className="absolute z-20 cursor-crosshair touch-none outline-2 outline-offset-0 outline-white/70 outline-dashed"
      style={box}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget || sources.length >= EFFECT_SOURCE_LIMITS.count) return;
        const p = at(e);
        onChange([...sources, newSource(effectKey, round1(p.x), round1(p.y))]);
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const p = at(e);
        const s = sources[drag.i];
        if (!s) return;
        if (drag.part === "origine") update(drag.i, { x: round1(p.x), y: round1(p.y) });
        else
          update(drag.i, {
            angle: Math.round((Math.atan2((p.y - s.y) / ratio, p.x - s.x) * 180) / Math.PI),
          });
      }}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
    >
      {direction && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {sources.map((s, i) => {
            const a = ((s.angle ?? 0) * Math.PI) / 180;
            return (
              <line
                key={i}
                x1={`${s.x}%`}
                y1={`${s.y}%`}
                x2={`${s.x + ARM * Math.cos(a)}%`}
                y2={`${s.y + ARM * ratio * Math.sin(a)}%`}
                stroke="white"
                strokeWidth={2}
              />
            );
          })}
        </svg>
      )}
      {sources.map((s, i) => {
        const a = ((s.angle ?? 0) * Math.PI) / 180;
        const grab = (part: "origine" | "direction") => (e: PointerEvent<HTMLDivElement>) => {
          e.stopPropagation();
          e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
          setDrag({ i, part });
        };
        return (
          <div key={i}>
            <div
              data-source-origin={i}
              title={`Source ${i + 1} : glisser pour la déplacer`}
              onPointerDown={grab("origine")}
              className="bg-accent absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-move items-center justify-center rounded-full border-2 border-white text-[10px] font-bold text-white shadow"
              style={{ left: `${s.x}%`, top: `${s.y}%` }}
            >
              {i + 1}
            </div>
            {direction && (
              <div
                data-source-direction={i}
                title={`Source ${i + 1} : glisser pour l'orienter`}
                onPointerDown={grab("direction")}
                className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-black/60"
                style={{
                  left: `${s.x + ARM * Math.cos(a)}%`,
                  top: `${s.y + ARM * ratio * Math.sin(a)}%`,
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Réglages des sources d'un effet placé, sous ses curseurs force et vitesse. */
export function EffectSourcesControls({
  effectKey,
  name,
  sources,
  custom,
  placing,
  onPlacing,
  onChange,
}: {
  effectKey: string;
  name: string;
  /** Sources montrées (réglées, sinon celles par défaut). */
  sources: readonly EffectSource[];
  /** Réglées sur cette version (sinon : rendu par défaut). */
  custom: boolean;
  placing: boolean;
  onPlacing: (on: boolean) => void;
  /** null : retour aux sources par défaut. */
  onChange: (next: EffectSource[] | null) => void;
}) {
  const def = PLACED_EFFECTS[effectKey];
  const direction = def?.direction ?? false;
  const lim = EFFECT_SOURCE_LIMITS;
  const update = (i: number, patch: Partial<EffectSource>) =>
    onChange(sources.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  /** Curseur en % d'un réglage multiplicateur de la source ; revenu à 1, le champ est retiré. */
  const slider = (
    i: number,
    field: "size" | "length" | "width" | "intensity",
    label: string,
    max: number = lim[field].max,
  ) => {
    const value = sources[i]?.[field] ?? 1;
    return (
      <label className="flex items-center gap-1">
        {label}
        <input
          type="range"
          min={lim[field].min}
          max={max}
          step={0.05}
          value={value}
          aria-label={`${label} de la source ${i + 1} : ${name}`}
          className="w-20"
          onChange={(e) => {
            const v = Number(e.target.value);
            const { [field]: _old, ...rest } = sources[i] ?? { x: 50, y: 50 };
            onChange(
              sources.map((s, k) => (k === i ? (v === 1 ? rest : { ...rest, [field]: v }) : s)),
            );
          }}
        />
        <span className="w-9 text-right tabular-nums">{Math.round(value * 100)} %</span>
      </label>
    );
  };
  return (
    <div data-effect-sources-controls={effectKey} className="flex flex-col gap-1 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">
          {sources.length} source{sources.length > 1 ? "s" : ""}
          {custom ? "" : " (par défaut)"}
        </span>
        <button
          type="button"
          aria-pressed={placing}
          className="border-border text-text rounded border px-1.5 py-0.5"
          onClick={() => onPlacing(!placing)}
        >
          {placing ? "Fini" : "Placer sur l'aperçu"}
        </button>
        {sources.length < lim.count && (
          <button
            type="button"
            className="text-accent underline"
            onClick={() => onChange([...sources, newSource(effectKey)])}
          >
            Ajouter
          </button>
        )}
        {custom && (
          <button type="button" className="text-accent underline" onClick={() => onChange(null)}>
            Sources par défaut
          </button>
        )}
      </div>
      {placing && (
        <p className="text-muted">
          Sur l&apos;aperçu : cliquer pour ajouter une source, glisser son rond pour la déplacer
          {direction ? ", sa pastille pour l'orienter" : ""}.
        </p>
      )}
      {sources.map((s, i) => (
        <div key={i} data-source-row={i} className="text-muted flex flex-wrap items-center gap-2">
          <span className="w-4 shrink-0 font-bold">{i + 1}</span>
          {slider(i, "size", "Taille")}
          {def?.direction && (
            <label className="flex items-center gap-1">
              Direction
              <input
                type="range"
                min={lim.angle.min}
                max={lim.angle.max}
                step={1}
                value={s.angle ?? 0}
                aria-label={`Direction de la source ${i + 1} : ${name}`}
                className="w-20"
                onChange={(e) => update(i, { angle: Number(e.target.value) })}
              />
              <span className="w-9 text-right tabular-nums">{s.angle ?? 0}°</span>
            </label>
          )}
          {def?.length && slider(i, "length", "Longueur")}
          {def?.width && slider(i, "width", effectKey === "etincelles" ? "Éventail" : "Largeur")}
          {slider(i, "intensity", "Intensité", def?.intensityMax ?? 1)}
          {sources.length < lim.count && (
            <button
              type="button"
              aria-label={`Dupliquer la source ${i + 1}`}
              title="Dupliquer (copie décalée)"
              onClick={() =>
                onChange([
                  ...sources,
                  { ...s, x: clamp(round1(s.x + 6), 0, 100), y: clamp(round1(s.y + 6), 0, 100) },
                ])
              }
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          {sources.length > 1 && (
            <button
              type="button"
              aria-label={`Retirer la source ${i + 1}`}
              onClick={() => onChange(sources.filter((_, k) => k !== i))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
