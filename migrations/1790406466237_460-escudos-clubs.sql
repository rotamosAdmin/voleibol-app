-- Up Migration

-- Issue #460: escudos reales de "Próximo partido" para partidos de origen
-- 'sincronizado'. FMVBAdapter ya recibe "clubLocalId"/"clubVisitanteId" por
-- partido (los usa para decidir "es_local" comparando contra FMVB_CLUB_ID)
-- pero los descartaba al mapear a FixtureDTO. Igual que "rival" ya normaliza
-- a la perspectiva del equipo propio (comentario de
-- FMVBAdapter.getFixtures), estas dos columnas hacen lo mismo con los ids de
-- club del proveedor externo: "club_id_externo" es el id de nuestro propio
-- club en FMVB (el mismo valor que FMVB_CLUB_ID, persistido por partido en
-- vez de leído de la variable de entorno en otra capa) y
-- "rival_club_id_externo" el del rival. Ambas quedan NULL en partidos
-- manuales/amistosos (no hay id de club de federación que consultar) y en
-- los ya sincronizados antes de este cambio, hasta la siguiente
-- sincronización.
ALTER TABLE "public"."partidos" ADD COLUMN "club_id_externo" "text";
ALTER TABLE "public"."partidos" ADD COLUMN "rival_club_id_externo" "text";

-- Down Migration

ALTER TABLE "public"."partidos" DROP COLUMN "club_id_externo";
ALTER TABLE "public"."partidos" DROP COLUMN "rival_club_id_externo";
