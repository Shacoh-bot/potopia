-- Réglages des effets de la full art, à part de ceux de la normale (demande du 05/12). Ajout seul :
-- la nouvelle colonne reçoit une copie des réglages actuels (communs aux deux versions jusqu'ici),
-- chaque carte garde exactement son rendu ; `effect_tuning` n'est pas touchée.
ALTER TABLE "tcg"."cards" ADD COLUMN "effect_tuning_full" JSONB;
UPDATE "tcg"."cards" SET "effect_tuning_full" = "effect_tuning" WHERE "effect_tuning" IS NOT NULL;
