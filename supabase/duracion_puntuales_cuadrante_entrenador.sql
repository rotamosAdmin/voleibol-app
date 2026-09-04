-- Issue #12: igualar la información de hora de fin y duración entre
-- entrenamientos puntuales y planificados en los cuadrantes.
--
-- cuadrante_entrenamientos_puntuales() no exponía duracion_minutos, así que
-- /entrenador/cuadrante no podía calcular ni la hora de fin ni la duración
-- de los entrenamientos puntuales (a diferencia de /admin/cuadrante, que lee
-- "sesiones" directamente y sí tiene la columna disponible). Se añade al
-- final de RETURNS TABLE y del SELECT para no reordenar las columnas
-- existentes.
--
-- Cambiar el tipo de retorno de una función existente da
-- "cannot change return type of existing function" si no se borra antes
-- (ver docs/PROJECT_HISTORY.md) — de ahí el DROP FUNCTION explícito.

DROP FUNCTION IF EXISTS "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date");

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

ALTER FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "service_role";
