SET local check_function_bodies = off;

DROP POLICY "Lectura para autenticados" ON "public"."canchas";

DROP POLICY "Lectura para autenticados" ON "public"."equipos";

DROP POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas";

DROP POLICY "Lectura para autenticados" ON "public"."horarios_recurrentes";

DROP POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias";

DROP POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias";

DROP POLICY "Lectura para autenticados" ON "public"."pabellones";

DROP POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos";

DROP POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos";

DROP POLICY "Ver el propio perfil o todos si admin" ON "public"."perfiles";

DROP POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones";

DROP POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones";

DROP POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones";

DROP POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones";

CREATE OR REPLACE FUNCTION public.actualizar_balones_automatico (
  p_sesion_id uuid,
  p_valor     integer
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_asignado uuid;
  v_real uuid;
begin
  select entrenador_asignado_id, entrenador_real_id
    into v_asignado, v_real
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if not (es_admin() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false)) then
    raise exception 'No tienes permiso sobre esta sesión';
  end if;

  perform set_config('app.origen_cambio', 'automatico', true);

  update sesiones
     set balones_recibidos = p_valor
   where id = p_sesion_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.app_current_user_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $function$
  select coalesce(nullif(current_setting('app.current_user_id', true), '')::uuid, auth.uid())
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_entrenamiento (
  p_sesion_id uuid,
  p_motivo    text
)
  RETURNS TABLE (
    incidencia_id uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_recurrente_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_recurrente_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_recurrente_id
    from sesiones
   where id = p_sesion_id;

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
     set estado = 'cancelada',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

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
  -- activa, ni un horario recurrente vigente sin materializar) y se
  -- resuelve.
  for v_otra in
    select s.id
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
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_ocurrencia_horario (
  p_horario_id uuid,
  p_fecha      date,
  p_motivo     text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_entrenador_habitual_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Además de admin y principal/secundario del equipo, puede cancelar quien
  -- lleve esta ocurrencia por asignación aunque sea un tercero
  -- ("Entrenador temporal", lib/rolEntrenador.ts) — bug #80: ya podía
  -- cancelar la misma sesión una vez materializada
  -- (cancelar_entrenamiento() ya incluye entrenador_real_id/
  -- entrenador_asignado_id), pero no una ocurrencia futura sin sesión aún.
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  -- Si ya se materializó una sesión de este horario para esta fecha (p. ej.
  -- es hoy y el entrenador ya entró a /entrenador), no se cancela por aquí
  -- — esta función es solo para ocurrencias futuras sin sesión generada.
  select exists (
    select 1 from sesiones
    where horario_recurrente_id = p_horario_id
      and (fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_recurrente_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, app_current_user_id())
  on conflict (horario_recurrente_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());
end;
$function$;

CREATE OR REPLACE FUNCTION public.comprobar_conflicto_al_generar_sesion()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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

  -- Se dispara solo al generarse una sesión recurrente (ver WHEN del
  -- trigger). Cubre el caso inverso al de crear_entrenamiento_puntual():
  -- un entrenamiento puntual creado ANTES de que este horario recurrente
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

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento recurrente se ha detectado que coincide con otro ya planificado en la misma cancha.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.crear_entrenamiento_puntual (
  p_equipo_id         uuid,
  p_cancha_id         uuid,
  p_fecha_hora        timestamp with time zone,
  p_balones_recibidos integer,
  p_duracion_minutos  integer                  DEFAULT 90,
  p_tipo_balon        text                     DEFAULT 'v4000'::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into sesiones (
    horario_recurrente_id, equipo_id, cancha_id,
    entrenador_asignado_id, entrenador_real_id,
    fecha_hora, duracion_minutos, tipo_balon, balones_recibidos, estado
  ) values (
    null, p_equipo_id, p_cancha_id,
    app_current_user_id(), app_current_user_id(),
    p_fecha_hora, p_duracion_minutos, p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Conflicto con sesiones ya existentes (recurrentes ya generadas, u otras puntuales)
  for v_conflicto in
    select s.id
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
  end loop;

  -- Conflicto con horarios recurrentes vigentes cuya sesión de este día
  -- todavía no se ha generado. Se comprueban las ocurrencias de ayer, hoy y
  -- mañana (relativas a la fecha local): un horario que cruza la
  -- medianoche puede solaparse aunque su día de la semana no coincida con
  -- el de p_fecha_hora (bug #10).
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_recurrentes h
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
        where s2.horario_recurrente_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_recurrente_id = h.id
          and hoc.fecha = dc.fecha_ocurrencia
      )
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nueva_sesion_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario y cancha con otro ya planificado.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.deshacer_cancelacion_entrenamiento (
  p_sesion_id uuid,
  p_motivo    text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_recurrente_id uuid;
  v_puede_cancelar boolean;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_recurrente_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_recurrente_id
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

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco: se
  -- reutiliza el mismo chequeo de solapamiento que usa cancelar_entrenamiento()
  -- para resolver conflictos huérfanos — ver issue #4.
  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$function$;

CREATE OR REPLACE FUNCTION public.deshacer_cancelacion_ocurrencia (
  p_horario_id uuid,
  p_fecha      date,
  p_motivo     text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_hora_inicio time;
  v_duracion integer;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_borradas integer;
  v_fecha_hora timestamptz;
  v_hay_conflicto boolean;
begin
  select equipo_id, cancha_id, hora_inicio, duracion_minutos, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_hora_inicio, v_duracion, v_entrenador_habitual_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Mismo criterio ampliado que cancelar_ocurrencia_horario() (bug #80).
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados — no puede aparecer como
  -- conflicto contra sí misma.
  v_fecha_hora := (p_fecha + v_hora_inicio) at time zone 'Europe/Madrid';

  select exists (
    select 1 from comprobar_conflicto_horario(v_cancha_id, v_fecha_hora, coalesce(v_duracion, 90))
  ) into v_hay_conflicto;

  if v_hay_conflicto then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  delete from horarios_ocurrencias_canceladas
   where horario_recurrente_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$function$;

CREATE OR REPLACE FUNCTION public.es_admin()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1 from perfiles
    where id = app_current_user_id() and rol = 'admin'
  );
$function$;

CREATE OR REPLACE FUNCTION public.puede_reportar_incidencia (
  p_sesion_id  uuid,
  p_partido_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  -- Incidencia asociada a una sesión: mismo criterio de pertenencia que ya
  -- usan cancelar_entrenamiento() y funciones similares (asignado, real, o
  -- entrenador principal/secundario del equipo de la sesión).
  if p_sesion_id is not null then
    select equipo_id, entrenador_asignado_id, entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones
     where id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  -- Incidencia asociada a un partido: mismo criterio, sobre
  -- partidos.entrenador_id y el equipo del propio partido.
  if p_partido_id is not null then
    select equipo_id, entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos
     where id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = app_current_user_id(), false) or v_pertenece_equipo;
  end if;

  -- Incidencia general (pabellón/cancha, sin sesión ni partido): no tiene
  -- un "propietario" natural que restringir — cualquier autenticado puede
  -- reportarla (ver issue #48).
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reasignar_sesion (
  p_sesion_id           uuid,
  p_nuevo_entrenador_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_asignado uuid;
  v_real uuid;
  v_estado text;
  v_equipo_id uuid;
  v_es_segundo boolean;
begin
  select entrenador_asignado_id, entrenador_real_id, estado, equipo_id
    into v_asignado, v_real, v_estado, v_equipo_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  -- Una sesión cancelada no se reasigna: "tomar el hueco" es siempre crear
  -- un entrenamiento puntual nuevo, nunca reasignar la sesión cancelada
  -- (ver issue #4). Antes de esto, la función lo permitía en silencio sin
  -- cambiar el estado.
  if v_estado = 'cancelada' then
    raise exception 'No se puede reasignar un entrenamiento cancelado';
  end if;

  select exists (
    select 1 from equipos where id = v_equipo_id and entrenador_secundario_id = app_current_user_id()
  ) into v_es_segundo;

  if not (es_admin() or coalesce(v_asignado = app_current_user_id(), false) or coalesce(v_real = app_current_user_id(), false) or v_es_segundo) then
    raise exception 'No tienes permiso para reasignar esta sesión';
  end if;

  update sesiones
     set entrenador_real_id = p_nuevo_entrenador_id,
         estado = case when v_estado = 'finalizada' then v_estado else 'pendiente' end,
         balones_recibidos_confirmado = case when v_estado = 'finalizada' then balones_recibidos_confirmado else false end
   where id = p_sesion_id;

  if v_real is distinct from p_nuevo_entrenador_id then
    insert into historial_reasignaciones (sesion_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_sesion_id, v_equipo_id, v_real, p_nuevo_entrenador_id, app_current_user_id());
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.registrar_cambio_balones()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_cambio', true), ''), 'manual');
  v_usuario uuid := case when v_origen = 'automatico' then null else app_current_user_id() end;
begin
  if new.balones_recibidos is distinct from old.balones_recibidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_recibidos', old.balones_recibidos, new.balones_recibidos, v_usuario, v_origen);
  end if;

  if new.balones_perdidos is distinct from old.balones_perdidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_perdidos', old.balones_perdidos, new.balones_perdidos, v_usuario, v_origen);
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.registrar_resolucion_incidencia()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_incidencia', true), ''), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else app_current_user_id() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  return new;
end;
$function$;

CREATE POLICY "Lectura para autenticados" ON "public"."canchas"
  FOR SELECT
  TO PUBLIC
  USING ((public.app_current_user_id() IS NOT NULL));

CREATE POLICY "Lectura para autenticados" ON "public"."equipos"
  FOR SELECT
  TO PUBLIC
  USING ((public.app_current_user_id() IS NOT NULL));

CREATE POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas"
  FOR SELECT
  TO PUBLIC
  USING ((public.app_current_user_id() IS NOT NULL));

CREATE POLICY "Lectura para autenticados" ON "public"."horarios_recurrentes"
  FOR SELECT
  TO PUBLIC
  USING ((public.app_current_user_id() IS NOT NULL));

CREATE POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (((public.app_current_user_id() IS NOT NULL) AND (reportado_por = public.app_current_user_id()) AND public.puede_reportar_incidencia(sesion_id, partido_id)));

CREATE POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias"
  FOR SELECT
  TO PUBLIC
  USING (((reportado_por = public.app_current_user_id()) OR public.es_admin()));

CREATE POLICY "Lectura para autenticados" ON "public"."pabellones"
  FOR SELECT
  TO PUBLIC
  USING ((public.app_current_user_id() IS NOT NULL));

CREATE POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos"
  FOR UPDATE
  TO PUBLIC
  USING (((entrenador_id = public.app_current_user_id()) OR public.es_admin()));

CREATE POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos"
  FOR SELECT
  TO PUBLIC
  USING (((entrenador_id = public.app_current_user_id()) OR public.es_admin()));

CREATE POLICY "Ver el propio perfil o todos si admin" ON "public"."perfiles"
  FOR SELECT
  TO PUBLIC
  USING (((id = public.app_current_user_id()) OR public.es_admin()));

CREATE POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((public.es_admin() OR (entrenador_asignado_id = public.app_current_user_id())));

CREATE POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones"
  FOR SELECT
  TO PUBLIC
  USING (((entrenador_asignado_id = public.app_current_user_id()) OR (entrenador_real_id = public.app_current_user_id()) OR public.es_admin()));

CREATE POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones"
  FOR SELECT
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.equipos eq
  WHERE ((eq.id = sesiones.equipo_id) AND (eq.entrenador_secundario_id = public.app_current_user_id())))));

CREATE POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones"
  FOR UPDATE
  TO PUBLIC
  USING (((entrenador_real_id = public.app_current_user_id()) OR public.es_admin()))
  WITH CHECK (((entrenador_real_id = public.app_current_user_id()) OR public.es_admin()));

GRANT EXECUTE ON FUNCTION "public"."app_current_user_id"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";
