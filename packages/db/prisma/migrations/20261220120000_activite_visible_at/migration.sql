-- Activité récente sans spoil (20/12) : colonne `visible_at`, instant à partir duquel une ligne
-- est visible (une sortie de booster attend que le joueur quitte l'écran d'ouverture).
-- AJOUT SEUL : aucune donnée existante modifiée ni supprimée ; les lignes existantes reçoivent
-- visible_at = created_at (visibles comme avant, même ordre).
ALTER TABLE "core"."activity_events" ADD COLUMN "visible_at" TIMESTAMP(3);
UPDATE "core"."activity_events" SET "visible_at" = "created_at";
ALTER TABLE "core"."activity_events" ALTER COLUMN "visible_at" SET NOT NULL,
  ALTER COLUMN "visible_at" SET DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "activity_events_visible_at_idx" ON "core"."activity_events"("visible_at" DESC);
