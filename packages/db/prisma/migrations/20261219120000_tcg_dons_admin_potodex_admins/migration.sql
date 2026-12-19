-- 1) Dons de boosters par un admin (page /admin/dons) : nouveau type de booster ADMIN, hors limite
--    d'achat, et journal des dons. Ajout seul.
-- 2) ⚠ SUPPRESSION DE DONNÉES : Potodex des admins vidés des cartes d'essai (règle de
--    l'utilisateur, 19/12). Cartes d'essai = toutes celles qui ne viennent pas d'un vrai booster
--    ouvert après la sortie (fusion #191, 18/12/2026 23:51 Paris = 22:51 UTC) : ouvertures avant la
--    sortie, paquets de test (is_test), ouvertures de la page admin « Boosters (test) » (sans
--    booster de l'inventaire). Comptes admins seulement (core.users.role = 'admin', miroir de
--    ADMIN_DISCORD_IDS). Idempotente : une 2e exécution ne change plus rien.
--    Gardé par admin et par carte : exemplaires tirés dans ses vrais boosters après la sortie
--    + cartes manquantes achetées après la sortie, répartis d'abord sur les versions apparues
--    après la sortie, puis sur la normale. Requête de lecture : requetes/2026-12-19-potodex-admins-lecture.sql.

-- AlterEnum
ALTER TYPE "tcg"."TcgBoosterCreditKind" ADD VALUE 'ADMIN';

-- CreateTable
CREATE TABLE "tcg"."booster_gifts" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booster_gifts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booster_gifts_created_at_idx" ON "tcg"."booster_gifts"("created_at");

-- Exemplaires à garder, par admin et par carte.
CREATE TEMP TABLE "_garde" AS
SELECT "user_id", "card_id", SUM("n")::int AS "n"
FROM (
  SELECT o."user_id", u."card_id", 1 AS "n"
  FROM "tcg"."booster_openings" o
  JOIN "tcg"."booster_credits" c ON c."opening_id" = o."id"
  CROSS JOIN LATERAL unnest(o."card_ids") AS u("card_id")
  WHERE NOT o."is_test" AND o."created_at" >= TIMESTAMP '2026-12-18 22:51:00'
    AND o."user_id" IN (SELECT "id" FROM "core"."users" WHERE "role" = 'admin')
  UNION ALL
  SELECT t."user_id", substring(t."ref" FROM 7), 1
  FROM "economy"."transactions" t
  WHERE t."reason" = 'Achat d''une carte manquante' AND t."ref" LIKE 'carte:%'
    AND t."created_at" >= TIMESTAMP '2026-12-18 22:51:00'
    AND t."user_id" IN (SELECT "id" FROM "core"."users" WHERE "role" = 'admin')
) g
GROUP BY "user_id", "card_id";

-- Nouveau nombre d'exemplaires de chaque ligne possédée par un admin.
CREATE TEMP TABLE "_compte" AS
SELECT oc."user_id", oc."card_id", oc."version", oc."count",
  LEAST(oc."count", GREATEST(COALESCE(g."n", 0) - COALESCE(SUM(oc."count") OVER (
    PARTITION BY oc."user_id", oc."card_id"
    ORDER BY (oc."first_at" >= TIMESTAMP '2026-12-18 22:51:00') DESC, (oc."version" = 'normal') DESC
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0), 0)) AS "garde"
FROM "tcg"."owned_cards" oc
LEFT JOIN "_garde" g ON g."user_id" = oc."user_id" AND g."card_id" = oc."card_id"
WHERE oc."user_id" IN (SELECT "id" FROM "core"."users" WHERE "role" = 'admin');

DELETE FROM "tcg"."owned_cards" oc USING "_compte" k
WHERE k."user_id" = oc."user_id" AND k."card_id" = oc."card_id" AND k."version" = oc."version"
  AND k."garde" = 0;

UPDATE "tcg"."owned_cards" oc SET "count" = k."garde" FROM "_compte" k
WHERE k."user_id" = oc."user_id" AND k."card_id" = oc."card_id" AND k."version" = oc."version"
  AND k."garde" > 0 AND k."garde" < oc."count";

-- Hauts-faits : l'historique des admins ne dépasse plus ce qui reste de leur collection.
DELETE FROM "tcg"."card_history" h
WHERE h."user_id" IN (SELECT "id" FROM "core"."users" WHERE "role" = 'admin')
  AND NOT EXISTS (SELECT 1 FROM "tcg"."owned_cards" oc
    WHERE oc."user_id" = h."user_id" AND oc."card_id" = h."card_id" AND oc."version" = h."version");

UPDATE "tcg"."card_history" h SET "total_obtained" = oc."count" FROM "tcg"."owned_cards" oc
WHERE h."user_id" IN (SELECT "id" FROM "core"."users" WHERE "role" = 'admin')
  AND oc."user_id" = h."user_id" AND oc."card_id" = h."card_id" AND oc."version" = h."version"
  AND h."total_obtained" > oc."count";

-- Paquets d'essai des admins (journal des ouvertures, garanties, hauts-faits).
DELETE FROM "tcg"."booster_openings" o
WHERE o."user_id" IN (SELECT "id" FROM "core"."users" WHERE "role" = 'admin')
  AND (o."is_test" OR o."created_at" < TIMESTAMP '2026-12-18 22:51:00'
    OR NOT EXISTS (SELECT 1 FROM "tcg"."booster_credits" c WHERE c."opening_id" = o."id"));

DROP TABLE "_compte";
DROP TABLE "_garde";
