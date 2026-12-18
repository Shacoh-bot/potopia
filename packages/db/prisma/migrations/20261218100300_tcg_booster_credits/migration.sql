-- Inventaire des boosters à ouvrir des membres (gratuit du jour, bonus du jour, achetés) : voir
-- games/tcg/src/member-boosters.ts. Ajout seul : nouveau type et nouvelle table.

-- CreateEnum
CREATE TYPE "tcg"."TcgBoosterCreditKind" AS ENUM ('DAILY', 'BONUS', 'PURCHASE');

-- CreateTable
CREATE TABLE "tcg"."booster_credits" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "tcg"."TcgBoosterCreditKind" NOT NULL,
    "period" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "opened_at" TIMESTAMP(3),
    "opening_id" TEXT,

    CONSTRAINT "booster_credits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "booster_credits_opening_id_key" ON "tcg"."booster_credits"("opening_id");

-- CreateIndex
CREATE INDEX "booster_credits_user_id_opened_at_idx" ON "tcg"."booster_credits"("user_id", "opened_at");

-- CreateIndex : un seul gratuit par jour, deux achats par semaine au plus (rangs 0 et 1), même en
-- parallèle.
CREATE UNIQUE INDEX "booster_credits_user_id_kind_period_seq_key" ON "tcg"."booster_credits"("user_id", "kind", "period", "seq");

-- AddForeignKey
ALTER TABLE "tcg"."booster_credits" ADD CONSTRAINT "booster_credits_opening_id_fkey" FOREIGN KEY ("opening_id") REFERENCES "tcg"."booster_openings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
