-- Up Migration

-- Feature #579 (épica #572 · Compliance RGPD): deportista sin cuenta y regla
-- de los 14 años (art. 7 LOPDGDD).
--
-- Fecha de nacimiento: puede conocerse completa o solo el año (el dato básico
-- de la categoría federativa). Con solo el año se guarda el 31/12 de ese año
-- en `fecha_nacimiento` (cumple 14 lo más tarde posible) y esta columna
-- recuerda que solo se conoce el año, para mostrar "2012" y no "31/12/2012".
ALTER TABLE "public"."personas"
    ADD COLUMN "fecha_nacimiento_solo_anio" boolean DEFAULT false NOT NULL;

-- La asistencia pasa a colgar de la persona, no de su cuenta: un deportista
-- sin cuenta (menor de 14) también tiene asistencia, que responderá su tutor.
-- `respondido_por` guarda la cuenta que respondió (el propio deportista o,
-- más adelante, un tutor).
ALTER TABLE "public"."asistencias_evento"
    DROP CONSTRAINT "asistencias_evento_deportista_id_fkey";

UPDATE "public"."asistencias_evento" ae
   SET "deportista_id" = u."persona_id"
  FROM "public"."usuarios" u
 WHERE u."id" = ae."deportista_id";

ALTER TABLE "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_deportista_id_fkey"
    FOREIGN KEY ("deportista_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;

ALTER TABLE "public"."asistencias_evento" ADD COLUMN "respondido_por" "uuid";

-- Hasta ahora solo respondía el propio deportista con su cuenta.
UPDATE "public"."asistencias_evento" ae
   SET "respondido_por" = u."id"
  FROM "public"."usuarios" u
 WHERE u."persona_id" = ae."deportista_id"
   AND ae."respondido_en" IS NOT NULL;

ALTER TABLE "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_respondido_por_fkey"
    FOREIGN KEY ("respondido_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;


-- Down Migration

ALTER TABLE "public"."asistencias_evento"
    DROP CONSTRAINT "asistencias_evento_respondido_por_fkey";

ALTER TABLE "public"."asistencias_evento" DROP COLUMN "respondido_por";

ALTER TABLE "public"."asistencias_evento"
    DROP CONSTRAINT "asistencias_evento_deportista_id_fkey";

-- La asistencia de un deportista sin cuenta no cabe en el modelo anterior.
DELETE FROM "public"."asistencias_evento" ae
 WHERE NOT EXISTS (SELECT 1 FROM "public"."usuarios" u WHERE u."persona_id" = ae."deportista_id");

UPDATE "public"."asistencias_evento" ae
   SET "deportista_id" = u."id"
  FROM "public"."usuarios" u
 WHERE u."persona_id" = ae."deportista_id";

ALTER TABLE "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_deportista_id_fkey"
    FOREIGN KEY ("deportista_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;

ALTER TABLE "public"."personas" DROP COLUMN "fecha_nacimiento_solo_anio";
