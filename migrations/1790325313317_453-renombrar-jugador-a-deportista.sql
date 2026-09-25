-- Up Migration
--
-- Techdebt #453 (épica #430): unifica la nomenclatura de "jugador" a
-- "deportista" en el esquema — el copy de Admin (issue #276) y lib/deportista/
-- (issue #432) ya usaban "deportista"; esta migración alinea tablas, columnas,
-- restricciones, índices, políticas RLS y el valor de rol persistido.
-- Decisión del usuario: el rename incluye también los roles ya asignados en
-- Producción (persona_roles.rol = 'jugador' -> 'deportista'), no solo la
-- estructura.
--
-- Verificado antes de escribir esta migración: ningún cuerpo de función
-- PL/pgSQL de docs/schema.sql referencia "jugador" (a diferencia del rename
-- de horarios_recurrentes en la migración 1788893727258, que sí obligó a
-- recrear 13 funciones) — solo hace falta DDL de rename, sin recrear
-- funciones.

-- 1. Tablas
ALTER TABLE "public"."equipo_jugadores" RENAME TO "equipo_deportistas";
ALTER TABLE "public"."equipo_jugador_posiciones" RENAME TO "equipo_deportista_posiciones";
ALTER TABLE "public"."familiares_jugador" RENAME TO "familiares_deportista";

-- 2. Columnas
ALTER TABLE "public"."asistencias_evento" RENAME COLUMN "jugador_id" TO "deportista_id";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME COLUMN "equipo_jugador_id" TO "equipo_deportista_id";
ALTER TABLE "public"."familiares_deportista" RENAME COLUMN "persona_jugador_id" TO "persona_deportista_id";

-- 3. Restricciones con el nombre antiguo incrustado (no siguen
--    automáticamente al ALTER TABLE/COLUMN RENAME).
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_jugadores_pkey" TO "equipo_deportistas_pkey";
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_jugadores_fechas_check" TO "equipo_deportistas_fechas_check";
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_jugadores_equipo_id_fkey" TO "equipo_deportistas_equipo_id_fkey";
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_jugadores_persona_id_fkey" TO "equipo_deportistas_persona_id_fkey";

ALTER TABLE "public"."equipo_deportista_posiciones" RENAME CONSTRAINT "equipo_jugador_posiciones_pkey" TO "equipo_deportista_posiciones_pkey";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME CONSTRAINT "equipo_jugador_posiciones_posicion_check" TO "equipo_deportista_posiciones_posicion_check";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME CONSTRAINT "equipo_jugador_posiciones_equipo_jugador_id_fkey" TO "equipo_deportista_posiciones_equipo_deportista_id_fkey";

ALTER TABLE "public"."familiares_deportista" RENAME CONSTRAINT "familiares_jugador_pkey" TO "familiares_deportista_pkey";
ALTER TABLE "public"."familiares_deportista" RENAME CONSTRAINT "familiares_jugador_familia_id_fkey" TO "familiares_deportista_familia_id_fkey";
ALTER TABLE "public"."familiares_deportista" RENAME CONSTRAINT "familiares_jugador_persona_jugador_id_fkey" TO "familiares_deportista_persona_deportista_id_fkey";

ALTER TABLE "public"."asistencias_evento" RENAME CONSTRAINT "asistencias_evento_evento_jugador_unico" TO "asistencias_evento_evento_deportista_unico";
ALTER TABLE "public"."asistencias_evento" RENAME CONSTRAINT "asistencias_evento_jugador_id_fkey" TO "asistencias_evento_deportista_id_fkey";

-- 4. Índices (unique o no — tampoco siguen al RENAME de tabla/columna).
ALTER INDEX "public"."equipo_jugadores_una_alta_activa" RENAME TO "equipo_deportistas_una_alta_activa";
ALTER INDEX "public"."idx_equipo_jugadores_equipo_id" RENAME TO "idx_equipo_deportistas_equipo_id";
ALTER INDEX "public"."idx_equipo_jugadores_persona_id" RENAME TO "idx_equipo_deportistas_persona_id";

ALTER INDEX "public"."equipo_jugador_posiciones_sin_repetir" RENAME TO "equipo_deportista_posiciones_sin_repetir";
ALTER INDEX "public"."equipo_jugador_posiciones_una_principal" RENAME TO "equipo_deportista_posiciones_una_principal";
ALTER INDEX "public"."idx_equipo_jugador_posiciones_equipo_jugador_id" RENAME TO "idx_equipo_deportista_posiciones_equipo_deportista_id";

ALTER INDEX "public"."familiares_jugador_una_vez" RENAME TO "familiares_deportista_una_vez";
ALTER INDEX "public"."idx_familiares_jugador_familia_id" RENAME TO "idx_familiares_deportista_familia_id";
ALTER INDEX "public"."idx_familiares_jugador_persona_jugador_id" RENAME TO "idx_familiares_deportista_persona_deportista_id";

ALTER INDEX "public"."idx_asistencias_evento_jugador_id" RENAME TO "idx_asistencias_evento_deportista_id";

-- 5. Políticas RLS con el nombre antiguo (la propia expresión USING/WITH
--    CHECK ya solo llama a es_admin()/app_current_user_id(), no referencia
--    "jugador" — solo hace falta renombrar el nombre de la política).
ALTER POLICY "Solo admin gestiona equipo_jugadores" ON "public"."equipo_deportistas" RENAME TO "Solo admin gestiona equipo_deportistas";
ALTER POLICY "Solo admin gestiona equipo_jugador_posiciones" ON "public"."equipo_deportista_posiciones" RENAME TO "Solo admin gestiona equipo_deportista_posiciones";
ALTER POLICY "Solo admin gestiona familiares_jugador" ON "public"."familiares_deportista" RENAME TO "Solo admin gestiona familiares_deportista";

-- 6. Valor de rol persistido: personas ya asignadas como 'jugador' pasan a
--    'deportista'. Hay que soltar el CHECK antes del UPDATE (si no, rechaza
--    las filas que todavía dicen 'jugador' mientras se están migrando) y
--    volver a crearlo después con el valor nuevo.
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";

UPDATE "public"."persona_roles" SET "rol" = 'deportista' WHERE "rol" = 'jugador';

ALTER TABLE "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'tutor'::"text", 'deportista'::"text"])));

-- Down Migration
--
-- Revierte cada rename en orden inverso. Aviso: el UPDATE de vuelta a
-- 'jugador' asume que todas las filas 'deportista' en el momento del
-- rollback proceden de esta migración (no de altas nuevas hechas ya con
-- "deportista" después de aplicarla) — un rollback mucho después de dar de
-- alta deportistas nuevos re-etiquetaría también a esos como 'jugador'.

ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";

UPDATE "public"."persona_roles" SET "rol" = 'jugador' WHERE "rol" = 'deportista';

ALTER TABLE "public"."persona_roles"
    ADD CONSTRAINT "persona_roles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'tutor'::"text", 'jugador'::"text"])));

ALTER POLICY "Solo admin gestiona familiares_deportista" ON "public"."familiares_deportista" RENAME TO "Solo admin gestiona familiares_jugador";
ALTER POLICY "Solo admin gestiona equipo_deportista_posiciones" ON "public"."equipo_deportista_posiciones" RENAME TO "Solo admin gestiona equipo_jugador_posiciones";
ALTER POLICY "Solo admin gestiona equipo_deportistas" ON "public"."equipo_deportistas" RENAME TO "Solo admin gestiona equipo_jugadores";

ALTER INDEX "public"."idx_asistencias_evento_deportista_id" RENAME TO "idx_asistencias_evento_jugador_id";

ALTER INDEX "public"."idx_familiares_deportista_persona_deportista_id" RENAME TO "idx_familiares_jugador_persona_jugador_id";
ALTER INDEX "public"."idx_familiares_deportista_familia_id" RENAME TO "idx_familiares_jugador_familia_id";
ALTER INDEX "public"."familiares_deportista_una_vez" RENAME TO "familiares_jugador_una_vez";

ALTER INDEX "public"."idx_equipo_deportista_posiciones_equipo_deportista_id" RENAME TO "idx_equipo_jugador_posiciones_equipo_jugador_id";
ALTER INDEX "public"."equipo_deportista_posiciones_una_principal" RENAME TO "equipo_jugador_posiciones_una_principal";
ALTER INDEX "public"."equipo_deportista_posiciones_sin_repetir" RENAME TO "equipo_jugador_posiciones_sin_repetir";

ALTER INDEX "public"."idx_equipo_deportistas_persona_id" RENAME TO "idx_equipo_jugadores_persona_id";
ALTER INDEX "public"."idx_equipo_deportistas_equipo_id" RENAME TO "idx_equipo_jugadores_equipo_id";
ALTER INDEX "public"."equipo_deportistas_una_alta_activa" RENAME TO "equipo_jugadores_una_alta_activa";

ALTER TABLE "public"."asistencias_evento" RENAME CONSTRAINT "asistencias_evento_deportista_id_fkey" TO "asistencias_evento_jugador_id_fkey";
ALTER TABLE "public"."asistencias_evento" RENAME CONSTRAINT "asistencias_evento_evento_deportista_unico" TO "asistencias_evento_evento_jugador_unico";

ALTER TABLE "public"."familiares_deportista" RENAME CONSTRAINT "familiares_deportista_persona_deportista_id_fkey" TO "familiares_jugador_persona_jugador_id_fkey";
ALTER TABLE "public"."familiares_deportista" RENAME CONSTRAINT "familiares_deportista_familia_id_fkey" TO "familiares_jugador_familia_id_fkey";
ALTER TABLE "public"."familiares_deportista" RENAME CONSTRAINT "familiares_deportista_pkey" TO "familiares_jugador_pkey";

ALTER TABLE "public"."equipo_deportista_posiciones" RENAME CONSTRAINT "equipo_deportista_posiciones_equipo_deportista_id_fkey" TO "equipo_jugador_posiciones_equipo_jugador_id_fkey";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME CONSTRAINT "equipo_deportista_posiciones_posicion_check" TO "equipo_jugador_posiciones_posicion_check";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME CONSTRAINT "equipo_deportista_posiciones_pkey" TO "equipo_jugador_posiciones_pkey";

ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_deportistas_persona_id_fkey" TO "equipo_jugadores_persona_id_fkey";
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_deportistas_equipo_id_fkey" TO "equipo_jugadores_equipo_id_fkey";
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_deportistas_fechas_check" TO "equipo_jugadores_fechas_check";
ALTER TABLE "public"."equipo_deportistas" RENAME CONSTRAINT "equipo_deportistas_pkey" TO "equipo_jugadores_pkey";

ALTER TABLE "public"."familiares_deportista" RENAME COLUMN "persona_deportista_id" TO "persona_jugador_id";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME COLUMN "equipo_deportista_id" TO "equipo_jugador_id";
ALTER TABLE "public"."asistencias_evento" RENAME COLUMN "deportista_id" TO "jugador_id";

ALTER TABLE "public"."familiares_deportista" RENAME TO "familiares_jugador";
ALTER TABLE "public"."equipo_deportista_posiciones" RENAME TO "equipo_jugador_posiciones";
ALTER TABLE "public"."equipo_deportistas" RENAME TO "equipo_jugadores";
