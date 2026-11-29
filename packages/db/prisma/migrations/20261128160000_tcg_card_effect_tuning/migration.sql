-- Réglages des effets visuels par carte (curseurs force et vitesse de la fiche admin). Ajout seul :
-- null partout, chaque carte garde exactement son rendu.
ALTER TABLE "tcg"."cards" ADD COLUMN "effect_tuning" JSONB;
