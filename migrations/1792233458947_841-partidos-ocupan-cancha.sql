-- Up Migration

-- Feature #841 (analysis #826): todo partido que se juega en un pabellón del
-- club ocupa cancha, venga de donde venga (federación, liga o manual).
--
-- Un partido ocupa, según cómo esté guardado su evento:
--   · eventos.cancha_id         → esa cancha (como hasta ahora).
--   · evento_canchas (≥ 1 fila) → solo esas canchas (elegidas por partido; poco frecuente).
--   · eventos.pabellon_id y sin cancha ni filas → todas las canchas del pabellón
--     (lo normal: un partido usa la pista entera aunque para entrenar se divida).
-- Un partido de visitante no tiene ni cancha ni pabellón: no ocupa nada.
--
-- partidos.canchas_manual: la elección la hizo el administrador a mano; una
-- nueva sincronización no la pisa. Los partidos que ya tenían cancha asignada
-- (solo se podía a mano) quedan marcados.

CREATE TABLE "public"."evento_canchas" (
    "evento_id" "uuid" NOT NULL,
    "cancha_id" "uuid" NOT NULL,
    CONSTRAINT "evento_canchas_pkey" PRIMARY KEY ("evento_id", "cancha_id"),
    CONSTRAINT "evento_canchas_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE,
    CONSTRAINT "evento_canchas_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE CASCADE
);

CREATE INDEX "idx_evento_canchas_cancha_id" ON "public"."evento_canchas" USING "btree" ("cancha_id");

ALTER TABLE "public"."evento_canchas" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."evento_canchas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."evento_canchas" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."evento_canchas" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."evento_canchas" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."evento_canchas" TO "app_voleibol";

ALTER TABLE "public"."partidos" ADD COLUMN "canchas_manual" boolean DEFAULT false NOT NULL;

UPDATE "public"."partidos" pa
   SET "canchas_manual" = true
  FROM "public"."eventos" e
 WHERE e."id" = pa."evento_id" AND e."cancha_id" IS NOT NULL;

CREATE OR REPLACE FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from eventos e
    where e.id = p_evento_id
      and (
        e.cancha_id = p_cancha_id
        or exists (select 1 from evento_canchas ec where ec.evento_id = e.id and ec.cancha_id = p_cancha_id)
        or (
          e.pabellon_id is not null
          and e.cancha_id is null
          and not exists (select 1 from evento_canchas ec where ec.evento_id = e.id)
          and exists (select 1 from canchas c where c.id = p_cancha_id and c.pabellon_id = e.pabellon_id)
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid") TO "app_voleibol", "service_role";

CREATE OR REPLACE FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select c.id from canchas c where evento_ocupa_cancha(p_evento_id, c.id);
$$;

REVOKE ALL ON FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid") TO "app_voleibol", "service_role";

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90, "p_equipo_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text", "motivo" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- crear_entrenamiento_puntual(). Las 2 ramas de partidos (issue #348) se
  -- quedan aquí tal cual — existe_solape() solo cubre sesiones/horarios_planificados,
  -- "partidos" es una tabla distinta y ajena a esta techdebt.
  with sol as (
    select * from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos)
  )
  select sol.sesion_id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), sol.motivo
  from sol
  join eventos e on e.id = sol.evento_id
  join equipos eq on eq.id = e.equipo_id
  where sol.materializada

  union all

  select sol.sesion_id, eq.nombre, left(h.hora_inicio::text, 5), sol.motivo
  from sol
  join horarios_planificados h on h.id = sol.horario_planificado_id
  join equipos eq on eq.id = h.equipo_id
  where not sol.materializada

  union all

  -- Issue #348: un partido programado en esta cancha también ocupa el hueco
  -- — mismo criterio que la rama de cancha de existe_solape(), pero contra
  -- "partidos". Feature #841: ocupa la cancha según evento_ocupa_cancha()
  -- (una cancha, varias o el pabellón completo); un partido de visitante no
  -- tiene cancha ni pabellón propios, así que no la ocupa.
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where evento_ocupa_cancha(e.id, p_cancha_id)
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Issue #348: el propio equipo (p_equipo_id) ya tiene un partido a la vez
  -- en otro sitio — a diferencia de la rama 'equipo' de sesiones, aquí SÍ
  -- puede no ocupar ninguna cancha (partido de visitante) y sigue siendo un
  -- conflicto real para el equipo; feature #841: lo es cuando no ocupa la
  -- cancha comprobada (si la ocupa, es la misma ocupación, no «otro sitio»).
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and not evento_ocupa_cancha(e.id, p_cancha_id)
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90));
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90, "p_equipo_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text", "motivo" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- crear_entrenamiento_puntual(). Las 2 ramas de partidos (issue #348) se
  -- quedan aquí tal cual — existe_solape() solo cubre sesiones/horarios_planificados,
  -- "partidos" es una tabla distinta y ajena a esta techdebt.
  with sol as (
    select * from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos)
  )
  select sol.sesion_id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), sol.motivo
  from sol
  join eventos e on e.id = sol.evento_id
  join equipos eq on eq.id = e.equipo_id
  where sol.materializada

  union all

  select sol.sesion_id, eq.nombre, left(h.hora_inicio::text, 5), sol.motivo
  from sol
  join horarios_planificados h on h.id = sol.horario_planificado_id
  join equipos eq on eq.id = h.equipo_id
  where not sol.materializada

  union all

  -- Issue #348: un partido programado en esta cancha también ocupa el hueco
  -- — mismo criterio que la rama de cancha de existe_solape(), pero contra
  -- "partidos". Un partido de visitante (es_local = false) no tiene
  -- eventos.cancha_id, así que e.cancha_id = p_cancha_id ya lo excluye sin
  -- comprobar es_local aparte.
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'cancha'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where e.cancha_id = p_cancha_id
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- Issue #348: el propio equipo (p_equipo_id) ya tiene un partido a la vez
  -- en otro sitio — a diferencia de la rama 'equipo' de sesiones, aquí SÍ
  -- puede haber e.cancha_id nulo (partido de visitante) y sigue siendo un
  -- conflicto real para el equipo, así que se usa "is distinct from" en vez
  -- de "<>" (que con NULL no compara como true).
  select pa.id, eq.nombre, to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI'), 'equipo'::text
  from partidos pa
  join eventos e on e.id = pa.evento_id
  join equipos eq on eq.id = e.equipo_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id is distinct from p_cancha_id
    and pa.estado <> 'cancelado'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90));
$$;

DROP FUNCTION "public"."canchas_ocupadas_evento"("p_evento_id" "uuid");
DROP FUNCTION "public"."evento_ocupa_cancha"("p_evento_id" "uuid", "p_cancha_id" "uuid");
ALTER TABLE "public"."partidos" DROP COLUMN "canchas_manual";
DROP TABLE "public"."evento_canchas";
