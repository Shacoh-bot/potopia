-- SUPPRIME des données (accord de l'utilisateur du 14/12) : remise à zéro des hauts-faits,
-- interrupteur éteint. Vide les déblocages, compteurs et choses vues, retire la date de départ
-- (`tracking_start` absente = hauts-faits éteints : rien n'est compté tant qu'un admin ne les
-- démarre pas depuis /admin/hauts-faits) et vide l'historique des cartes obtenues. Aucun
-- changement de schéma ; aucune autre table touchée (ni cartes possédées, ni boosters, ni ledger).
-- Rejouable : des DELETE sur des tables déjà vides ne font rien.

DELETE FROM "achievements"."unlocks";
DELETE FROM "achievements"."counters";
DELETE FROM "achievements"."seen";
DELETE FROM "achievements"."meta" WHERE "key" = 'tracking_start';
DELETE FROM "tcg"."card_history";
