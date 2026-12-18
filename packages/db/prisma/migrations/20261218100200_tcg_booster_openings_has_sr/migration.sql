-- Garantie SR des membres : seule une SR la remet à zéro (une SSR ne compte plus, réglages du
-- 13/12). `has_sr_plus` (SR ou SSR) reste pour les paquets admin. Ajout d'une colonne.
-- AlterTable
ALTER TABLE "tcg"."booster_openings" ADD COLUMN     "has_sr" BOOLEAN NOT NULL DEFAULT false;

-- Remplit la NOUVELLE colonne pour les paquets déjà ouverts (aucune autre colonne touchée) : vrai
-- si une des cartes du paquet est aujourd'hui une SR. Rejouable (même résultat).
UPDATE "tcg"."booster_openings" AS o SET "has_sr" = true
WHERE o."has_sr_plus"
  AND EXISTS (
    SELECT 1 FROM "tcg"."cards" AS c WHERE c."id" = ANY (o."card_ids") AND c."rarity" = 'sr'
  );
