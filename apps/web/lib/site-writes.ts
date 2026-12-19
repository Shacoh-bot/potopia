/*
 * Écritures du site observées côté client (navigateur seulement).
 *
 * Toute action qui peut changer l'état du membre (coup joué dans DOUZE, TROIS ou Pose JoJo, fin
 * de partie du jour, ouverture ou achat de booster, craft, désenchantement, don admin…) part
 * vers notre origine par `fetch` en POST/PUT/PATCH/DELETE : routes /api et server actions. Un
 * seul enveloppement de `window.fetch` prévient les abonnés quand une telle requête se termine.
 * Les abonnés relisent alors ce qu'ils affichent (hauts-faits pas encore vus, solde) : aucune
 * route n'a donc à « diffuser » quoi que ce soit, et une nouvelle action est couverte d'office.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let watched: typeof window.fetch | undefined;
let original: typeof window.fetch | undefined;

/**
 * Vrai pour une requête du site qui peut changer l'état du membre : toute écriture (POST, PUT,
 * PATCH, DELETE) vers notre origine, server actions comprises. Les lectures (GET) ne comptent
 * pas : les relectures des abonnés ne relancent donc jamais de relecture.
 */
export function isSiteWrite(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  origin: string,
) {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method === "GET" || method === "HEAD") return false;
  const raw = input instanceof Request ? input.url : String(input);
  try {
    return new URL(raw, origin).origin === origin;
  } catch {
    return false;
  }
}

/** Prévient tous les abonnés, comme si une écriture du site venait de se terminer. */
export function notifySiteWrite() {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error) {
      console.error("[écritures du site] abonné en échec", error);
    }
  }
}

/**
 * Abonne `listener` à la fin de chaque écriture du site (réussie ou refusée par le serveur ; une
 * panne réseau ne prévient pas). Renvoie la fonction de désabonnement ; le dernier désabonné
 * rend `window.fetch` d'origine, sauf si quelqu'un l'a enveloppé après nous.
 */
export function onSiteWrite(listener: Listener): () => void {
  listeners.add(listener);
  if (!watched) {
    const base = window.fetch;
    const self: typeof window.fetch = (input, init) => {
      const promise = base(input, init);
      // `watched !== self` : enveloppe abandonnée mais restée sous une autre, elle ne prévient plus
      if (watched === self && isSiteWrite(input, init, window.location.origin)) {
        promise.then(notifySiteWrite, () => undefined);
      }
      return promise;
    };
    original = base;
    watched = self;
    window.fetch = self;
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || !watched) return;
    if (window.fetch === watched && original) window.fetch = original;
    watched = undefined;
    original = undefined;
  };
}
