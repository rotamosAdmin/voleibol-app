-- Up Migration

-- Issue #261 (Fase 2 del análisis #239, "Hallazgo posterior" de la propia
-- issue): al fusionar dos horarios (issue #259, columna
-- horarios_planificados.fusionado_con_id), cada sesión generada seguía
-- disparando una incidencia conflicto_horario falsa — el trigger
-- comprobar_conflicto_al_generar_sesion() detecta "mismo equipo en otra
-- cancha" (issue #164) comparando filas de sesiones sin mirar nunca
-- fusionado_con_id, así que trataba las dos mitades de un entrenamiento
-- fusionado como un conflicto real. Se excluye ahora el caso en que la
-- sesión candidata proviene de un horario_planificado_id fusionado con el
-- de la fila nueva.
--
-- comprobar_conflicto_horario() (usada solo al crear entrenamientos
-- puntuales, app/entrenador/puntual/actions.ts) no se toca: un puntual que
-- coincide con un horario fusionado no es una falsa alarma — es un
-- entrenamiento realmente distinto solapando con el fusionado, y sigue
-- mereciendo el aviso de siempre.
CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Una sesión que nace ya cancelada (ocurrencia de hoy que tenía un
  -- override en horarios_ocurrencias_canceladas) no puede "colisionar" con
  -- nada: no tiene sentido avisar de un conflicto contra un entrenamiento
  -- que no va a darse.
  if new.estado = 'cancelada' then
    return new;
  end if;

  -- Se dispara solo al generarse una sesión planificada (ver WHEN del
  -- trigger). Cubre el caso inverso al de crear_entrenamiento_puntual():
  -- un entrenamiento puntual creado ANTES de que este horario planificado
  -- se materializara (se generan de forma perezosa, al entrar el
  -- entrenador habitual a su cuadrante), que en su momento no pudo
  -- detectar el conflicto porque esta sesión todavía no existía.
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.id;
  end loop;

  -- Issue #164: el propio equipo ya entrena a la vez en OTRA cancha. Issue
  -- #261: si las dos sesiones vienen de un par de horarios fusionados
  -- (issue #259) son, por definición, el mismo entrenamiento repartido en
  -- dos pistas — no un conflicto real, así que se excluyen.
  for v_conflicto in
    select s.id
    from sesiones s
    where s.equipo_id = new.equipo_id
      and s.cancha_id <> new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
      and not exists (
        select 1
        from horarios_planificados hn
        join horarios_planificados hs on hs.id = s.horario_planificado_id
        where hn.id = new.horario_planificado_id
          and hn.fusionado_con_id = hs.id
      )
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también entrena a la vez en otra cancha.')
     where id = v_conflicto.id;
  end loop;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento planificado se ha detectado que coincide con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  if new.estado = 'cancelada' then
    return new;
  end if;

  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.id;
  end loop;

  for v_conflicto in
    select s.id
    from sesiones s
    where s.equipo_id = new.equipo_id
      and s.cancha_id <> new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también entrena a la vez en otra cancha.')
     where id = v_conflicto.id;
  end loop;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento planificado se ha detectado que coincide con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;
