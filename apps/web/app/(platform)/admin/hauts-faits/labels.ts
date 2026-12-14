import type { AchievementTracking } from "@app/achievements";

/** États de suivi des hauts-faits, pour la page admin (serveur) et son tableau (client). */
export const TRACKING_LABELS: Record<AchievementTracking, string> = {
  server: "comptés par le serveur",
  client: "bientôt (navigateur)",
  paused: "en pause",
};
