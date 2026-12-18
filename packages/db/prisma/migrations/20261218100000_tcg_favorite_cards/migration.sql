-- Cartes favorites d'un membre (au plus 3, règle appliquée par le code) : affichées en premier dans
-- le petit Potodex de l'accueil. Ajout seul : nouvelle table, aucune ligne existante touchée.
-- « IF NOT EXISTS » : une base qui a reçu la migration du prototype (aperçu, base locale) a déjà
-- cette table, identique ; rien n'est alors refait.

-- CreateTable
CREATE TABLE IF NOT EXISTS "tcg"."favorite_cards" (
    "user_id" TEXT NOT NULL,
    "card_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorite_cards_pkey" PRIMARY KEY ("user_id","card_id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "favorite_cards_card_id_idx" ON "tcg"."favorite_cards"("card_id");

-- AddForeignKey (seulement si elle n'existe pas déjà)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'favorite_cards_card_id_fkey') THEN
    ALTER TABLE "tcg"."favorite_cards" ADD CONSTRAINT "favorite_cards_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "tcg"."cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
