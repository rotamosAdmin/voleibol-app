-- Up Migration

-- Techdebt #31 (rename horario_recurrente_id -> horario_planificado_id,
-- migración 1788893727258) redefinió con el nombre nuevo todas las
-- funciones que usaban esa columna, EXCEPTO cuadrante_entrenamientos_puntuales()
-- — se quedó sin tocar, referenciando la columna vieja, que ya no existe.
-- No fallaba en ningún test porque ningún test end-to-end recorría esta RPC
-- contra una base con la columna ya renombrada hasta ahora (issue #203,
-- comprobación manual): "column s.horario_recurrente_id does not exist".
CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    s.id,
    s.fecha_hora,
    s.estado,
    s.motivo_cancelacion,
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
    s.duracion_minutos
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  join canchas c on c.id = s.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join perfiles ep on ep.id = eq.entrenador_principal_id
  where s.horario_planificado_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    s.id,
    s.fecha_hora,
    s.estado,
    s.motivo_cancelacion,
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
    s.duracion_minutos
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  join canchas c on c.id = s.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join perfiles ep on ep.id = eq.entrenador_principal_id
  where s.horario_recurrente_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
$$;
