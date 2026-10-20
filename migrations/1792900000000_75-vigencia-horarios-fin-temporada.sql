-- Up Migration

-- Feature #75: todo horario planificado tiene fecha de fin. Los horarios
-- creados antes de que la app la pidiera tienen `vigente_hasta` NULL (sin fin);
-- se les pone el final de la temporada de su equipo. Solo toca los que no
-- tienen fecha de fin, así que no pisa ninguna puesta a mano. Sin cambios de
-- esquema.
UPDATE "public"."horarios_planificados" h
   SET "vigente_hasta" = t."fecha_fin"
  FROM "public"."equipos" e
  JOIN "public"."temporadas" t ON t."id" = e."temporada_id"
 WHERE e."id" = h."equipo_id"
   AND h."vigente_hasta" IS NULL;

-- Down Migration

-- Migración de datos sin vuelta atrás: no se puede distinguir un fin puesto
-- aquí de uno que el usuario eligiera igual a mano después, así que no se
-- vuelve a dejar en NULL.
SELECT 1;
