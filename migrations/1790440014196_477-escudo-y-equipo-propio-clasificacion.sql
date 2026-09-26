-- Up Migration

-- Issue #477: escudos por equipo en "Clasificación" (Deportista/Familia),
-- mismo criterio que "club_id_externo"/"rival_club_id_externo" de
-- "partidos" (issue #460, migración 1790406466237_460-escudos-clubs.sql).
-- FMVBAdapter.getStandings() ya puede identificar el id de club de FMVB por
-- fila (campo "club_Id" de getClasificacionGrupo) pero no había dónde
-- persistirlo. También sirve para decidir de forma fiable qué fila es el
-- equipo propio (comparando ids, igual que "es_local" en getFixtures) en
-- vez de comparar "equipo_nombre" contra "equipos.nombre" como hasta ahora,
-- comparación frágil ante cualquier variación de formato del nombre.
-- NULL en clasificaciones de ManualAdapter/CSVAdapter (sin id de club de
-- federación) y en las filas ya sincronizadas antes de este cambio, hasta
-- la siguiente sincronización.
ALTER TABLE "public"."clasificaciones" ADD COLUMN "club_id_externo" "text";

-- Down Migration

ALTER TABLE "public"."clasificaciones" DROP COLUMN "club_id_externo";
