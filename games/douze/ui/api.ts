// Réponses JSON des routes /api/douze, typées par l'appelant.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Erreur"), { status: res.status });
  // coup joué : le bloc « Boosters du jour » (colonne de gauche du site) relit tout de suite le
  // bonus du jour, sans attendre un rechargement de la page
  if (init?.body && typeof window !== "undefined") {
    window.dispatchEvent(new Event("potopia:partie-jouee"));
  }
  return data as T;
}
