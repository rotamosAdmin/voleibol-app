-- Up Migration

-- Fase 3c de la #325 (contract final). A partir de aquí eventos es la única
-- fuente de verdad para tipo/equipo_id/cancha_id/fecha_hora/duracion_minutos/
-- horario_planificado_id/motivo_cancelacion/conflicto_aviso — sesiones se
-- queda solo con lo específico de la ejecución del entrenamiento
-- (entrenador_real_id/entrenador_asignado_id, balones, tipo_balon,
-- observaciones, nota_horario_real, estado de la propia sesión).
--
-- Reescribe las 6 funciones de la Fase 3a (ya no dual-write: escriben solo
-- en eventos) más el trigger de conflicto (pierde su WHEN, que no puede
-- referenciar una columna que ya no existe en sesiones — el chequeo
-- equivalente pasa a la primera línea de la función). Sustituye el trigger
-- de la Fase 2 (crear_evento_para_sesion(), que leía NEW.equipo_id etc. de
-- sesiones) por el hecho de que ahora es el propio llamador
-- (crear_entrenamiento_puntual(), generarSesiones.ts) quien crea el evento
-- explícitamente antes de insertar la sesión.

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into eventos (
    tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado
  ) values (
    'entrenamiento', p_equipo_id, p_cancha_id, p_fecha_hora, p_duracion_minutos, 'pendiente'
  )
  returning id into v_nuevo_evento_id;

  insert into sesiones (
    evento_id, entrenador_asignado_id, entrenador_real_id,
    tipo_balon, balones_recibidos, estado
  ) values (
    v_nuevo_evento_id, app_current_user_id(), app_current_user_id(),
    p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Conflicto con sesiones ya existentes (planificadas ya generadas, u otras puntuales)
  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.evento_id;
  end loop;

  -- Conflicto con horarios planificados vigentes cuya sesión de este día
  -- todavía no se ha generado. Se comprueban las ocurrencias de ayer, hoy y
  -- mañana (relativas a la fecha local): un horario que cruza la
  -- medianoche puede solaparse aunque su día de la semana no coincida con
  -- el de p_fecha_hora (bug #10).
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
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
  ) then
    v_hay_conflicto := true;
  end if;

  -- Issue #164: el propio equipo ya entrena a la vez en OTRA cancha —
  -- mismo par de comprobaciones de arriba (sesiones + horarios planificados
  -- no generados todavía), pero filtrando por equipo_id en vez de cancha_id.
  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.equipo_id = p_equipo_id
      and e.cancha_id <> p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and e.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
     where id = v_conflicto.evento_id;
  end loop;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.equipo_id = p_equipo_id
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
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nuevo_evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento record;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  if new.estado = 'cancelada' then
    return new;
  end if;

  select e.cancha_id, e.fecha_hora, e.duracion_minutos, e.equipo_id, e.horario_planificado_id
    into v_evento
    from eventos e
   where e.id = new.evento_id;

  -- Antes era el WHEN del propio trigger (new.horario_planificado_id IS NOT
  -- NULL) — ya no puede serlo, esa columna vive en eventos, no en NEW. El
  -- caso puntual (horario_planificado_id null) ya tiene su propio chequeo
  -- inline en crear_entrenamiento_puntual(), así que aquí se descarta.
  if v_evento.horario_planificado_id is null then
    return new;
  end if;

  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_evento.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and e.fecha_hora < v_evento.fecha_hora + make_interval(mins => coalesce(v_evento.duracion_minutos, 90))
      and v_evento.fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.evento_id;
  end loop;

  -- Issue #164: el propio equipo ya entrena a la vez en OTRA cancha. Issue
  -- #261: si las dos sesiones vienen de un par de horarios fusionados
  -- (issue #259) son, por definición, el mismo entrenamiento repartido en
  -- dos pistas — no un conflicto real, así que se excluyen.
  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.equipo_id = v_evento.equipo_id
      and e.cancha_id <> v_evento.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and e.fecha_hora < v_evento.fecha_hora + make_interval(mins => coalesce(v_evento.duracion_minutos, 90))
      and v_evento.fecha_hora < e.fecha_hora + make_interval(mins => coalesce(e.duracion_minutos, 90))
      and not exists (
        select 1
        from horarios_planificados hn
        join horarios_planificados hs on hs.id = e.horario_planificado_id
        where hn.id = v_evento.horario_planificado_id
          and hn.fusionado_con_id = hs.id
      )
  loop
    v_hay_conflicto := true;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también entrena a la vez en otra cancha.')
     where id = v_conflicto.evento_id;
  end loop;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.evento_id;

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

CREATE OR REPLACE TRIGGER "al_generar_sesion_planificada_comprobar_conflicto" AFTER INSERT ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"();


CREATE OR REPLACE FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_evento_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select s.entrenador_real_id, s.entrenador_asignado_id, s.estado, e.equipo_id, e.cancha_id, e.horario_planificado_id, s.evento_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id, v_evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  -- Puede cancelar quien lleva la sesión ahora mismo, a quien estaba
  -- asignada por horario, o el entrenador principal/secundario del equipo
  -- (aunque ahora mismo no sea quien la lleva) — ver issue #4.
  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'finalizada' then
    raise exception 'No se puede cancelar un entrenamiento ya finalizado';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
  end if;

  update sesiones
     set estado = 'cancelada'
   where id = p_sesion_id;

  update eventos
     set estado = 'cancelado',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = v_evento_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Una sesión cancelada no puede seguir "colisionando" con nada: resuelve
  -- sus propias incidencias de conflicto abiertas (si las tenía, p. ej. si
  -- era ella la que se creó solapada con otra).
  return query
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  -- Revisa el resto de sesiones activas de la misma cancha que tenían un
  -- aviso de conflicto: si la que acabamos de cancelar era la única causa,
  -- sesion_sigue_en_conflicto() ya no encontrará nada (ni otra sesión
  -- activa, ni un horario planificado vigente sin materializar) y se
  -- resuelve.
  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_cancha_id
      and s.id <> p_sesion_id
      and s.estado <> 'cancelada'
      and e.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_evento_id uuid;
  v_puede_cancelar boolean;
begin
  select s.entrenador_real_id, s.entrenador_asignado_id, s.estado, e.equipo_id, e.cancha_id, e.horario_planificado_id, s.evento_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id, v_evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco: se
  -- reutiliza el mismo chequeo de solapamiento que usa cancelar_entrenamiento()
  -- para resolver conflictos huérfanos — ver issue #4.
  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente'
   where id = p_sesion_id;

  update eventos
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = v_evento_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;


CREATE OR REPLACE FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento_id uuid;
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_planificado_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.evento_id, e.cancha_id, e.horario_planificado_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_evento_id, v_cancha_id, v_horario_planificado_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    join equipos eq on eq.id = e.equipo_id
    join canchas c on c.id = e.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_planificado_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario planificado';
  end if;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático (no manual desde /admin/incidencias): lo lee el trigger
  -- registrar_resolucion_incidencia() para decidir si atribuye
  -- resuelta_por a app_current_user_id() o lo deja en null.
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Mismo formato de contexto que usan admin/incidencias y los emails
  -- (equipo · pabellón cancha (entrenamiento)), capturado ANTES de borrar
  -- la sesión.
  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  -- Si esta sesión tenía su propia incidencia de conflicto abierta, hay que
  -- resolverla ANTES de borrar la sesión: el ON DELETE CASCADE de
  -- incidencias.sesion_id la borraría físicamente en cuanto se borre la
  -- sesión (sin pasar nunca por 'resuelta' ni quedar disponible para el
  -- email de "conflicto resuelto"). Se desvincula de la sesión y se
  -- reasocia a la cancha/pabellón (como una incidencia general) para que
  -- sobreviva al borrado.
  return query
  update incidencias
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  -- El resto de incidencias de esta sesión (no relacionadas con conflicto),
  -- su historial de balones y su historial de reasignaciones sí se borran
  -- en cascada (FK ON DELETE CASCADE) junto con la sesión.
  delete from sesiones where id = p_sesion_id;

  -- Issue #325 (Fase 3, contract): la sesión ya no existe, pero el evento
  -- seguía ahí — nada más lo referencia (un puntual no lo comparte con nadie).
  delete from eventos where id = v_evento_id;

  -- Igual que en cancelar_entrenamiento() y borrar_horario_planificado(): si
  -- otra sesión de la misma cancha tenía un aviso de conflicto precisamente
  -- contra esta, ahora puede resolverse.
  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and e.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar horarios planificados';
  end if;

  select cancha_id into v_cancha_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  delete from horarios_planificados where id = p_horario_id;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Las sesiones ya generadas de este horario no se borran (la FK las deja
  -- con eventos.horario_planificado_id = null, ON DELETE SET NULL), pero
  -- cualquier OTRA sesión de la misma cancha que tuviera un aviso de
  -- conflicto puede haberlo tenido precisamente contra este horario. Se
  -- revisan todas y se resuelve la que ya no tenga con qué solaparse.
  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    join eventos e on e.id = s.evento_id
    where e.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and e.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;


-- El trigger/función de la Fase 2 dejan de tener sentido: leían
-- NEW.equipo_id/cancha_id/... de sesiones para crear el evento, columnas
-- que a partir de aquí no existen. Ahora es el propio llamador quien crea
-- el evento explícitamente antes de insertar la sesión.
DROP TRIGGER "al_crear_sesion_generar_evento" ON "public"."sesiones";
DROP FUNCTION "public"."crear_evento_para_sesion"();


-- RLS decorativa (docs/DATABASE.md): equipo_id vive ahora en eventos.
DROP POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones";
CREATE POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."eventos" "e"
   JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id"))
  WHERE (("e"."id" = "sesiones"."evento_id") AND ("eq"."entrenador_secundario_id" = "public"."app_current_user_id"())))));


-- La deduplicación "no generar dos veces la misma ocurrencia" pasa de
-- sesiones_horario_fecha_unica (se borra más abajo junto con las columnas
-- que la componían) a esta relación 1:1 sesión-evento: generarSesiones.ts
-- ya no puede confiar en (horario_planificado_id, fecha_hora) para su
-- "insert ... on conflict do nothing" porque esas columnas ya no están en
-- sesiones — confía en que el evento (ya deduplicado por
-- eventos_horario_fecha_unica) solo puede tener una sesión.
ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_evento_id_unica" UNIQUE ("evento_id");

-- Contract: las columnas ya migradas a eventos se eliminan de sesiones. Los
-- índices/constraints que dependen de ellas (FKs, sesiones_horario_fecha_unica)
-- se eliminan en cascada junto con sus columnas.
ALTER TABLE "public"."sesiones"
  DROP COLUMN "horario_planificado_id",
  DROP COLUMN "equipo_id",
  DROP COLUMN "cancha_id",
  DROP COLUMN "fecha_hora",
  DROP COLUMN "duracion_minutos",
  DROP COLUMN "motivo_cancelacion",
  DROP COLUMN "conflicto_aviso";

-- Down Migration

-- Deliberadamente restaura hasta el estado post-Fase-2 (columnas de vuelta
-- en sesiones + trigger crear_evento_para_sesion() + funciones en su forma
-- previa a la #325), no solo el post-Fase-3a: si algo obliga a deshacer el
-- contract, es preferible recuperar el estado ya validado más simple y
-- probado en Producción que uno intermedio de dual-write que nunca llegó a
-- desplegarse solo. Sigue siendo coherente (evento_id se queda backfillado
-- y consistente con las columnas restauradas).
ALTER TABLE "public"."sesiones"
  ADD COLUMN "horario_planificado_id" "uuid",
  ADD COLUMN "equipo_id" "uuid",
  ADD COLUMN "cancha_id" "uuid",
  ADD COLUMN "fecha_hora" timestamp with time zone,
  ADD COLUMN "duracion_minutos" integer,
  ADD COLUMN "motivo_cancelacion" "text",
  ADD COLUMN "conflicto_aviso" "text";

UPDATE "public"."sesiones" s
   SET horario_planificado_id = e.horario_planificado_id,
       equipo_id = e.equipo_id,
       cancha_id = e.cancha_id,
       fecha_hora = e.fecha_hora,
       duracion_minutos = e.duracion_minutos,
       motivo_cancelacion = e.motivo_cancelacion,
       conflicto_aviso = e.conflicto_aviso
  FROM "public"."eventos" e
 WHERE e.id = s.evento_id;

ALTER TABLE "public"."sesiones"
  ALTER COLUMN "equipo_id" SET NOT NULL,
  ALTER COLUMN "cancha_id" SET NOT NULL,
  ALTER COLUMN "fecha_hora" SET NOT NULL;

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_horario_fecha_unica" UNIQUE ("horario_planificado_id", "fecha_hora"),
  ADD CONSTRAINT "sesiones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "sesiones_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "sesiones_horario_planificado_id_fkey" FOREIGN KEY ("horario_planificado_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;

ALTER TABLE "public"."sesiones" DROP CONSTRAINT "sesiones_evento_id_unica";


DROP POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones";
CREATE POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."equipos" "eq"
  WHERE (("eq"."id" = "sesiones"."equipo_id") AND ("eq"."entrenador_secundario_id" = "public"."app_current_user_id"())))));


CREATE OR REPLACE FUNCTION "public"."crear_evento_para_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento_id uuid;
begin
  if new.evento_id is not null then
    return new;
  end if;

  if new.horario_planificado_id is not null then
    select id into v_evento_id
      from eventos
     where horario_planificado_id = new.horario_planificado_id
       and fecha_hora = new.fecha_hora;
  end if;

  if v_evento_id is null then
    insert into eventos (
      tipo, equipo_id, cancha_id, horario_planificado_id, fecha_hora, duracion_minutos, estado, motivo_cancelacion
    ) values (
      'entrenamiento', new.equipo_id, new.cancha_id, new.horario_planificado_id, new.fecha_hora, new.duracion_minutos,
      case when new.estado = 'cancelada' then 'cancelado' else 'pendiente' end,
      new.motivo_cancelacion
    )
    on conflict (horario_planificado_id, fecha_hora) do nothing
    returning id into v_evento_id;
  end if;

  if v_evento_id is null then
    select id into v_evento_id
      from eventos
     where horario_planificado_id = new.horario_planificado_id
       and fecha_hora = new.fecha_hora;
  end if;

  new.evento_id := v_evento_id;
  return new;
end;
$$;

CREATE OR REPLACE TRIGGER "al_crear_sesion_generar_evento" BEFORE INSERT ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."crear_evento_para_sesion"();


CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nueva_sesion_id uuid;
  v_nuevo_evento_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into sesiones (
    horario_planificado_id, equipo_id, cancha_id,
    entrenador_asignado_id, entrenador_real_id,
    fecha_hora, duracion_minutos, tipo_balon, balones_recibidos, estado
  ) values (
    null, p_equipo_id, p_cancha_id,
    app_current_user_id(), app_current_user_id(),
    p_fecha_hora, p_duracion_minutos, p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id, evento_id into v_nueva_sesion_id, v_nuevo_evento_id;

  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    where s.cancha_id = p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.id;

    update eventos
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.evento_id;
  end loop;

  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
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
        where s2.horario_planificado_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_planificado_id = h.id
          and hoc.fecha = dc.fecha_ocurrencia
      )
  ) then
    v_hay_conflicto := true;
  end if;

  for v_conflicto in
    select s.id, s.evento_id
    from sesiones s
    where s.equipo_id = p_equipo_id
      and s.cancha_id <> p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
     where id = v_conflicto.id;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
     where id = v_conflicto.evento_id;
  end loop;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.equipo_id = p_equipo_id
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
        where s2.horario_planificado_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_planificado_id = h.id
          and hoc.fecha = dc.fecha_ocurrencia
      )
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nueva_sesion_id;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nuevo_evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;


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
    select s.id, s.evento_id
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

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.evento_id;
  end loop;

  for v_conflicto in
    select s.id, s.evento_id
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

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también entrena a la vez en otra cancha.')
     where id = v_conflicto.evento_id;
  end loop;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.evento_id;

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

CREATE OR REPLACE TRIGGER "al_generar_sesion_planificada_comprobar_conflicto" AFTER INSERT ON "public"."sesiones" FOR EACH ROW WHEN (new.horario_planificado_id IS NOT NULL) EXECUTE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"();


CREATE OR REPLACE FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_evento_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_planificado_id, evento_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id, v_evento_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'finalizada' then
    raise exception 'No se puede cancelar un entrenamiento ya finalizado';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
  end if;

  update sesiones
     set estado = 'cancelada',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = p_sesion_id;

  update eventos
     set estado = 'cancelado',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = v_evento_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

  perform set_config('app.origen_incidencia', 'automatico', true);

  return query
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.id <> p_sesion_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_evento_id uuid;
  v_puede_cancelar boolean;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_planificado_id, evento_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id, v_evento_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  update eventos
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = v_evento_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;


CREATE OR REPLACE FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento_id uuid;
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_planificado_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.evento_id, s.cancha_id, s.horario_planificado_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_evento_id, v_cancha_id, v_horario_planificado_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    join canchas c on c.id = s.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_planificado_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario planificado';
  end if;

  perform set_config('app.origen_incidencia', 'automatico', true);

  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  return query
  update incidencias
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  delete from sesiones where id = p_sesion_id;

  delete from eventos where id = v_evento_id;

  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar horarios planificados';
  end if;

  select cancha_id into v_cancha_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  delete from horarios_planificados where id = p_horario_id;

  perform set_config('app.origen_incidencia', 'automatico', true);

  for v_otra in
    select s.id, s.evento_id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      update eventos
         set conflicto_aviso = null
       where id = v_otra.evento_id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;
