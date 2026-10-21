-- Up Migration

-- Bugfix #887: la incidencia de los balones que faltaban al iniciar se abre
-- al cerrar el entrenamiento, no en cada pulsación del contador. Si lo cierra
-- el sistema (cierre automático, issue #32), la función se llama sin usuario:
-- en ese camino la incidencia queda a nombre de quien llevaba la sesión.
CREATE OR REPLACE FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_actual record;
  v_id uuid;
  v_reportado_por uuid := app_current_user_id();
begin
  if app_es_sistema() then
    select coalesce(s.entrenador_real_id, s.entrenador_asignado_id)
      into v_reportado_por
      from sesiones s
     where s.id = p_sesion_id;
  elsif v_reportado_por is null or not puede_reportar_incidencia(p_sesion_id, p_partido_id) then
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
    values (p_sesion_id, p_partido_id, p_pabellon_id, p_cancha_id, 'material', p_descripcion, v_reportado_por,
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

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."sincronizar_incidencia_balones"("p_sesion_id" "uuid", "p_partido_id" "uuid", "p_origen" "text", "p_cancha_id" "uuid", "p_pabellon_id" "uuid", "p_tipo_balon" "text", "p_faltantes" integer, "p_descripcion" "text") RETURNS "uuid"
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
