-- Ajoute au catalogue l'effet visuel « Vieux film » en deux dosages : image vieillie gardée en
-- couleur (`vieuxfilm`) et vrai noir et blanc sépia (`vieuxfilmsepia`). Ajout seul.
INSERT INTO "tcg"."visual_effects" ("key", "name") VALUES
  ('vieuxfilm', 'Vieux film'),
  ('vieuxfilmsepia', 'Vieux film sépia');
