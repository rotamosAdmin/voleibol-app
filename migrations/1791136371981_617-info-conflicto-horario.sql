-- Up Migration

-- Feature #617: la incidencia conflicto_horario de un partido (feature #587)
-- dice qué entrenador está en conflicto y la fecha y hora de ambos partidos,
-- no solo la hora del otro. Solo cambia el texto del INSERT; la apertura y
-- la resolución no varían. Las incidencias de conflicto de entrenamientos
-- (comprobar_conflicto_al_generar_sesion / crear_entrenamiento_puntual) son
-- otras funciones y no se tocan. Las incidencias ya abiertas conservan su
-- texto.
CREATE OR REPLACE FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_fecha_hora timestamptz;
  v_nombre_entrenador text;
  v_otro uuid;
  v_tiene_abierta boolean;
  v_texto_otro text;
  v_origen_previo text;
begin
  select e.fecha_hora, pe.nombre
    into v_fecha_hora, v_nombre_entrenador
    from partidos p
    join eventos e on e.id = p.evento_id
    left join usuarios u on u.id = coalesce(p.entrenador_real_id, p.entrenador_id)
    left join personas pe on pe.id = u.persona_id
   where p.id = p_partido_id;

  if not found then
    return;
  end if;

  v_otro := partido_en_conflicto_entrenador(p_partido_id);

  select exists (
    select 1 from incidencias
     where partido_id = p_partido_id and tipo = 'conflicto_horario' and estado = 'abierta'
  ) into v_tiene_abierta;

  if v_otro is not null and not v_tiene_abierta and v_fecha_hora >= now() then
    select eq.nombre || ' vs ' || o.rival
           || ' el ' || to_char(eo.fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY')
           || ' a las ' || to_char(eo.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
      into v_texto_otro
      from partidos o
      join eventos eo on eo.id = o.evento_id
      join equipos eq on eq.id = eo.equipo_id
     where o.id = v_otro;

    insert into incidencias (partido_id, tipo, descripcion, reportado_por, estado)
    values (
      p_partido_id,
      'conflicto_horario',
      'El entrenador ' || coalesce(v_nombre_entrenador, '(sin nombre)')
        || ' lleva este partido el ' || to_char(v_fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY')
        || ' a las ' || to_char(v_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
        || ' y tiene otro que se solapa con él (franja de 2 horas): ' || v_texto_otro || '.',
      app_current_user_id(),
      'abierta'
    );
  elsif v_otro is null and v_tiene_abierta then
    v_origen_previo := current_setting('app.origen_incidencia', true);
    perform set_config('app.origen_incidencia', 'automatico', true);

    update incidencias
       set estado = 'resuelta'
     where partido_id = p_partido_id
       and tipo = 'conflicto_horario'
       and estado = 'abierta';

    perform set_config('app.origen_incidencia', coalesce(v_origen_previo, ''), true);
  end if;
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."recalcular_conflicto_partido"("p_partido_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_fecha_hora timestamptz;
  v_otro uuid;
  v_tiene_abierta boolean;
  v_texto_otro text;
  v_origen_previo text;
begin
  select e.fecha_hora
    into v_fecha_hora
    from partidos p
    join eventos e on e.id = p.evento_id
   where p.id = p_partido_id;

  if not found then
    return;
  end if;

  v_otro := partido_en_conflicto_entrenador(p_partido_id);

  select exists (
    select 1 from incidencias
     where partido_id = p_partido_id and tipo = 'conflicto_horario' and estado = 'abierta'
  ) into v_tiene_abierta;

  if v_otro is not null and not v_tiene_abierta and v_fecha_hora >= now() then
    select eq.nombre || ' vs ' || o.rival || ' a las ' || to_char(eo.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
      into v_texto_otro
      from partidos o
      join eventos eo on eo.id = o.evento_id
      join equipos eq on eq.id = eo.equipo_id
     where o.id = v_otro;

    insert into incidencias (partido_id, tipo, descripcion, reportado_por, estado)
    values (
      p_partido_id,
      'conflicto_horario',
      'El entrenador que lleva este partido tiene otro partido que se solapa con él (franja de 2 horas): ' || v_texto_otro || '.',
      app_current_user_id(),
      'abierta'
    );
  elsif v_otro is null and v_tiene_abierta then
    v_origen_previo := current_setting('app.origen_incidencia', true);
    perform set_config('app.origen_incidencia', 'automatico', true);

    update incidencias
       set estado = 'resuelta'
     where partido_id = p_partido_id
       and tipo = 'conflicto_horario'
       and estado = 'abierta';

    perform set_config('app.origen_incidencia', coalesce(v_origen_previo, ''), true);
  end if;
end;
$$;
