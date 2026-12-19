-- Rattrapage de l'activité récente (19/12) : une ligne `tcg/rare_card` par SR, SSR ou full art
-- tirée dans un vrai booster de membre ouvert AVANT #196 (qui n'écrit ces lignes qu'à l'ouverture).
-- AJOUT SEUL : aucune ligne existante modifiée ni supprimée. Idempotente : une 2e exécution
-- n'ajoute rien. Requête de lecture : requetes/2026-12-19-activite-rares-rattrapage-lecture.sql.
--
-- Mêmes règles que `publishRareCards` (games/tcg/src/boosters.ts) :
-- - vrai booster de membre = ouverture liée à un booster de l'inventaire (booster_credits), hors
--   paquet de test (is_test) ; pas les ouvertures de la page admin « Boosters (test) » ;
-- - ouvertures depuis la sortie des boosters (fusion #191, 18/12/2026 22:51 UTC) : avant, essais ;
-- - membre présent dans core.users (clé étrangère) ;
-- - heure de la ligne = heure de l'ouverture (created_at) ;
-- - jamais le nom ni l'image de la carte (règle du 19/12) : rareté, full art, set, ouverture ;
-- - full art : la version tirée n'est pas notée dans l'ouverture. Full art sûre si la carte n'a
--   que cette version, sinon si l'historique des cartes (card_history) note la full art obtenue
--   pour la 1re fois à cette ouverture (± 10 s). Une SR/SSR sort toujours (rareté de la carte).
-- Doublons évités : ouverture sautée si une ligne `tcg/rare_card` du membre porte son id
-- (payload.openingId) ou date de ± 10 s autour d'elle (lignes écrites à l'ouverture depuis #196).
INSERT INTO "core"."activity_events" ("id", "user_id", "app", "type", "payload", "created_at")
SELECT
  gen_random_uuid()::text,
  o."user_id",
  'tcg',
  'rare_card',
  jsonb_build_object(
    'rarity', c."rarity"::text,
    'fullArt', fa.full_art,
    'set', s."code",
    'openingId', o."id"
  ),
  o."created_at"
FROM "tcg"."booster_openings" o
JOIN "core"."users" u ON u."id" = o."user_id"
JOIN "tcg"."sets" s ON s."id" = o."set_id"
CROSS JOIN LATERAL unnest(o."card_ids") WITH ORDINALITY AS d(card_id, pos)
JOIN "tcg"."cards" c ON c."id" = d.card_id
CROSS JOIN LATERAL (
  SELECT (
    (c."has_full_art" AND NOT c."has_normal")
    OR (c."has_full_art" AND EXISTS (
      SELECT 1 FROM "tcg"."card_history" h
      WHERE h."user_id" = o."user_id" AND h."card_id" = c."id" AND h."version" = 'fullart'
        AND h."first_at" BETWEEN o."created_at" - interval '10 seconds'
                             AND o."created_at" + interval '10 seconds'
    ))
  ) AS full_art
) fa
WHERE NOT o."is_test"
  AND o."created_at" >= TIMESTAMP '2026-12-18 22:51:00'
  AND EXISTS (SELECT 1 FROM "tcg"."booster_credits" b WHERE b."opening_id" = o."id")
  AND (c."rarity" IN ('sr', 'ssr') OR fa.full_art)
  AND NOT EXISTS (
    SELECT 1 FROM "core"."activity_events" e
    WHERE e."app" = 'tcg' AND e."type" = 'rare_card' AND e."user_id" = o."user_id"
      AND (e."payload"->>'openingId' = o."id"
        OR e."created_at" BETWEEN o."created_at" - interval '10 seconds'
                              AND o."created_at" + interval '10 seconds')
  )
ORDER BY o."created_at", d.pos;
