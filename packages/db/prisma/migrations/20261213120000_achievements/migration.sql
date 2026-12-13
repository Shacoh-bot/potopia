-- Hauts-faits, PR 1 (socle) : ajout seul. Nouveau schéma `achievements` (déblocages, compteurs,
-- choses vues, réglages avec la date de départ) et nouvelle table `tcg.card_history` (cartes
-- obtenues un jour), vide : elle se remplit avec les gains de cartes à venir. Aucune table
-- existante n'est modifiée ni vidée.
-- Rejouable : chaque instruction est idempotente (IF NOT EXISTS, ON CONFLICT DO NOTHING).

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "achievements";

-- CreateTable
CREATE TABLE IF NOT EXISTS "achievements"."unlocks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "achievement_id" TEXT NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 0,
    "unlocked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seen_at" TIMESTAMP(3),
    "reward_tx_id" TEXT,

    CONSTRAINT "unlocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "achievements"."counters" (
    "user_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("user_id","key")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "achievements"."seen" (
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "first_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seen_pkey" PRIMARY KEY ("user_id","kind","item")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "tcg"."card_history" (
    "user_id" TEXT NOT NULL,
    "card_id" TEXT NOT NULL,
    "version" "tcg"."TcgCardLayout" NOT NULL DEFAULT 'normal',
    "first_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total_obtained" INTEGER NOT NULL,

    CONSTRAINT "card_history_pkey" PRIMARY KEY ("user_id","card_id","version")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "unlocks_achievement_id_idx" ON "achievements"."unlocks"("achievement_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "unlocks_user_id_achievement_id_tier_key" ON "achievements"."unlocks"("user_id", "achievement_id", "tier");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "card_history_card_id_idx" ON "tcg"."card_history"("card_id");

-- CreateTable
CREATE TABLE IF NOT EXISTS "achievements"."meta" (
    "key" TEXT NOT NULL,
    "value" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "meta_pkey" PRIMARY KEY ("key")
);

-- Date de départ des hauts-faits : le déploiement. Rien n'est rétroactif (choix de l'utilisateur) :
-- card_history n'est pas remplie depuis l'existant, et seules les actions postérieures comptent.
INSERT INTO "achievements"."meta" ("key", "value") VALUES ('tracking_start', now())
ON CONFLICT DO NOTHING;
