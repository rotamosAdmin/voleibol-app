-- Up Migration

-- Issue #454: cuadrante_entrenamientos_puntuales() nunca devolvía equipo_id
-- (solo equipo_nombre), así que el filtro por equipoIds en
-- lib/calendario/obtenerSemanaEntrenamientos.ts comparaba siempre contra
-- undefined y descartaba el 100% de los puntuales en /deportista/calendario
-- y /familia/calendario. Se añade eq.id al final de las columnas de salida.
--
-- De paso, y a petición expresa del usuario en la misma rama: el límite del
-- rango de fechas casteaba el date de entrada directamente a timestamptz
-- (`p_desde::timestamptz`), lo que la sesión de Postgres interpreta en UTC,
-- no en Europe/Madrid (mismo patrón de riesgo que el incidente del bugfix
-- #394, aunque ahí ocurría en JS y aquí en SQL). Se sustituye por el mismo
-- idioma que ya usan otras funciones de este esquema para esto
-- (`(fecha + hora) at time zone 'Europe/Madrid'`, ver p.ej.
-- crear_entrenamiento_puntual()): interpretar p_desde/p_hasta como
-- medianoche en Europe/Madrid antes de compararlos con fecha_hora.
--
-- Cambiar el RETURNS TABLE de una función no admite CREATE OR REPLACE
-- ("cannot change return type of existing function" / 42P13) — Postgres
-- exige DROP FUNCTION primero, aunque la columna se añada al final. Eso
-- hace que, a ojos de Postgres/Supabase, sea una función "nueva": hay que
-- volver a revocar EXECUTE explícitamente de PUBLIC/anon/authenticated en
-- la misma migración (docs/DATABASE.md § "GRANT EXECUTE en funciones RPC" —
-- mismo hallazgo que la migración 1790271451305 para existe_solape()), o
-- Supabase se lo concede de nuevo por defecto.
DROP FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date");

CREATE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer, "equipo_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    s.id,
    e.fecha_hora,
    s.estado,
    e.motivo_cancelacion,
    eq.nombre,
    eq.tipo_liga,
    eq.categoria,
    eq.entrenador_principal_id,
    eq.entrenador_secundario_id,
    ep.nombre,
    s.entrenador_real_id,
    p.id,
    p.nombre,
    c.id,
    c.nombre,
    e.duracion_minutos,
    eq.id
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  join canchas c on c.id = e.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where e.horario_planificado_id is null
    and e.fecha_hora >= (p_desde::timestamp at time zone 'Europe/Madrid')
    and e.fecha_hora < ((p_hasta + 1)::timestamp at time zone 'Europe/Madrid');
$$;

ALTER FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "service_role";

-- Down Migration

DROP FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date");

CREATE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    s.id,
    e.fecha_hora,
    s.estado,
    e.motivo_cancelacion,
    eq.nombre,
    eq.tipo_liga,
    eq.categoria,
    eq.entrenador_principal_id,
    eq.entrenador_secundario_id,
    ep.nombre,
    s.entrenador_real_id,
    p.id,
    p.nombre,
    c.id,
    c.nombre,
    e.duracion_minutos
  from sesiones s
  join eventos e on e.id = s.evento_id
  join equipos eq on eq.id = e.equipo_id
  join canchas c on c.id = e.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where e.horario_planificado_id is null
    and e.fecha_hora >= p_desde::timestamptz
    and e.fecha_hora < (p_hasta + 1)::timestamptz;
$$;

ALTER FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "service_role";
