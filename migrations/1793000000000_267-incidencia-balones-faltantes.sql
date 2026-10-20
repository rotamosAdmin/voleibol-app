-- Up Migration

-- Feature #267: incidencia de material cuando faltan balones. Una incidencia
-- de tipo `material` puede llevar ahora los datos de los balones que faltan:
-- el tipo de balón, cuántos faltan y en qué momento se detectó (`inicio` de
-- un entrenamiento, `fin` de un entrenamiento, `partido` al cerrar el
-- material). Sirven para mantener el inventario de la cancha: lo que falta
-- deja de contar como disponible mientras la incidencia está abierta y se
-- repone al resolverla (ver `balones_disponibles_cancha`). `cancha_id` es la
-- cancha afectada y es obligatorio con estos datos.
ALTER TABLE "public"."incidencias"
    ADD COLUMN "tipo_balon" "text",
    ADD COLUMN "balones_faltantes" integer,
    ADD COLUMN "origen_balones" "text",
    ADD CONSTRAINT "incidencias_balones_coherentes" CHECK (
        ("origen_balones" IS NULL AND "tipo_balon" IS NULL AND "balones_faltantes" IS NULL)
        OR (
            "origen_balones" IN ('inicio', 'fin', 'partido')
            AND "tipo_balon" IS NOT NULL
            AND "balones_faltantes" > 0
            AND "cancha_id" IS NOT NULL
            AND "tipo" = 'material'
        )
    );

-- Una sola incidencia de balones por sesión y momento, y por partido.
CREATE UNIQUE INDEX "incidencias_balones_sesion_origen_idx"
    ON "public"."incidencias" ("sesion_id", "origen_balones")
    WHERE "origen_balones" IS NOT NULL AND "sesion_id" IS NOT NULL;
CREATE UNIQUE INDEX "incidencias_balones_partido_idx"
    ON "public"."incidencias" ("partido_id")
    WHERE "origen_balones" IS NOT NULL AND "partido_id" IS NOT NULL;

-- Disponibles de una cancha: esperados menos lo perdido en entrenamientos y
-- partidos, menos lo que faltaba al iniciar un entrenamiento (incidencia
-- `inicio` abierta) y más lo repuesto (incidencias `fin` y `partido`
-- resueltas: su pérdida ya está restada arriba y se devuelve al resolverlas).
CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    coalesce((
        select b.cantidad
        from canchas_balones b
        where b.cancha_id = c.id and b.tipo_balon = p_tipo_balon
      ), 0)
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
    - coalesce((
        select sum(i.balones_faltantes)
        from incidencias i
        where i.cancha_id = p_cancha_id and i.tipo_balon = p_tipo_balon
          and i.origen_balones = 'inicio' and i.estado = 'abierta'
      ), 0)
    + coalesce((
        select sum(i.balones_faltantes)
        from incidencias i
        where i.cancha_id = p_cancha_id and i.tipo_balon = p_tipo_balon
          and i.origen_balones in ('fin', 'partido') and i.estado = 'resuelta'
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;

-- Balones que debía haber al empezar un entrenamiento: los disponibles de su
-- cancha y tipo sin el efecto de la propia sesión (lo que perdió y lo que ya
-- se avisó que faltaba al iniciar). SECURITY DEFINER: quien lleva la sesión
-- no puede leer por RLS las incidencias abiertas por otro.
CREATE OR REPLACE FUNCTION "public"."balones_debidos_sesion"("p_sesion_id" "uuid") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select greatest(0,
      balones_disponibles_cancha(e.cancha_id, s.tipo_balon)
      + coalesce(s.balones_perdidos, 0)
      + coalesce((
          select sum(i.balones_faltantes)
          from incidencias i
          where i.sesion_id = s.id and i.origen_balones = 'inicio' and i.estado = 'abierta'
        ), 0))
  from sesiones s
  join eventos e on e.id = s.evento_id
  where s.id = p_sesion_id and e.cancha_id is not null;
$$;

ALTER FUNCTION "public"."balones_debidos_sesion"("uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."balones_debidos_sesion"("uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."balones_debidos_sesion"("uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."balones_debidos_sesion"("uuid") TO "app_voleibol";

-- Crea, actualiza o retira la incidencia de balones de una sesión o un
-- partido. `p_faltantes` <= 0 retira la incidencia si sigue abierta (una
-- resuelta se conserva). Devuelve el id solo si la ha CREADO ahora (para
-- avisar por email). Quien lleva la sesión o el partido no puede tocar
-- `incidencias` por RLS (solo ve las suyas y solo el admin actualiza), así
-- que la escritura va aquí, tras la misma comprobación que reportar una
-- incidencia.
CREATE OR REPLACE FUNCTION "public"."sincronizar_incidencia_balones"(
    "p_sesion_id" "uuid",
    "p_partido_id" "uuid",
    "p_origen" "text",
    "p_cancha_id" "uuid",
    "p_pabellon_id" "uuid",
    "p_tipo_balon" "text",
    "p_faltantes" integer,
    "p_descripcion" "text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_actual record;
  v_id uuid;
begin
  if app_current_user_id() is null or not puede_reportar_incidencia(p_sesion_id, p_partido_id) then
    raise exception 'No tienes permiso para reportar esta incidencia';
  end if;
  if (p_sesion_id is null) = (p_partido_id is null) then
    raise exception 'La incidencia de balones es de una sesión o de un partido';
  end if;
  if p_origen not in ('inicio', 'fin', 'partido') then
    raise exception 'Origen de balones no válido';
  end if;

  select i.id, i.estado, i.balones_faltantes
    into v_actual
    from incidencias i
   where i.origen_balones = p_origen
     and ((p_sesion_id is not null and i.sesion_id = p_sesion_id)
       or (p_partido_id is not null and i.partido_id = p_partido_id));

  if coalesce(p_faltantes, 0) <= 0 then
    if found and v_actual.estado = 'abierta' then
      delete from incidencias where id = v_actual.id;
    end if;
    return null;
  end if;

  if not found then
    insert into incidencias (sesion_id, partido_id, pabellon_id, cancha_id, tipo, descripcion, reportado_por,
                             tipo_balon, balones_faltantes, origen_balones)
    values (p_sesion_id, p_partido_id, p_pabellon_id, p_cancha_id, 'material', p_descripcion, app_current_user_id(),
            p_tipo_balon, p_faltantes, p_origen)
    returning id into v_id;
    return v_id;
  end if;

  if v_actual.balones_faltantes is distinct from p_faltantes then
    update incidencias
       set balones_faltantes = p_faltantes,
           tipo_balon = p_tipo_balon,
           cancha_id = p_cancha_id,
           pabellon_id = p_pabellon_id,
           descripcion = p_descripcion,
           estado = 'abierta'
     where id = v_actual.id;
    -- `registrar_resolucion_incidencia()` solo copia la descripción a la
    -- operación cuando cambia el estado.
    update operaciones set descripcion = p_descripcion where id = v_actual.id;
  end if;
  return null;
end;
$$;

ALTER FUNCTION "public"."sincronizar_incidencia_balones"("uuid", "uuid", "text", "uuid", "uuid", "text", integer, "text") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."sincronizar_incidencia_balones"("uuid", "uuid", "text", "uuid", "uuid", "text", integer, "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sincronizar_incidencia_balones"("uuid", "uuid", "text", "uuid", "uuid", "text", integer, "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."sincronizar_incidencia_balones"("uuid", "uuid", "text", "uuid", "uuid", "text", integer, "text") TO "app_voleibol";

-- Incidencias de balones que cuentan para el inventario y el aviso de
-- Pabellones: las abiertas y las repuestas (fin/partido resueltas). Es
-- SECURITY DEFINER porque el director técnico y el responsable de material
-- ven Pabellones sin poder leer `incidencias` por RLS.
CREATE OR REPLACE FUNCTION "public"."incidencias_balones_pabellones"() RETURNS TABLE(
    "id" "uuid",
    "pabellon_id" "uuid",
    "cancha_id" "uuid",
    "tipo_balon" "text",
    "balones_faltantes" integer,
    "origen_balones" "text",
    "estado" "text",
    "descripcion" "text",
    "fecha_hora" timestamp with time zone
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select i.id, i.pabellon_id, i.cancha_id, i.tipo_balon, i.balones_faltantes, i.origen_balones, i.estado,
         i.descripcion, i.fecha_hora
    from incidencias i
   where i.origen_balones is not null
     and app_current_user_id() is not null
     and (i.estado = 'abierta' or i.origen_balones in ('fin', 'partido'));
$$;

ALTER FUNCTION "public"."incidencias_balones_pabellones"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."incidencias_balones_pabellones"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."incidencias_balones_pabellones"() TO "service_role";
GRANT ALL ON FUNCTION "public"."incidencias_balones_pabellones"() TO "app_voleibol";

-- Down Migration

DROP FUNCTION "public"."incidencias_balones_pabellones"();
DROP FUNCTION "public"."balones_debidos_sesion"("uuid");
DROP FUNCTION "public"."sincronizar_incidencia_balones"("uuid", "uuid", "text", "uuid", "uuid", "text", integer, "text");

CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    coalesce((
        select b.cantidad
        from canchas_balones b
        where b.cancha_id = c.id and b.tipo_balon = p_tipo_balon
      ), 0)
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

DROP INDEX "public"."incidencias_balones_partido_idx";
DROP INDEX "public"."incidencias_balones_sesion_origen_idx";
ALTER TABLE "public"."incidencias"
    DROP CONSTRAINT "incidencias_balones_coherentes",
    DROP COLUMN "origen_balones",
    DROP COLUMN "balones_faltantes",
    DROP COLUMN "tipo_balon";
