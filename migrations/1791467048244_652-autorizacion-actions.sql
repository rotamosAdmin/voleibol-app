-- Up Migration

-- Bugfix #652 (auditoría de seguridad #650): autorización en las dos
-- funciones SECURITY DEFINER que la daban por supuesta. CREATE OR REPLACE
-- conserva los GRANT/REVOKE existentes.

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Bugfix #652: SECURITY DEFINER, así que sin esta comprobación cualquier
  -- usuario con sesión (deportista, tutor) creaba sesiones en cualquier
  -- equipo y cancha. Entrenadores (en cualquier equipo, decisión del
  -- análisis #650) y el admin — igual que la Server Action
  -- crearEntrenamientoPuntual().
  if not (
    es_admin() or exists (
      select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id() and pr.rol = 'entrenador'
    )
  ) then
    raise exception 'No tienes permiso para crear entrenamientos puntuales.' using errcode = '42501';
  end if;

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

  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- comprobar_conflicto_horario(). Sin p_excluir_fusionados: a diferencia
  -- del trigger, este es un alta interactiva — el entrenador puede no saber
  -- que ya tiene horario ahí, o puede querer fusionar canchas también para
  -- el puntual, así que el aviso se mantiene aunque el conflicto sea contra
  -- la otra mitad de un par fusionado.
  for v_conflicto in
    select evento_id, motivo, materializada
    from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos, p_excluir_sesion_id => v_nueva_sesion_id)
  loop
    v_hay_conflicto := true;

    if v_conflicto.materializada then
      if v_conflicto.motivo = 'cancha' then
        update eventos
           set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
         where id = v_conflicto.evento_id;
      else
        update eventos
           set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
         where id = v_conflicto.evento_id;
      end if;
    end if;
  end loop;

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

CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select e.equipo_id, s.entrenador_asignado_id, s.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones s
      join eventos e on e.id = s.evento_id
     where s.id = p_sesion_id;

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

  if p_partido_id is not null then
    select e.equipo_id, p.entrenador_id, p.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from partidos p
      join eventos e on e.id = p.evento_id
     where p.id = p_partido_id;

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

  -- Incidencia general (bugfix #652): solo el personal del club — los roles
  -- con acceso a Entrenador o a Administración (accederEntrenador /
  -- accederAdmin en lib/auth/permisos.ts). Antes devolvía true a cualquiera,
  -- deportistas y familias incluidos.
  return exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id()
      and pr.rol in ('admin', 'secretaria', 'director_tecnico', 'responsable_material', 'entrenador')
  );
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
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

  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- comprobar_conflicto_horario(). Sin p_excluir_fusionados: a diferencia
  -- del trigger, este es un alta interactiva — el entrenador puede no saber
  -- que ya tiene horario ahí, o puede querer fusionar canchas también para
  -- el puntual, así que el aviso se mantiene aunque el conflicto sea contra
  -- la otra mitad de un par fusionado.
  for v_conflicto in
    select evento_id, motivo, materializada
    from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos, p_excluir_sesion_id => v_nueva_sesion_id)
  loop
    v_hay_conflicto := true;

    if v_conflicto.materializada then
      if v_conflicto.motivo = 'cancha' then
        update eventos
           set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
         where id = v_conflicto.evento_id;
      else
        update eventos
           set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').')
         where id = v_conflicto.evento_id;
      end if;
    end if;
  end loop;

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

CREATE OR REPLACE FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select e.equipo_id, s.entrenador_asignado_id, s.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones s
      join eventos e on e.id = s.evento_id
     where s.id = p_sesion_id;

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

  if p_partido_id is not null then
    select e.equipo_id, p.entrenador_id, p.entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from partidos p
      join eventos e on e.id = p.evento_id
     where p.id = p_partido_id;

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

  return true;
end;
$$;
