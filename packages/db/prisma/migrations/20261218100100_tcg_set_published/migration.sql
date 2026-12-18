-- Sets publiés : seuls ceux-ci servent aux membres (Potodex, boosters, achat de cartes). Ajout d'une
-- colonne facultative (null = brouillon, admins seulement). « IF NOT EXISTS » : déjà là sur une base
-- qui a reçu la migration du prototype.
-- AlterTable
ALTER TABLE "tcg"."sets" ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMP(3);

-- MODIFIE des données (une ligne au plus) : le set de base, code « S1 », est déjà sorti ; on le
-- marque publié. Rejouable : ne touche que S1, et seulement s'il n'est pas déjà publié.
UPDATE "tcg"."sets" SET "published_at" = CURRENT_TIMESTAMP
WHERE "code" = 'S1' AND "published_at" IS NULL;
