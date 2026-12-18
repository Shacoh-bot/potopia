-- SUPPRIME des données : remise à zéro des parties de TROIS DU JOUR (date de Paris au moment du
-- déploiement), pour que chacun puisse rejouer la journée le jour de la sortie des boosters.
-- Supprime seulement les lignes de "trois"."games" dont la date est celle du jour à Paris ; leurs
-- essais ("trois"."guesses") partent avec elles (clé étrangère ON DELETE CASCADE).
-- Ne touche à rien d'autre : ni les parties des autres jours, ni les mots du jour
-- ("trois"."daily_words", les mêmes 3 mots restent), ni le fil d'activité (core.activity_events),
-- ni aucun autre jeu, ni les boosters. Jouée une seule fois (au déploiement) : la date visée est
-- celle de ce jour-là.
DELETE FROM "trois"."games"
WHERE "date" = to_char(now() AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD');
