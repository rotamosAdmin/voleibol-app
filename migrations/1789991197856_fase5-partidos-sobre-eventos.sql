-- Up Migration

-- Feature #345 (Fase 5 núcleo del análisis #239, issue #291): reestructura
-- "partidos" para que cuelgue de "eventos", mismo patrón que "sesiones"
-- (issue #325) — evento_id único, eventos como cabecera común de
-- tipo/equipo_id/cancha_id/fecha_hora. A diferencia de la migración de
-- sesiones (fase1/fase2/fase3a-c), esto se hace en una sola pasada: partidos
-- no tiene interfaz todavía (docs/DATABASE.md), así que no hay escritura
-- concurrente real que proteger con un expand/contract en varios pasos.
--
-- Añade además es_local/lugar/jornada/competicion, y sustituye el catálogo
-- de partidos.estado (pendiente/en_curso/finalizado) por uno de 6 valores
-- que representa la organización del club, no el minuto a minuto del
-- partido (pendiente_programacion/confirmado/finalizado/
-- solicitud_aplazamiento/aplazado/cancelado).

-- Un partido de visitante no tiene pista propia del club.
ALTER TABLE "public"."eventos" ALTER COLUMN "cancha_id" DROP NOT NULL;

ALTER TABLE "public"."partidos" ADD COLUMN "evento_id" "uuid";

-- Backfill: una fila de eventos por cada partido histórico ya existente.
-- Se hace fila a fila (no con una CTE de INSERT+UPDATE correlacionados) para
-- no depender de que gen_random_uuid() se evalúe una sola vez por CTE
-- reutilizada — más verboso pero inequívocamente correcto, y esta tabla no
-- tiene volumen real todavía.
DO $$
DECLARE
  v_partido RECORD;
  v_evento_id uuid;
BEGIN
  FOR v_partido IN SELECT "id", "equipo_id", "cancha_id", "fecha_hora" FROM "public"."partidos" LOOP
    INSERT INTO "public"."eventos" ("tipo", "equipo_id", "cancha_id", "fecha_hora", "estado")
    VALUES ('partido', v_partido."equipo_id", v_partido."cancha_id", v_partido."fecha_hora", 'pendiente')
    RETURNING "id" INTO v_evento_id;

    UPDATE "public"."partidos" SET "evento_id" = v_evento_id WHERE "id" = v_partido."id";
  END LOOP;
END $$;

ALTER TABLE "public"."partidos" ALTER COLUMN "evento_id" SET NOT NULL;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_evento_id_key" UNIQUE ("evento_id"),
  ADD CONSTRAINT "partidos_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;

-- es_local: antes de esta migración cancha_id era NOT NULL, es decir, todo
-- partido existente era "en casa" — true es el backfill correcto para las
-- filas históricas.
ALTER TABLE "public"."partidos" ADD COLUMN "es_local" boolean;
UPDATE "public"."partidos" SET "es_local" = true;
ALTER TABLE "public"."partidos" ALTER COLUMN "es_local" SET NOT NULL;

-- lugar: solo relevante cuando es_local = false (nombre/dirección del
-- pabellón rival) — sin CHECK que lo fuerce, queda documentado en
-- docs/DATABASE.md (la issue #345 lo deja como decisión de implementación).
ALTER TABLE "public"."partidos" ADD COLUMN "lugar" "text";

-- jornada/competicion: texto libre, rellenado a mano — sin integración con
-- competiciones externas (fuera de alcance del análisis #291).
ALTER TABLE "public"."partidos" ADD COLUMN "jornada" "text";
ALTER TABLE "public"."partidos" ADD COLUMN "competicion" "text";

-- Catálogo de estado: pasa de representar el minuto a minuto del partido
-- (pendiente/en_curso/finalizado) a representar su organización de club.
-- El DROP del constraint viejo va ANTES del UPDATE de mapeo (no después):
-- con el constraint antiguo todavía activo, escribir 'pendiente_programacion'
-- sobre una fila que tenía 'pendiente' lo viola (no es un valor permitido
-- por partidos_estado_check hasta que se sustituye por el catálogo nuevo).
-- Mapeo de las filas existentes: pendiente -> pendiente_programacion (aún
-- sin confirmar), en_curso -> confirmado (ya en marcha implica que se
-- confirmó), finalizado -> finalizado (sin cambio).
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_estado_check";

UPDATE "public"."partidos" SET "estado" = CASE "estado"
  WHEN 'pendiente' THEN 'pendiente_programacion'
  WHEN 'en_curso' THEN 'confirmado'
  ELSE "estado"
END;

ALTER TABLE "public"."partidos" ALTER COLUMN "estado" SET DEFAULT 'pendiente_programacion';
ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_estado_check" CHECK (("estado" = ANY (ARRAY[
    'pendiente_programacion'::"text",
    'confirmado'::"text",
    'finalizado'::"text",
    'solicitud_aplazamiento'::"text",
    'aplazado'::"text",
    'cancelado'::"text"
  ])));

-- Contract: equipo_id/cancha_id/fecha_hora ya viven en eventos.
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_equipo_id_fkey";
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_cancha_id_fkey";
ALTER TABLE "public"."partidos"
  DROP COLUMN "equipo_id",
  DROP COLUMN "cancha_id",
  DROP COLUMN "fecha_hora";

-- Funciones que leían partidos.equipo_id/cancha_id directamente pasan a
-- leerlas de eventos vía partidos.evento_id (mismo patrón que ya usan para
-- sesiones.evento_id).
CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    case when p_tipo_balon = 'v5000' then c.balones_v5000 else c.balones_v4000 end
    - coalesce((
        select sum(s.balones_perdidos)
        from sesiones s
        join eventos e on e.id = s.evento_id
        where e.cancha_id = p_cancha_id and s.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(p.balones_no_devueltos)
        from partidos p
        join eventos e on e.id = p.evento_id
        where e.cancha_id = p_cancha_id and p.tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;

CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select e.equipo_id, s.entrenador_asignado_id, s.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones s
      join eventos e on e.id = s.evento_id
     where s.id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  if p_partido_id is not null then
    select e.equipo_id, p.entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos p
      join eventos e on e.id = p.evento_id
     where p.id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  return true;
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select e.equipo_id, s.entrenador_asignado_id, s.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones s
      join eventos e on e.id = s.evento_id
     where s.id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  if p_partido_id is not null then
    select equipo_id, entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos
     where id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  return true;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    case when p_tipo_balon = 'v5000' then c.balones_v5000 else c.balones_v4000 end
    - coalesce((
        select sum(s.balones_perdidos)
        from sesiones s
        join eventos e on e.id = s.evento_id
        where e.cancha_id = p_cancha_id and s.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(balones_no_devueltos) from partidos
        where cancha_id = p_cancha_id and tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;

ALTER TABLE "public"."partidos"
  ADD COLUMN "equipo_id" "uuid",
  ADD COLUMN "cancha_id" "uuid",
  ADD COLUMN "fecha_hora" timestamp with time zone;

UPDATE "public"."partidos" p
   SET "equipo_id" = e."equipo_id",
       "cancha_id" = e."cancha_id",
       "fecha_hora" = e."fecha_hora"
  FROM "public"."eventos" e
 WHERE e."id" = p."evento_id";

ALTER TABLE "public"."partidos"
  ALTER COLUMN "equipo_id" SET NOT NULL,
  ALTER COLUMN "cancha_id" SET NOT NULL,
  ALTER COLUMN "fecha_hora" SET NOT NULL;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "partidos_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT;

-- Mapeo inverso, con pérdida en aplazado/cancelado/solicitud_aplazamiento
-- (sin equivalente en el catálogo antiguo) — se asignan a 'pendiente' como
-- mejor aproximación; es un rollback de última instancia, no una operación
-- que se espere reversible sin pérdida. Mismo motivo que en el Up para
-- hacer el DROP antes del UPDATE: con el constraint nuevo (6 valores)
-- todavía activo, escribir 'pendiente'/'en_curso' lo viola.
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_estado_check";

UPDATE "public"."partidos" SET "estado" = CASE "estado"
  WHEN 'pendiente_programacion' THEN 'pendiente'
  WHEN 'confirmado' THEN 'en_curso'
  WHEN 'finalizado' THEN 'finalizado'
  WHEN 'solicitud_aplazamiento' THEN 'pendiente'
  WHEN 'aplazado' THEN 'pendiente'
  WHEN 'cancelado' THEN 'pendiente'
  ELSE "estado"
END;

ALTER TABLE "public"."partidos" ALTER COLUMN "estado" SET DEFAULT 'pendiente';
ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'en_curso'::"text", 'finalizado'::"text"])));

ALTER TABLE "public"."partidos"
  DROP COLUMN "competicion",
  DROP COLUMN "jornada",
  DROP COLUMN "lugar",
  DROP COLUMN "es_local";

ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_evento_id_fkey";
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_evento_id_key";
ALTER TABLE "public"."partidos" DROP COLUMN "evento_id";

-- Nota: esto falla si para entonces existe algún evento (sesión o partido)
-- con cancha_id null en Producción — ver comentario equivalente en el resto
-- de down migrations de este historial, ninguna es reversible sin pérdida
-- una vez usada en un estado de datos posterior al que asumen.
ALTER TABLE "public"."eventos" ALTER COLUMN "cancha_id" SET NOT NULL;
