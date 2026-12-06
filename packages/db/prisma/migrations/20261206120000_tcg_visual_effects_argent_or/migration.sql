-- Ajoute au catalogue les effets visuels argent / or choisis le 06/12 (paillettes, billets, jetons). Ajout seul :
-- aucune ligne existante modifiée ni supprimée, l'effet n'est posé sur aucune carte.
INSERT INTO "tcg"."visual_effects" ("key", "name") VALUES
  ('paillettes', 'Paillettes d''or'),
  ('billets', 'Pluie de billets'),
  ('piecesv2', 'Jetons de casino');
