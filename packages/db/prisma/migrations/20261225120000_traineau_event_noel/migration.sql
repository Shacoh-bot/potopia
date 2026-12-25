-- Event de Noël 2026 (Traîneau express). Ajouts seulement : aucune donnée existante modifiée.

-- AlterEnum : boosters gagnés à un jeu d'event
ALTER TYPE "tcg"."TcgBoosterCreditKind" ADD VALUE 'EVENT';

-- Au plus 2 boosters EVENT par membre et par event : rang 0 ou 1, avec l'unicité existante
-- (user_id, kind, period, seq). Comparaison en texte : la nouvelle valeur d'enum n'est pas
-- utilisable dans la transaction qui l'ajoute.
ALTER TABLE "tcg"."booster_credits"
  ADD CONSTRAINT "booster_credits_event_seq_check" CHECK ("kind"::text <> 'EVENT' OR "seq" IN (0, 1));

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "traineau";

-- CreateTable
CREATE TABLE "traineau"."runs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "distance" INTEGER,

    CONSTRAINT "runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "runs_user_id_distance_idx" ON "traineau"."runs"("user_id", "distance");

-- CreateIndex
CREATE INDEX "runs_distance_idx" ON "traineau"."runs"("distance");
