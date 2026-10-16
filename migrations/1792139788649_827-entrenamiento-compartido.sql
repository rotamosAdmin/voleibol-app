-- Up Migration

-- Feature #827 (analysis #826): entrenamiento compartido entre dos equipos.
-- Dos horarios planificados de equipos distintos en la misma cancha, el mismo
-- día y la misma franja (p. ej. ADULTOS 1 y ADULTOS 2, que entrenan juntos)
-- se enlazan en ambos sentidos con compartido_con_id, como fusionado_con_id
-- (issue #259) pero entre equipos distintos y sin fusionar sus sesiones: cada
-- equipo conserva su sesión, entrenador, asistencia y cancelación.
--
-- existe_solape() deja de devolver a la pareja compartida en las ramas de
-- cancha cuando p_excluir_fusionados (solo el trigger
-- comprobar_conflicto_al_generar_sesion()): así no se marca conflicto_aviso
-- ni se abre una incidencia conflicto_horario al generar sus sesiones.
-- comprobar_conflicto_horario() y crear_entrenamiento_puntual() siguen
-- viendo la cancha ocupada, que lo está.

ALTER TABLE "public"."horarios_planificados"
  ADD COLUMN "compartido_con_id" "uuid",
  ADD CONSTRAINT "horarios_planificados_compartido_no_autorreferencia"
    CHECK ((("compartido_con_id" IS NULL) OR ("compartido_con_id" <> "id"))),
  ADD CONSTRAINT "horarios_planificados_compartido_con_id_fkey"
    FOREIGN KEY ("compartido_con_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_sesion_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_fusionados" boolean DEFAULT false) RETURNS TABLE("evento_id" "uuid", "sesion_id" "uuid", "horario_planificado_id" "uuid", "motivo" "text", "materializada" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  -- Ocurrencias candidatas de ayer, hoy y mañana (relativas a fecha_local):
  -- un horario planificado que cruza la medianoche puede solaparse con la
  -- franja comprobada aunque su día de la semana no coincida con el de
  -- p_fecha_hora (bug #10).
  dias_candidatos as (
    select (par.fecha_local + d.desplazamiento)::date as fecha_ocurrencia,
           extract(dow from par.fecha_local + d.desplazamiento)::int as dia_semana_ocurrencia
    from parametros par
    cross join (values (-1), (0), (1)) as d(desplazamiento)
  )
  -- cancha, sesión ya materializada.
  select e.id, s.id, e.horario_planificado_id, 'cancha'::text, true
  from sesiones s
  join eventos e on e.id = s.evento_id
  where e.cancha_id = p_cancha_id
    and s.id is distinct from p_excluir_sesion_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
    -- Feature #827: la otra mitad de un entrenamiento compartido (otro equipo,
    -- misma cancha y franja) no es un conflicto, con el mismo criterio que
    -- los fusionados: solo cuando el llamante lo pide (el trigger).
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or not exists (
        select 1 from horarios_planificados hc
        where hc.id = p_horario_planificado_id
          and hc.compartido_con_id = e.horario_planificado_id
      )
    )

  union all

  -- cancha, horario planificado vigente cuya ocurrencia de ese día todavía
  -- no tiene una sesión generada (se generan de forma perezosa).
  select null::uuid, null::uuid, h.id, 'cancha'::text, false
  from horarios_planificados h
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or h.compartido_con_id is distinct from p_horario_planificado_id
    )

  union all

  -- equipo (issue #164): el propio equipo (p_equipo_id) ya entrena a la vez
  -- en OTRA cancha, sesión ya materializada. p_excluir_fusionados (issue
  -- #259/#261) descarta la otra mitad del propio par fusionado cuando el
  -- llamante lo pide (solo el trigger).
  select e.id, s.id, e.horario_planificado_id, 'equipo'::text, true
  from sesiones s
  join eventos e on e.id = s.evento_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id <> p_cancha_id
    and s.id is distinct from p_excluir_sesion_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or not exists (
        select 1 from horarios_planificados hn
        where hn.id = p_horario_planificado_id
          and hn.fusionado_con_id = e.horario_planificado_id
      )
    )

  union all

  -- Mismo caso que la rama anterior pero contra un horario planificado del
  -- propio equipo en otra cancha cuya ocurrencia de hoy aún no se ha generado.
  select null::uuid, null::uuid, h.id, 'equipo'::text, false
  from horarios_planificados h
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where p_equipo_id is not null
    and h.equipo_id = p_equipo_id
    and h.cancha_id <> p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or h.fusionado_con_id is distinct from p_horario_planificado_id
    );
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_sesion_id" "uuid" DEFAULT NULL::"uuid", "p_excluir_fusionados" boolean DEFAULT false) RETURNS TABLE("evento_id" "uuid", "sesion_id" "uuid", "horario_planificado_id" "uuid", "motivo" "text", "materializada" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  -- Ocurrencias candidatas de ayer, hoy y mañana (relativas a fecha_local):
  -- un horario planificado que cruza la medianoche puede solaparse con la
  -- franja comprobada aunque su día de la semana no coincida con el de
  -- p_fecha_hora (bug #10).
  dias_candidatos as (
    select (par.fecha_local + d.desplazamiento)::date as fecha_ocurrencia,
           extract(dow from par.fecha_local + d.desplazamiento)::int as dia_semana_ocurrencia
    from parametros par
    cross join (values (-1), (0), (1)) as d(desplazamiento)
  )
  -- cancha, sesión ya materializada.
  select e.id, s.id, e.horario_planificado_id, 'cancha'::text, true
  from sesiones s
  join eventos e on e.id = s.evento_id
  where e.cancha_id = p_cancha_id
    and s.id is distinct from p_excluir_sesion_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))

  union all

  -- cancha, horario planificado vigente cuya ocurrencia de ese día todavía
  -- no tiene una sesión generada (se generan de forma perezosa).
  select null::uuid, null::uuid, h.id, 'cancha'::text, false
  from horarios_planificados h
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )

  union all

  -- equipo (issue #164): el propio equipo (p_equipo_id) ya entrena a la vez
  -- en OTRA cancha, sesión ya materializada. p_excluir_fusionados (issue
  -- #259/#261) descarta la otra mitad del propio par fusionado cuando el
  -- llamante lo pide (solo el trigger).
  select e.id, s.id, e.horario_planificado_id, 'equipo'::text, true
  from sesiones s
  join eventos e on e.id = s.evento_id
  where p_equipo_id is not null
    and e.equipo_id = p_equipo_id
    and e.cancha_id <> p_cancha_id
    and s.id is distinct from p_excluir_sesion_id
    and s.estado <> 'cancelada'
    and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or not exists (
        select 1 from horarios_planificados hn
        where hn.id = p_horario_planificado_id
          and hn.fusionado_con_id = e.horario_planificado_id
      )
    )

  union all

  -- Mismo caso que la rama anterior pero contra un horario planificado del
  -- propio equipo en otra cancha cuya ocurrencia de hoy aún no se ha generado.
  select null::uuid, null::uuid, h.id, 'equipo'::text, false
  from horarios_planificados h
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where p_equipo_id is not null
    and h.equipo_id = p_equipo_id
    and h.cancha_id <> p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      join eventos e2 on e2.id = s2.evento_id
      where e2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (e2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    )
    and (
      not p_excluir_fusionados
      or p_horario_planificado_id is null
      or h.fusionado_con_id is distinct from p_horario_planificado_id
    );
$$;

ALTER TABLE "public"."horarios_planificados"
  DROP CONSTRAINT "horarios_planificados_compartido_con_id_fkey",
  DROP CONSTRAINT "horarios_planificados_compartido_no_autorreferencia",
  DROP COLUMN "compartido_con_id";
