-- Nom affiché des auteurs d'idées (« idée de … »), choisi par un admin. Ajout seul : table neuve,
-- aucune donnée existante modifiée ni supprimée.
CREATE TABLE "ideas"."author_aliases" (
    "user_id" TEXT NOT NULL,
    "display_name" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "author_aliases_pkey" PRIMARY KEY ("user_id")
);
