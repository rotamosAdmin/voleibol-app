-- Up Migration

-- Issue #258 (Fase 2 del análisis #239): disponibilidad de pabellones y
-- canchas a dos niveles independientes. Cerrar un pabellón NO toca las filas
-- de "canchas" (su disponibilidad se calcula, no se propaga) — decisión del
-- análisis #257, para no tener que revertir cada cancha una a una al reabrir
-- el pabellón.
ALTER TABLE "public"."pabellones" ADD COLUMN "disponible" boolean DEFAULT true NOT NULL;
ALTER TABLE "public"."pabellones" ADD COLUMN "cierre_fecha_fin" "date";
ALTER TABLE "public"."pabellones" ADD COLUMN "cerrado_en" timestamp with time zone;
ALTER TABLE "public"."pabellones" ADD COLUMN "cerrado_por" "uuid";

ALTER TABLE "public"."canchas" ADD COLUMN "disponible" boolean DEFAULT true NOT NULL;
ALTER TABLE "public"."canchas" ADD COLUMN "cierre_fecha_fin" "date";
ALTER TABLE "public"."canchas" ADD COLUMN "cerrado_en" timestamp with time zone;
ALTER TABLE "public"."canchas" ADD COLUMN "cerrado_por" "uuid";

ALTER TABLE "public"."pabellones"
    ADD CONSTRAINT "pabellones_cerrado_por_fkey" FOREIGN KEY ("cerrado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;
ALTER TABLE "public"."canchas"
    ADD CONSTRAINT "canchas_cerrado_por_fkey" FOREIGN KEY ("cerrado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

-- Reabrir es una acción explícita del admin (issue #258): al volver a
-- disponible = true, la fila deja también rastro limpio del cierre anterior
-- (cierre_fecha_fin/cerrado_en/cerrado_por a NULL) en vez de arrastrar datos
-- de un cierre ya resuelto.
ALTER TABLE "public"."pabellones"
    ADD CONSTRAINT "pabellones_disponible_sin_cierre" CHECK ((("disponible" = true AND "cierre_fecha_fin" IS NULL AND "cerrado_en" IS NULL AND "cerrado_por" IS NULL) OR "disponible" = false));
ALTER TABLE "public"."canchas"
    ADD CONSTRAINT "canchas_disponible_sin_cierre" CHECK ((("disponible" = true AND "cierre_fecha_fin" IS NULL AND "cerrado_en" IS NULL AND "cerrado_por" IS NULL) OR "disponible" = false));

-- Calcula, para un cierre de pabellón (todas sus canchas) o de una cancha
-- concreta, qué equipos quedan sin dónde entrenar: tanto por horario
-- planificado vigente hoy ("planificado") como por entrenamientos puntuales
-- ya creados para el futuro ("puntual"). No enumera ocurrencia a ocurrencia
-- (eso ya lo hace comprobar_conflicto_horario para otro propósito) — aquí
-- basta con la foto de qué franjas/entrenamientos existen, para que el admin
-- decida qué hacer con cada uno. Devuelve columnas crudas (dia_semana,
-- hora_inicio, fecha_hora) sin formatear: el texto ("Lunes 18:00", etc.) se
-- construye en TypeScript reutilizando lib/diasSemana.ts, para no duplicar
-- esa tabla de nombres de día en SQL.
CREATE FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid" DEFAULT NULL, "p_cancha_id" "uuid" DEFAULT NULL) RETURNS TABLE("equipo_id" "uuid", "equipo_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "origen" "text", "dia_semana" integer, "hora_inicio" time without time zone, "sesion_id" "uuid", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  return query
  with canchas_afectadas as (
    select c.id, c.nombre
    from canchas c
    where (p_pabellon_id is not null and c.pabellon_id = p_pabellon_id)
       or (p_cancha_id is not null and c.id = p_cancha_id)
  )
  select eq.id, eq.nombre, ca.id, ca.nombre, 'planificado'::text, h.dia_semana, h.hora_inicio, null::uuid, null::timestamptz
  from horarios_planificados h
  join canchas_afectadas ca on ca.id = h.cancha_id
  join equipos eq on eq.id = h.equipo_id
  where h.vigente_desde <= current_date
    and (h.vigente_hasta is null or h.vigente_hasta >= current_date)

  union all

  select eq.id, eq.nombre, ca.id, ca.nombre, 'puntual'::text, null::integer, null::time, s.id, s.fecha_hora
  from sesiones s
  join canchas_afectadas ca on ca.id = s.cancha_id
  join equipos eq on eq.id = s.equipo_id
  where s.fecha_hora > now()
    and s.estado not in ('cancelada', 'finalizada');
end;
$$;

ALTER FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO "service_role";

-- Down Migration

DROP FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid");

ALTER TABLE "public"."pabellones" DROP CONSTRAINT "pabellones_disponible_sin_cierre";
ALTER TABLE "public"."canchas" DROP CONSTRAINT "canchas_disponible_sin_cierre";

ALTER TABLE "public"."pabellones" DROP CONSTRAINT "pabellones_cerrado_por_fkey";
ALTER TABLE "public"."canchas" DROP CONSTRAINT "canchas_cerrado_por_fkey";

ALTER TABLE "public"."pabellones" DROP COLUMN "disponible";
ALTER TABLE "public"."pabellones" DROP COLUMN "cierre_fecha_fin";
ALTER TABLE "public"."pabellones" DROP COLUMN "cerrado_en";
ALTER TABLE "public"."pabellones" DROP COLUMN "cerrado_por";

ALTER TABLE "public"."canchas" DROP COLUMN "disponible";
ALTER TABLE "public"."canchas" DROP COLUMN "cierre_fecha_fin";
ALTER TABLE "public"."canchas" DROP COLUMN "cerrado_en";
ALTER TABLE "public"."canchas" DROP COLUMN "cerrado_por";
