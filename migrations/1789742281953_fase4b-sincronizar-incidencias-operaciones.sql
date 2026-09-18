-- Up Migration

-- Techdebt #332 (Fase 4 del análisis #239, índice #242), continúa la #331
-- (creó "operaciones" y colgó "incidencias" de ella vía "operacion_id",
-- nullable, sin que ningún código la rellenara todavía). Esta migración
-- mantiene "incidencias" y "operaciones" sincronizadas mediante triggers,
-- mismo patrón "dual-write" que "sesiones"/"eventos" en la #325
-- (migraciones "fase2-trigger-crear-evento-para-sesion" y
-- "fase3a-dual-write-conflicto-y-cancelacion"): un trigger en la tabla ya
-- existente ("incidencias") crea/actualiza la cabecera ("operaciones") sin
-- tocar ninguno de los puntos que hoy leen/escriben "incidencias" — cubre
-- de golpe tanto los ya conocidos (app/entrenador/incidencia/nueva/
-- actions.ts, app/admin/pabellones/actions.ts, app/admin/incidencias/
-- actions.ts) como los que solo aparecen con un grep amplio sobre
-- docs/schema.sql (comprobar_conflicto_al_generar_sesion(),
-- crear_entrenamiento_puntual(), cancelar_entrenamiento(),
-- borrar_horario_planificado(), borrar_entrenamiento_puntual() — todos
-- insertan o resuelven incidencias de tipo 'conflicto_horario'). Las
-- columnas de "incidencias" siguen siendo la fuente de escritura real
-- (nada de esto cambia todavía); "operaciones" se mantiene al día como
-- copia — igual que "eventos" durante la Fase 3a de la #325. Las lecturas
-- de aplicación (admin/incidencias, notificarIncidencia) sí pasan a leer
-- de "operaciones" en esta misma issue, pero eso es código de aplicación,
-- sin migración asociada.

-- Backfill del hueco: cualquier "incidencias" creada entre el despliegue
-- de la #331 (que solo hizo backfill histórico en el momento de la
-- migración) y el de esta migración quedó con "operacion_id" nulo, porque
-- ningún trigger lo rellenaba todavía. Mismo criterio que el backfill de
-- la #331 (área 'Administración', mismo id reutilizado como operacion_id).
INSERT INTO "public"."operaciones" (
    "id", "tipo", "estado", "area_responsable", "creador_id", "fecha_hora",
    "resuelta_en", "resuelta_por", "descripcion", "sesion_id", "partido_id",
    "pabellon_id", "cancha_id"
)
SELECT
    "id", 'incidencia', "estado", 'Administración', "reportado_por", "fecha_hora",
    "resuelta_en", "resuelta_por", "descripcion", "sesion_id", "partido_id",
    "pabellon_id", "cancha_id"
FROM "public"."incidencias"
WHERE "operacion_id" IS NULL;

UPDATE "public"."incidencias" SET "operacion_id" = "id" WHERE "operacion_id" IS NULL;

-- Trigger BEFORE INSERT: crea la fila de "operaciones" (reutilizando el
-- mismo id, igual que el backfill de la #331 y que sesiones/eventos en la
-- #325) y fija NEW.operacion_id — cualquier INSERT en "incidencias" queda
-- cubierto sin tocarlo uno a uno, sea desde código de aplicación
-- (lib/db/, sin RLS real) o desde una función SQL SECURITY DEFINER.
CREATE OR REPLACE FUNCTION "public"."crear_operacion_para_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.operacion_id is not null then
    return new;
  end if;

  insert into operaciones (
    id, tipo, estado, area_responsable, creador_id, fecha_hora,
    resuelta_en, resuelta_por, descripcion, sesion_id, partido_id,
    pabellon_id, cancha_id
  ) values (
    new.id, 'incidencia', new.estado, 'Administración', new.reportado_por, new.fecha_hora,
    new.resuelta_en, new.resuelta_por, new.descripcion, new.sesion_id, new.partido_id,
    new.pabellon_id, new.cancha_id
  );

  new.operacion_id := new.id;
  return new;
end;
$$;

ALTER FUNCTION "public"."crear_operacion_para_incidencia"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."crear_operacion_para_incidencia"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."crear_operacion_para_incidencia"() TO "service_role";

CREATE OR REPLACE TRIGGER "al_crear_incidencia_generar_operacion" BEFORE INSERT ON "public"."incidencias" FOR EACH ROW EXECUTE FUNCTION "public"."crear_operacion_para_incidencia"();

-- registrar_resolucion_incidencia() ya dispara en CADA UPDATE que cambia
-- incidencias.estado (trigger "al_cambiar_estado_incidencia", WHEN new.estado
-- IS DISTINCT FROM old.estado) — es decir, en los 6 puntos que hoy resuelven
-- una incidencia: actualizarEstadoIncidencia() (admin/incidencias/actions.ts)
-- y las 5 funciones SQL que resuelven incidencias de conflicto_horario
-- (cancelar_entrenamiento, borrar_horario_planificado,
-- borrar_entrenamiento_puntual, más el propio UPDATE de
-- borrar_entrenamiento_puntual que además reasocia sesion_id/cancha_id/
-- pabellon_id/descripcion al desvincular la sesión borrada). Extender esta
-- única función basta para propagar todos esos casos a "operaciones" sin
-- tocar ninguno de ellos.
CREATE OR REPLACE FUNCTION "public"."registrar_resolucion_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_incidencia', true), ''), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else app_current_user_id() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  if new.operacion_id is not null then
    update operaciones
       set estado = new.estado,
           descripcion = new.descripcion,
           sesion_id = new.sesion_id,
           partido_id = new.partido_id,
           pabellon_id = new.pabellon_id,
           cancha_id = new.cancha_id,
           resuelta_en = new.resuelta_en,
           resuelta_por = new.resuelta_por
     where id = new.operacion_id;
  end if;

  return new;
end;
$$;

-- Con el trigger de arriba rellenando operacion_id en todo INSERT nuevo, y
-- el hueco histórico ya cubierto por el backfill de más arriba, ya puede
-- exigirse NOT NULL (la #331 la dejó nullable deliberadamente hasta este
-- momento — ver comentario de esa migración).
ALTER TABLE "public"."incidencias" ALTER COLUMN "operacion_id" SET NOT NULL;

-- "incidencias.operacion_id" es ON DELETE SET NULL hacia "operaciones"
-- (a propósito, #331: no acoplar el ciclo de vida en ese sentido — ver su
-- comentario sobre borrar_entrenamiento_puntual()), pero no hay nada en la
-- dirección contraria: borrar una incidencia (borrarIncidenciaDePrueba() en
-- tests, o el ON DELETE CASCADE real desde sesiones/partidos hacia
-- incidencias que no sean de conflicto_horario) no borraba su fila de
-- "operaciones", que quedaría huérfana — mismo problema de acumulación de
-- filas basura que motivó la techdebt #296, ahora también en "operaciones".
-- Este trigger cierra ese otro sentido sin tocar limpiezaDatosPrueba.ts ni
-- ninguna función SQL: al borrarse una incidencia, se borra su operación.
CREATE OR REPLACE FUNCTION "public"."borrar_operacion_de_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  delete from operaciones where id = old.operacion_id;
  return old;
end;
$$;

ALTER FUNCTION "public"."borrar_operacion_de_incidencia"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."borrar_operacion_de_incidencia"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."borrar_operacion_de_incidencia"() TO "service_role";

CREATE OR REPLACE TRIGGER "al_borrar_incidencia_borrar_operacion" AFTER DELETE ON "public"."incidencias" FOR EACH ROW EXECUTE FUNCTION "public"."borrar_operacion_de_incidencia"();

-- Down Migration

DROP TRIGGER "al_borrar_incidencia_borrar_operacion" ON "public"."incidencias";

DROP FUNCTION "public"."borrar_operacion_de_incidencia"();

ALTER TABLE "public"."incidencias" ALTER COLUMN "operacion_id" DROP NOT NULL;

CREATE OR REPLACE FUNCTION "public"."registrar_resolucion_incidencia"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_incidencia', true), ''), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else app_current_user_id() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  return new;
end;
$$;

DROP TRIGGER "al_crear_incidencia_generar_operacion" ON "public"."incidencias";

DROP FUNCTION "public"."crear_operacion_para_incidencia"();
