-- Up Migration

-- Feature #689: la sincronización con FMVB carga también los partidos que la
-- federación todavía no ha programado (hora "0:00", sin pabellón; su fecha es
-- solo la de referencia de la jornada). `fecha_por_confirmar` los marca —
-- `estado = 'pendiente_programacion'` no sirve, es el DEFAULT de la columna y
-- lo tienen también partidos manuales con fecha y hora reales. Solo la
-- rellena una sincronización (CompetitionService, FixtureDTO.fechaPorConfirmar).
ALTER TABLE "public"."partidos"
  ADD COLUMN "fecha_por_confirmar" boolean DEFAULT false NOT NULL;

-- Un partido con fecha por confirmar no se solapa con nada (feature #587):
-- dos equipos del mismo entrenador sin programar en la misma jornada abrirían
-- si no una incidencia falsa "a las 00:00". CREATE OR REPLACE conserva owner
-- y GRANTs.
CREATE OR REPLACE FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select otro.id
  from partidos p
  join eventos e on e.id = p.evento_id
  join partidos otro
    on otro.id <> p.id
   and coalesce(otro.entrenador_real_id, otro.entrenador_id) = coalesce(p.entrenador_real_id, p.entrenador_id)
   and otro.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
   and not otro.fecha_por_confirmar
  join eventos eo on eo.id = otro.evento_id
  where p.id = p_partido_id
    and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
    and not p.fecha_por_confirmar
    and eo.fecha_hora < e.fecha_hora + interval '120 minutes'
    and e.fecha_hora < eo.fecha_hora + interval '120 minutes'
  order by eo.fecha_hora
  limit 1;
$$;

-- Al programarse el partido (la sincronización quita la marca) se evalúa su
-- conflicto real: el cambio de eventos.fecha_hora llega antes, todavía con la
-- marca puesta.
DROP TRIGGER IF EXISTS "al_cambiar_partido_recalcular_conflictos" ON "public"."partidos";
CREATE TRIGGER "al_cambiar_partido_recalcular_conflictos" AFTER INSERT OR DELETE OR UPDATE OF "entrenador_id", "entrenador_real_id", "estado", "fecha_por_confirmar" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();

-- Down Migration

DROP TRIGGER IF EXISTS "al_cambiar_partido_recalcular_conflictos" ON "public"."partidos";
CREATE TRIGGER "al_cambiar_partido_recalcular_conflictos" AFTER INSERT OR DELETE OR UPDATE OF "entrenador_id", "entrenador_real_id", "estado" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();

CREATE OR REPLACE FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select otro.id
  from partidos p
  join eventos e on e.id = p.evento_id
  join partidos otro
    on otro.id <> p.id
   and coalesce(otro.entrenador_real_id, otro.entrenador_id) = coalesce(p.entrenador_real_id, p.entrenador_id)
   and otro.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
  join eventos eo on eo.id = otro.evento_id
  where p.id = p_partido_id
    and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
    and eo.fecha_hora < e.fecha_hora + interval '120 minutes'
    and e.fecha_hora < eo.fecha_hora + interval '120 minutes'
  order by eo.fecha_hora
  limit 1;
$$;

ALTER TABLE "public"."partidos" DROP COLUMN "fecha_por_confirmar";
