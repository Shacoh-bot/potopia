"use client";

import {
  BoosterOpening,
  BoosterWarmUp,
  decodeCardImages,
  fetchCardImages,
  type OpenedCard,
  preloadBoosterOpening,
  preloadBoosterSounds,
  WARM_UP_GUARD_MS,
  type WarmUpLook,
  warmUpProgress,
} from "@app/tcg/ui";
import { buttonClasses } from "@app/ui";
import {
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  isBoosterWarm as isWarm,
  prewarmScript,
  rememberBoosterWarm as rememberWarm,
} from "@/components/boosterWarmMemory";
import { OrbWarmUp } from "@/components/SpinOrb";
import { holdReveals } from "@/lib/reveal-hold";
import type { PrepareResult, ValidateResult } from "../../boosters/actions";
import { type OpenResult, openBoosterAction } from "./actions";
import type { Pack } from "./pack";

type Opened = {
  n: number;
  cards: OpenedCard[] | null;
  setSize?: number;
  /** Paquet préparé (membres) : empreinte et sons, renvoyés à la validation. */
  token?: string;
  soundIds?: string[];
};

/** Ouverture validée au premier retournement (boosters des membres). */
export type DeferredOpen = {
  /** Paquet préparé quand le navigateur n'en a pas (aucun effet en base). */
  prepare: (setCode: string) => Promise<PrepareResult>;
  /** Validation au premier retournement (booster consommé, Potodex, hauts-faits…). */
  validate: (setCode: string, token: string, soundIds: string[]) => Promise<ValidateResult>;
};

/** Une promesse qui ne répond pas à temps est tenue pour perdue. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("délai dépassé")), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (reason: unknown) => {
        window.clearTimeout(timer);
        reject(reason);
      },
    );
  });
}

const noSubscribe = () => () => {};

/** Illustrations (petites cartes) d'un paquet. */
const imagesOf = (pack: Pack | null) => pack?.cards.map((c) => c.imageUrl) ?? [];
/** Une carte dans sa version : même carte et même version, même illustration. */
const versionKey = (c: OpenedCard) => `${c.id}:${c.card.layout ?? "normal"}`;

/** Un préchauffage qui plante ne casse pas la page : il est retiré et la suite continue. */
class WarmUpGuard extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Préchauffage, vu du bouton : « waiting » avant (rendu serveur compris), « running » pendant,
 * « ready » après le délai de garde ou un préchauffage planté, « warm » déjà chaud. Fini plus tôt
 * (cartes et rebond préchauffés) : `finished`.
 */
type Warm = "waiting" | "running" | "ready" | "warm";

/** Au-delà, le tirage est tenu pour perdu (le serveur répond en quelques secondes). */
export const OPEN_TIMEOUT_MS = 45_000;
export const OPEN_FAILED =
  "L'ouverture n'a pas abouti. Recharge la page : si le booster a été ouvert, ses cartes sont dans ton Potodex.";
/** Paquet préparé introuvable (réseau, serveur) : rien n'a été ouvert. */
export const PREPARE_FAILED =
  "Le paquet n'a pas pu être préparé (réseau ?). Rien n'a été ouvert : réessaie dans un instant.";
/** Validation au premier retournement en échec : rien n'est compté, l'ouverture se rejoue. */
export const VALIDATE_FAILED =
  "Ces cartes n'ont pas pu être enregistrées (réseau ?). Ferme puis rouvre le paquet : s'il n'a pas été compté, ce sera le même.";

/**
 * Bouton « Ouvrir un paquet » : l'écran d'ouverture s'affiche aussitôt, dans la page, pendant
 * que le serveur tire les cartes (elles ne servent qu'à la fin, au retournement). À l'arrivée,
 * le temps du préchauffage, le bouton montre « Préparation… » et une barre qui avance d'un cran
 * par étape ; il est désactivé jusqu'à la fin (au plus `WARM_UP_GUARD_MS`).
 *
 * Le prochain paquet est déjà tiré (`next`) : ses illustrations sont téléchargées dès l'arrivée et
 * décodées pendant la préparation (un cran de la barre). Au clic, le serveur ouvre ce paquet-là,
 * et les cartes reprennent les illustrations préchargées : aucune requête d'image après le clic.
 * Le paquet suivant arrive avec le tirage : téléchargé aussitôt (basse priorité), décodé une fois
 * toutes les cartes retournées ou l'écran fermé, pour ne rien gêner pendant les retournements.
 */
export function BoosterOpener({
  setCode,
  fonts,
  looks,
  next,
  openAction = openBoosterAction,
  remaining,
  onLeave,
  holdReveals: hold = false,
  deferred,
}: {
  setCode: string;
  /** Action d'ouverture : par défaut le paquet de test de l'admin ; les membres passent la leur. */
  openAction?: (setCode: string) => Promise<OpenResult>;
  /** Boosters à ouvrir (membres) ; absent : illimité (admin). À 0, plus d'ouverture. */
  remaining?: number;
  /** Ouverture refermée (membres : les sorties rares entrent dans l'activité récente). */
  onLeave?: () => void;
  /**
   * Membres : tant qu'un paquet est à l'écran (échec compris), toast des hauts-faits et solde
   * affiché attendent la sortie (`holdReveals`, pas de spoil du contenu, 21/12).
   */
  holdReveals?: boolean;
  /**
   * Membres : « Ouvrir » ne fait rien en base ; le paquet préparé (celui de la page, puis celui
   * renvoyé par chaque validation) s'affiche aussitôt, cartes cliquables sans attendre le serveur.
   * L'ouverture est validée au premier retournement (`validate`). Fermer avant : rien n'a eu lieu.
   */
  deferred?: DeferredOpen;
  fonts: string;
  /** Allures des cartes du set, dessinées d'avance par le préchauffage (`BoosterWarmUp`). */
  looks: WarmUpLook[];
  /** Prochain paquet, déjà tiré par le serveur (null : set vide). */
  next: Pack | null;
}) {
  const [opened, setOpened] = useState<Opened | null>(null);
  // Écran d'ouverture affiché : ce que le paquet débloque attend la sortie (fermeture, échec,
  // page quittée). Un paquet suivant ouvert sans fermer garde la même retenue.
  const showing = opened !== null;
  useEffect(() => {
    if (!hold || !showing) return;
    return holdReveals();
  }, [hold, showing]);
  const [error, setError] = useState<string | null>(null);
  const [warm, setWarm] = useState<Warm>("waiting");
  // Déjà chaud dans l'onglet : lu dès le 1er rendu client (retour par navigation interne) ; au
  // rendu serveur et à l'hydratation, `false`, et c'est le script en ligne qui s'en charge.
  const knownWarm = useSyncExternalStore(
    noSubscribe,
    () => isWarm(setCode),
    () => false,
  );
  // Script en ligne seulement dans le HTML du serveur (et son hydratation) : un rendu client ne
  // l'exécuterait pas.
  const fromServer = useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
  const [steps, setSteps] = useState({ done: 0, total: 1 });
  const [cardsDone, setCardsDone] = useState(false);
  const [orbDone, setOrbDone] = useState(false);
  const [imagesDone, setImagesDone] = useState(false);
  const column = useRef<HTMLDivElement>(null);
  // Prochain paquet connu : celui de la page, puis celui arrivé avec chaque tirage (la page
  // rafraîchie après une ouverture renvoie le même).
  const nextPack = useRef(next);

  // Code 3D, modèle, vidéo et sons téléchargés dès l'arrivée sur la page : l'ouverture est
  // immédiate. Puis, page affichée, le préchauffage : la première ouverture ne s'arrête plus.
  useEffect(() => {
    preloadBoosterOpening();
    void preloadBoosterSounds();
    // Illustrations du prochain paquet : téléchargées et décodées (un cran de la barre).
    let live = true;
    void decodeCardImages(imagesOf(nextPack.current)).then(() => {
      if (live) setImagesDone(true);
    });
    // Dès la page affichée (2 images), pour que la barre soit vue tout de suite.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() =>
        setWarm((w) => (w !== "waiting" ? w : isWarm(setCode) ? "warm" : "running")),
      );
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [setCode]);

  // Fin : cartes et rebond préchauffés (retenu pour la suite) ; sinon, passé le délai de garde, le
  // bouton redevient cliquable quand même.
  const finished = cardsDone && orbDone && imagesDone;
  useEffect(() => {
    if (warm === "running" && finished) rememberWarm(setCode);
  }, [warm, finished, setCode]);
  useEffect(() => {
    if (warm !== "running" || finished) return;
    const guard = window.setTimeout(() => setWarm("ready"), WARM_UP_GUARD_MS);
    return () => window.clearTimeout(guard);
  }, [warm, finished]);

  const progress = useCallback((done: number, total: number) => setSteps({ done, total }), []);
  const cardsWarmed = useCallback(() => setCardsDone(true), []);
  const cardsFailed = useCallback(() => setWarm("ready"), []);
  const orbWarmed = useCallback(() => setOrbDone(true), []);
  const preparing = !knownWarm && (warm === "waiting" || warm === "running") && !finished;
  // Temps mort (cartes toutes retournées, ou écran fermé) : le paquet suivant est décodé.
  const decodeNext = useCallback(() => void decodeCardImages(imagesOf(nextPack.current)), []);

  // Boosters restants selon la dernière réponse du serveur, tant que la page rafraîchie n'a pas
  // changé `remaining` (alors c'est lui qui compte).
  const [toOpenLocal, setToOpenLocal] = useState<{ from?: number; toOpen: number } | null>(null);
  const left = toOpenLocal && toOpenLocal.from === remaining ? toOpenLocal.toOpen : remaining;
  const empty = left !== undefined && left <= 0;
  // Validation en cours (paquet n) et dernier paquet validé (membres).
  const validation = useRef<{ n: number; promise: Promise<void> } | null>(null);
  const validated = useRef(0);

  /** Images déjà préchargées reprises (même carte, même version) : aucune requête de plus. */
  function withPreloaded(cards: OpenedCard[], from: Pack | null) {
    const preloaded = new Map(from?.cards.map((c) => [versionKey(c), c.imageUrl]));
    return cards.map((c) => ({ ...c, imageUrl: preloaded.get(versionKey(c)) ?? c.imageUrl }));
  }

  async function openPrepared(n: number, flow: DeferredOpen) {
    const fail = (message: string) => {
      setError(message);
      setOpened((o) => (o?.n === n ? null : o));
    };
    // « Ouvrir un autre paquet » pendant la validation du précédent : son suivant arrive avec elle.
    const pending = validation.current?.promise;
    if (pending) await withTimeout(pending, OPEN_TIMEOUT_MS).catch(() => undefined);
    let pack = nextPack.current;
    if (!pack?.token) {
      const result = await withTimeout(flow.prepare(setCode), OPEN_TIMEOUT_MS).catch(
        (reason: unknown) => {
          console.error("[boosters] préparation en échec", reason);
          return null;
        },
      );
      if (!result) return fail(PREPARE_FAILED);
      if (!result.ok) return fail(result.error);
      setToOpenLocal({ from: remaining, toOpen: result.toOpen });
      pack = { ...result.pack, cards: withPreloaded(result.pack.cards, pack) };
      nextPack.current = pack;
    }
    const ready = pack;
    setOpened((o) =>
      o?.n === n
        ? {
            n,
            cards: ready.cards,
            setSize: ready.setSize,
            token: ready.token,
            soundIds: ready.soundIds,
          }
        : o,
    );
  }

  /** Premier retournement d'un paquet de membre : l'ouverture est enregistrée (une fois). */
  function validate(o: Opened, flow: DeferredOpen) {
    const { n, token, soundIds = [] } = o;
    if (!token || validated.current === n || validation.current?.n === n) return;
    const lost = (message: string) => {
      setError(message);
      // le paquet sera relu au serveur à la prochaine ouverture (le même s'il n'a pas été compté)
      nextPack.current = null;
    };
    const promise = flow
      .validate(setCode, token, soundIds)
      .then(
        (result) => {
          if (!result.ok) return lost(result.error);
          validated.current = n;
          nextPack.current = result.next;
          setToOpenLocal({ from: remaining, toOpen: result.toOpen });
          // Paquet suivant : téléchargé tout de suite, en basse priorité (décodé plus tard).
          fetchCardImages(imagesOf(result.next), "low");
        },
        (reason: unknown) => {
          console.error("[boosters] validation en échec", reason);
          lost(VALIDATE_FAILED);
        },
      )
      .finally(() => {
        if (validation.current?.n === n) validation.current = null;
      });
    validation.current = { n, promise };
  }

  function open() {
    if (empty) return;
    setError(null);
    const n = (opened?.n ?? 0) + 1;
    setOpened({ n, cards: null });
    if (deferred) {
      void openPrepared(n, deferred);
      return;
    }
    // Un tirage qui n'arrive jamais (action en échec : délai dépassé, panne réseau) laissait les
    // cartes de dos pour toujours, sans un mot : le clic ne les retournait pas (bug du 20/12,
    // paquets de membre). L'écran se ferme alors et dit quoi faire.
    const failed = () => {
      setError(OPEN_FAILED);
      setOpened((o) => (o?.n === n ? null : o));
    };
    const timer = window.setTimeout(failed, OPEN_TIMEOUT_MS);
    void openAction(setCode).then(
      (result) => {
        window.clearTimeout(timer);
        if (!result.ok) {
          setError(result.error);
          setOpened(null);
          return;
        }
        // Les cartes reprennent les illustrations préchargées (même carte, même version) : un lien
        // signé régénéré entre-temps serait une nouvelle requête.
        const preloaded = new Map(nextPack.current?.cards.map((c) => [versionKey(c), c.imageUrl]));
        const cards = result.cards.map((c) => ({
          ...c,
          imageUrl: preloaded.get(versionKey(c)) ?? c.imageUrl,
        }));
        // Paquet suivant : téléchargé tout de suite, en basse priorité (décodé plus tard).
        nextPack.current = result.next;
        fetchCardImages(imagesOf(result.next), "low");
        // Ignore un tirage arrivé après qu'on a fermé ou rouvert un autre paquet.
        setOpened((o) => (o?.n === n ? { n, cards, setSize: result.setSize } : o));
      },
      (reason: unknown) => {
        window.clearTimeout(timer);
        console.error("[boosters] ouverture en échec", reason);
        failed();
      },
    );
  }

  return (
    // `data-prewarmed` (posé par le script en ligne) n'est pas rendu par React : pas d'alerte.
    <div ref={column} className="booster-opener flex flex-col gap-3" suppressHydrationWarning>
      {fromServer && (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: script fixe, code du set échappé (prewarmScript)
        <script dangerouslySetInnerHTML={{ __html: prewarmScript(setCode) }} />
      )}
      {warm === "running" && !cardsDone && (
        <WarmUpGuard onError={cardsFailed}>
          <BoosterWarmUp
            looks={looks}
            within={column}
            onDone={cardsWarmed}
            onProgress={progress}
            className={fonts}
          />
        </WarmUpGuard>
      )}
      {/* le rebond de la boule de l'en-tête aussi, sinon sa 1re compilation peut tomber pendant le
          paquet ; il se retire seul, même après le délai de garde */}
      {(warm === "running" || warm === "ready") && (
        <WarmUpGuard onError={orbWarmed}>
          <OrbWarmUp onDone={orbWarmed} />
        </WarmUpGuard>
      )}
      {opened && error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      {opened ? (
        <BoosterOpening
          // Un nouveau paquet repart de zéro (paquet 3D, vidéo, cartes de dos).
          key={opened.n}
          cards={opened.cards}
          setSize={opened.setSize}
          className={fonts}
          onClose={() => {
            setOpened(null);
            onLeave?.();
            decodeNext();
          }}
          // plus de booster à ouvrir : pas de bouton « encore »
          onAgain={empty ? undefined : open}
          onDone={decodeNext}
          onFirstReveal={deferred ? () => validate(opened, deferred) : undefined}
        />
      ) : (
        <button
          type="button"
          className={`${buttonClasses()} relative self-start overflow-hidden`}
          onClick={open}
          disabled={preparing || empty}
          aria-busy={preparing || undefined}
          data-preparing={preparing ? "" : undefined}
        >
          {/* les deux textes dans la même case : le bouton garde sa largeur */}
          <span className="grid">
            <span data-label="ready" className={`[grid-area:1/1] ${preparing ? "invisible" : ""}`}>
              Ouvrir un paquet
            </span>
            <span
              data-label="busy"
              className={`[grid-area:1/1] ${preparing ? "" : "invisible"}`}
              aria-hidden={!preparing}
            >
              Préparation…
            </span>
          </span>
          {preparing && (
            <span aria-hidden data-bar="" className="absolute inset-x-0 bottom-0 h-1 bg-current/25">
              <span
                className="block h-full bg-current"
                style={{ width: `${warmUpProgress(steps, [orbDone, imagesDone]) * 100}%` }}
              />
            </span>
          )}
        </button>
      )}
      {!opened && error && <p className="text-danger text-sm">{error}</p>}
    </div>
  );
}
